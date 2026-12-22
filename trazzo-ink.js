/* Trazzo — © 2026 DFX (defectosespeciales.com)
 * Autor: DFX. Todos los derechos reservados.
 */
// Estilo "Plumilla": dibuja la foto con líneas de tinta, en WebGL2.
//
//   1. Gris normalizado (una vez por foto).
//   2. Campo de flujo de los bordes (edge tangent flow): tensor de estructura
//      suavizado -> dirección de las curvas en cada punto. Se guarda como ángulo
//      doble (cos 2a, sin 2a) para poder interpolarlo sin que se anule.
//   3. Contornos: XDoG guiado por el flujo (FDoG): diferencia de gaussianas
//      a lo ancho del borde y suavizado a lo largo de él -> línea nítida.
//   4. Tono: gris suavizado, dividido en 4 niveles. Cada nivel añade una capa
//      de rayado (simple, cruzado, doble cruzado...) o de punteado.
//   5. Rayado: puntos semilla en rejilla irregular que se "arrastran" a lo
//      largo del campo de flujo (integral de línea), así que cada raya sigue
//      la forma del objeto y acaba en punta.

import { GLKit, HEAD } from './trazzo-glkit.js';

export const INK_DEFAULTS = Object.freeze({
  size: 1600,
  technique: 'hatch',  // 'hatch' (rayado) o 'stipple' (punteado)
  shade: 1,            // cantidad de sombra (multiplica la oscuridad)
  spacing: 9,          // separación entre líneas, en píxeles
  width: 1.4,          // grosor de la línea de rayado, en píxeles
  length: 30,          // medio largo de cada raya, en píxeles
  follow: 0.85,        // 0 = ángulo fijo, 1 = sigue la forma
  angle: 45,           // ángulo del rayado donde no hay forma que seguir
  contour: 1.2,        // grosor del contorno (sigma del XDoG); 0 = sin contorno
  detail: 0.5,         // sensibilidad del contorno (0..1)
});

const MAX_LEN = 48;     // pasos máximos de la integral de línea por lado
const SEED_R = 4.0;     // radio del cono de cada semilla (>= grosor/2 + 1)

const FS_GRAY = HEAD + `
uniform sampler2D src;
void main() {
  vec3 c = texelFetch(src, px(), 0).rgb;
  o = vec4(dot(c, vec3(0.212656, 0.715158, 0.072186)), 0.0, 0.0, 1.0);
}`;

const FS_LEVELS = HEAD + `
uniform sampler2D src;
uniform vec2 levels;
void main() {
  float v = (tex(src, px()) - levels.x) / max(levels.y - levels.x, 1e-6);
  o = vec4(clamp(v, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

// Desenfoque gaussiano separable de 4 canales con sigma variable.
const FS_GAUSS = HEAD + `
uniform sampler2D src;
uniform ivec2 dir;
uniform float sigma;
void main() {
  ivec2 c = px();
  int r = int(ceil(3.0 * sigma));
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int i = -48; i <= 48; i++) {
    if (i < -r || i > r) continue;
    float w = exp(-0.5 * float(i * i) / (sigma * sigma));
    acc += w * tex4(src, c + dir * i);
    wsum += w;
  }
  o = acc / wsum;
}`;

// Tensor de estructura (Sobel): gx², gx·gy, gy².
const FS_TENSOR = HEAD + `
uniform sampler2D src;
void main() {
  ivec2 c = px();
  float a = tex(src, c + ivec2(-1, -1)), b = tex(src, c + ivec2(0, -1)), d = tex(src, c + ivec2(1, -1));
  float e = tex(src, c + ivec2(-1, 0)),                                   f = tex(src, c + ivec2(1, 0));
  float g = tex(src, c + ivec2(-1, 1)),  h = tex(src, c + ivec2(0, 1)),  k = tex(src, c + ivec2(1, 1));
  float gx = ((d + 2.0 * f + k) - (a + 2.0 * e + g)) * 0.125;
  float gy = ((g + 2.0 * h + k) - (a + 2.0 * b + d)) * 0.125;
  o = vec4(gx * gx, gx * gy, gy * gy, 0.0);
}`;

// Campo de flujo. Sale como (cos 2a, sin 2a) de la dirección tangente a.
// Donde los bordes son débiles (o si follow < 1) se mezcla con un ángulo fijo.
const FS_FLOW = HEAD + `
uniform sampler2D tensor;
uniform float follow;
uniform float K;
uniform vec2 fixedDir; // ángulo doble de la tangente fija
void main() {
  vec3 t = tex4(tensor, px()).xyz;
  // Ángulo doble del gradiente; la tangente es perpendicular: se le cambia el signo.
  vec2 u = -vec2(t.x - t.z, 2.0 * t.y);
  float s = length(u);
  float w = follow * s / (s + K);
  vec2 m = w * (s > 0.0 ? u / s : vec2(0.0)) + (1.0 - w) * fixedDir;
  float l = length(m);
  o = vec4(l > 1e-6 ? m / l : fixedDir, 0.0, 1.0);
}`;

const FLOW_FN = `
uniform sampler2D flow;
vec2 flowDir(vec2 p, float rot) {
  vec2 m = tap(flow, p).xy;
  float a = 0.5 * atan(m.y, m.x) + rot;
  return vec2(cos(a), sin(a));
}`;

// Paso 1 del FDoG: diferencia de gaussianas a lo ancho del borde.
const FS_DOG = HEAD + FLOW_FN + `
uniform sampler2D src;
uniform float sigma;
void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 t = flowDir(p, 0.0);
  vec2 n = vec2(-t.y, t.x);
  float ss = 1.6 * sigma;
  int r = int(ceil(3.0 * ss));
  float c1 = 0.0, w1 = 0.0, c2 = 0.0, w2 = 0.0;
  for (int i = -32; i <= 32; i++) {
    if (i < -r || i > r) continue;
    float x = float(i);
    float v = tap(src, p + n * x).r;
    float a = exp(-0.5 * x * x / (sigma * sigma));
    float b = exp(-0.5 * x * x / (ss * ss));
    c1 += a * v; w1 += a;
    c2 += b * v; w2 += b;
  }
  o = vec4(c1 / w1 - 0.99 * c2 / w2, 0.0, 0.0, 1.0);
}`;

// Paso 2 del FDoG: suavizado a lo largo del flujo (integral de línea gaussiana).
const FS_FLOWBLUR = HEAD + FLOW_FN + `
uniform sampler2D src;
void main() {
  vec2 p0 = gl_FragCoord.xy;
  const float SM = 3.0;
  float acc = tap(src, p0).r, wsum = 1.0;
  for (int side = 0; side < 2; side++) {
    vec2 p = p0;
    vec2 d = flowDir(p0, 0.0) * (side == 0 ? 1.0 : -1.0);
    for (int k = 1; k <= 6; k++) {
      p += d;
      float w = exp(-0.5 * float(k * k) / (SM * SM));
      acc += w * tap(src, p).r;
      wsum += w;
      vec2 nd = flowDir(p, 0.0);
      d = dot(nd, d) < 0.0 ? -nd : nd;
    }
  }
  o = vec4(acc / wsum, 0.0, 0.0, 1.0);
}`;

// Semillas: 4 rejillas irregulares (una por capa). Cada canal guarda un cono
// 1 - distancia/R a la semilla más cercana.
const FS_SEEDS = HEAD + `
uniform float spacing;
uniform uint seed;
uniform float R;
uint hash(uint x) {
  x ^= x >> 16; x *= 0x7feb352du;
  x ^= x >> 15; x *= 0x846ca68bu;
  x ^= x >> 16; return x;
}
vec2 rnd2(ivec2 c, uint layer) {
  uint h = hash(uint(c.x) + hash(uint(c.y) + hash(seed + layer * 7919u)));
  uint h2 = hash(h);
  return vec2(float(h >> 8), float(h2 >> 8)) / 16777215.0;
}
void main() {
  vec2 p = gl_FragCoord.xy;
  vec4 r;
  for (int i = 0; i < 4; i++) {
    vec2 q = p + vec2(0.37, 0.71) * float(i) * spacing + 4.0 * spacing;
    ivec2 cell = ivec2(floor(q / spacing));
    float best = 1e9;
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        ivec2 cc = cell + ivec2(x, y);
        vec2 sp = (vec2(cc) + 0.5 + (rnd2(cc, uint(i)) - 0.5) * 0.8) * spacing;
        best = min(best, distance(q, sp));
      }
    r[i] = max(0.0, 1.0 - best / R);
  }
  o = r;
}`;

// Composición final: tramas por niveles de tono + contorno.
const FS_INK = HEAD + FLOW_FN + `
uniform sampler2D tone;
uniform sampler2D seeds;
uniform sampler2D dog;
uniform float shade;
uniform float halfWidth;
uniform float R;
uniform int len;
uniform int stipple;
uniform float contourOn;
uniform float thr;
uniform int height;

const vec4 LV = vec4(0.18, 0.40, 0.60, 0.78);   // oscuridad a la que entra cada capa
const vec4 ROT = vec4(0.0, 1.5707963, 0.7853982, -0.7853982); // 0°, 90°, 45°, -45°

float stroke(vec2 p0, int i) {
  float rot = ROT[i];
  float v = tap(seeds, p0)[i];
  vec2 d0 = flowDir(p0, rot);
  float L = float(len + 1);
  for (int side = 0; side < 2; side++) {
    vec2 p = p0;
    vec2 d = side == 0 ? d0 : -d0;
    for (int k = 1; k <= ${MAX_LEN}; k++) {
      if (k > len) break;
      p += d;
      float f = float(k) / L;
      v = max(v, tap(seeds, p)[i] * (1.0 - f * f));
      vec2 nd = flowDir(p, rot);
      d = dot(nd, d) < 0.0 ? -nd : nd;
    }
  }
  return v;
}

void main() {
  ivec2 c = px();
  c.y = height - 1 - c.y; // el lienzo tiene el origen abajo
  vec2 p = vec2(c) + 0.5;

  float dark = clamp((1.0 - tex(tone, c)) * shade, 0.0, 1.0);
  float ink = 0.0;
  for (int i = 0; i < 4; i++) {
    float r = (stipple == 1 ? 1.8 : 1.0) * halfWidth * smoothstep(LV[i], LV[i] + 0.12, dark);
    if (r < 0.02) continue;
    float v = stipple == 1 ? tap(seeds, p)[i] : stroke(p, i);
    float dist = (1.0 - v) * R;
    ink = max(ink, clamp(r + 0.5 - dist, 0.0, 1.0) * min(1.0, 2.0 * r));
  }

  // XDoG: tinta donde la diferencia de gaussianas cae por debajo del umbral.
  float D = tex(dog, c);
  ink = max(ink, contourOn * clamp((-D - thr) / (0.5 * thr), 0.0, 1.0));

  o = vec4(vec3(1.0 - ink), 1.0);
}`;

export class TrazzoInk {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.kit = new GLKit(canvas);
    this.kit.addPrograms({
      gray: FS_GRAY,
      levels: FS_LEVELS,
      gauss: FS_GAUSS,
      tensor: FS_TENSOR,
      flow: FS_FLOW,
      dog: FS_DOG,
      flowblur: FS_FLOWBLUR,
      seeds: FS_SEEDS,
      ink: FS_INK,
    });
    this.params = { ...INK_DEFAULTS };
    this.seed = 1;
    this.targets = null;
    this.dirty = {};
  }

  /** Carga una foto ya decodificada y la reduce para que quepa en size x size. */
  setImage(source) {
    const kit = this.kit;
    const gl = kit.gl;
    const img = GLKit.fit(source, this.params.size);
    const w = img.width, h = img.height;

    kit.free(this.targets);
    const t = this.targets = {
      w, h,
      src: kit.texture(w, h, gl.RGBA8, img),
      raw: kit.target(w, h, gl.R32F),
      gray: kit.target(w, h, gl.R16F, true),
      tone: kit.target(w, h, gl.R16F),
      tmp: kit.target(w, h, gl.RGBA16F),
      tensor: kit.target(w, h, gl.RGBA16F),
      tensorC: kit.target(w, h, gl.RGBA16F),
      tensorH: kit.target(w, h, gl.RGBA16F),
      flowC: kit.target(w, h, gl.RGBA16F, true),
      flowH: kit.target(w, h, gl.RGBA16F, true),
      dog: kit.target(w, h, gl.R16F, true),
      contour: kit.target(w, h, gl.R16F),
      seeds: kit.target(w, h, gl.RGBA16F, true),
    };
    this.canvas.width = w;
    this.canvas.height = h;

    // Gris normalizado (percentiles 1% y 99%).
    kit.pass('gray', t.raw, { src: t.src.tex });
    kit.pass('levels', t.gray, { src: t.raw.tex, levels: ['2f', ...kit.levels(t.raw, 0.01, 0.99)] });

    // Tono para las tramas: gris suavizado y normalizado otra vez.
    const s = w / 1024; // los radios están pensados para 1024 px
    this.#blur(t.gray, t.tmp, t.raw, 1.5 * s);
    kit.pass('levels', t.tone, { src: t.raw.tex, levels: ['2f', ...kit.levels(t.raw, 0.01, 0.995)] });

    // Tensor de estructura sobre el gris algo suavizado.
    this.#blur(t.gray, t.tmp, t.raw, 0.8 * s);
    kit.pass('tensor', t.tensor, { src: t.raw.tex });
    this.#blur(t.tensor, t.tmp, t.tensorC, 2.5 * s);  // flujo fino para los contornos
    this.#blur(t.tensor, t.tmp, t.tensorH, 12 * s);    // flujo amplio para el rayado

    // Flujo de los contornos: siempre sigue la forma.
    kit.pass('flow', t.flowC, {
      tensor: t.tensorC.tex, follow: ['1f', 1], K: ['1f', 1e-6], fixedDir: ['2f', 1, 0],
    });

    this.dirty = { flow: true, contour: true, seeds: true };
    this.render();
  }

  /** Cambia uno o varios parámetros y redibuja. */
  set(params) {
    const changed = k => k in params && params[k] !== this.params[k];
    if (changed('follow') || changed('angle')) this.dirty.flow = true;
    if (changed('contour') || changed('detail')) this.dirty.contour = true;
    if (changed('spacing') || changed('technique')) this.dirty.seeds = true;
    Object.assign(this.params, params);
    this.render();
  }

  /** Otra colocación aleatoria de las rayas. */
  reseed() {
    this.seed = (this.seed * 1103515245 + 12345) >>> 0 || 1;
    this.dirty.seeds = true;
    this.render();
  }

  render() {
    const t = this.targets;
    if (!t) return;
    const kit = this.kit;
    const p = this.params;
    const s = t.w / 1024;

    if (this.dirty.flow) {
      // Ángulo de pantalla (antihorario, y hacia arriba) -> textura (y hacia abajo).
      const a = -p.angle * Math.PI / 180;
      kit.pass('flow', t.flowH, {
        tensor: t.tensorH.tex,
        follow: ['1f', p.follow],
        K: ['1f', 5e-4],
        fixedDir: ['2f', Math.cos(2 * a), Math.sin(2 * a)],
      });
      this.dirty.flow = false;
    }

    if (this.dirty.contour) {
      if (p.contour > 0) {
        kit.pass('dog', t.dog, { src: t.gray.tex, flow: t.flowC.tex, sigma: ['1f', p.contour * s] });
        kit.pass('flowblur', t.contour, { src: t.dog.tex, flow: t.flowC.tex });
      }
      this.dirty.contour = false;
    }

    if (this.dirty.seeds) {
      kit.pass('seeds', t.seeds, {
        // El punteado necesita puntos más juntos que las rayas.
        spacing: ['1f', p.technique === 'stipple' ? p.spacing * 0.6 : p.spacing], seed: ['1ui', this.seed], R: ['1f', SEED_R],
      });
      this.dirty.seeds = false;
    }

    kit.pass('ink', null, {
      tone: t.tone.tex,
      seeds: t.seeds.tex,
      dog: t.contour.tex,
      flow: t.flowH.tex,
      shade: ['1f', p.shade],
      halfWidth: ['1f', Math.min(p.width / 2, (SEED_R - 1) / 1.8)],
      R: ['1f', SEED_R],
      len: ['1i', Math.round(Math.min(p.length, MAX_LEN))],
      stipple: ['1i', p.technique === 'stipple' ? 1 : 0],
      contourOn: ['1f', p.contour > 0 ? 1 : 0],
      // detail 0..1 -> umbral 0.03..0.004 (más detalle = umbral más bajo)
      thr: ['1f', 0.03 * Math.pow(0.004 / 0.03, p.detail)],
      height: ['1i', t.h],
    });
  }

  /** PNG del resultado actual. */
  toBlob() {
    return this.kit.toBlob();
  }

  destroy() {
    this.kit.free(this.targets);
    this.targets = null;
    this.kit.destroy();
  }

  #blur(src, tmp, dst, sigma) {
    sigma = Math.min(Math.max(sigma, 0.3), 16);
    this.kit.pass('gauss', tmp, { src: src.tex, dir: ['2i', 1, 0], sigma: ['1f', sigma] });
    this.kit.pass('gauss', dst, { src: tmp.tex, dir: ['2i', 0, 1], sigma: ['1f', sigma] });
  }
}
