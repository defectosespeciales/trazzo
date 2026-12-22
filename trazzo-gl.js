/* Trazzo — © 2026 DFX (defectosespeciales.com)
 * Autor: DFX. Todos los derechos reservados.
 */
// Motor de Trazzo en WebGL2: reproduce en la GPU la misma receta que
// trazzo-recipe.js (ImageMagick), paso a paso, para poder mover los
// deslizadores y ver el resultado al instante.
//
//   1. gris + unsharp 0x1+1+0.005             (una vez por foto)
//   2. -sketch 0x<sigma>+<ángulo>:             (al cambiar ángulo, largo o grano)
//        ruido al doble de tamaño -> motion blur -> bordes (Laplaciano)
//        -> normalize -> negate -> reducir 50% -> color dodge sobre el gris
//   3. -blur 0x1                               (idem)
//   4. -normalize -contrast, multiplicar N capas  (al cambiar la intensidad: solo este paso)
//
// Todas las texturas se leen con texelFetch (sin filtrado), así que basta con
// WebGL2 + EXT_color_buffer_float para poder renderizar en coma flotante.

import { GLKit, HEAD, webglSupported } from './trazzo-glkit.js';

export { webglSupported };

export const GL_DEFAULTS = Object.freeze({
  size: 1024,
  sketchSigma: 6,
  sketchAngle: 120,
  layers: 5,
});

const MAX_TAPS = 64; // taps del motion blur: ceil(3*sigma)+1, sigma <= 20

// Escala de grises (luma Rec.709 sobre valores sRGB, como -colorspace Gray).
const FS_GRAY = HEAD + `
uniform sampler2D src;
void main() {
  vec3 c = texelFetch(src, px(), 0).rgb;
  o = vec4(dot(c, vec3(0.212656, 0.715158, 0.072186)), 0.0, 0.0, 1.0);
}`;

// Desenfoque gaussiano separable, sigma 1 (para -unsharp y -blur).
const FS_GAUSS = HEAD + `
uniform sampler2D src;
uniform ivec2 dir;
void main() {
  ivec2 c = px();
  float acc = 0.0, wsum = 0.0;
  for (int i = -4; i <= 4; i++) {
    float w = exp(-0.5 * float(i * i));
    acc += w * tex(src, c + dir * i);
    wsum += w;
  }
  o = vec4(acc / wsum, 0.0, 0.0, 1.0);
}`;

// -unsharp 0x1+1+0.005
const FS_UNSHARP = HEAD + `
uniform sampler2D src;
uniform sampler2D blurred;
void main() {
  float v = tex(src, px());
  float d = v - tex(blurred, px());
  float r = abs(d) < 0.005 ? v : v + d;
  o = vec4(clamp(r, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

// Ruido uniforme (equivale a la imagen aleatoria de SketchImage) + motion blur
// con el mismo núcleo y los mismos desplazamientos enteros que MotionBlurImage.
const FS_MOTION = HEAD + `
uniform uint seed;
uniform int taps;
uniform float weights[${MAX_TAPS}];
uniform ivec2 offsets[${MAX_TAPS}];
uniform ivec2 size;
uint hash(uint x) {
  x ^= x >> 16; x *= 0x7feb352du;
  x ^= x >> 15; x *= 0x846ca68bu;
  x ^= x >> 16; return x;
}
float noise(ivec2 c) {
  c = clamp(c, ivec2(0), size - 1);
  uint h = hash(uint(c.x) + hash(uint(c.y) + hash(seed)));
  return float(h >> 8) / 16777215.0;
}
void main() {
  ivec2 c = px();
  float acc = 0.0;
  for (int w = 0; w < ${MAX_TAPS}; w++) {
    if (w >= taps) break;
    acc += weights[w] * noise(c + offsets[w]);
  }
  o = vec4(acc, 0.0, 0.0, 1.0);
}`;

// EdgeImage(radius 0): núcleo 3x3 con 8 en el centro y -1 alrededor, recortado a [0,1].
const FS_EDGE = HEAD + `
uniform sampler2D src;
void main() {
  ivec2 c = px();
  float s = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++)
      s += tex(src, c + ivec2(x, y));
  float v = 9.0 * tex(src, c) - s;
  o = vec4(clamp(v, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

// normalize + negate de los bordes, reducción al 50% y color dodge sobre el gris.
// (El blend 20x80 final de SketchImage no cambia nada en una imagen sin alfa.)
const FS_DODGE = HEAD + `
uniform sampler2D edges;
uniform sampler2D base;
uniform vec2 levels; // negro, blanco
void main() {
  ivec2 c = px();
  float d = 0.0;
  for (int y = 0; y < 2; y++)
    for (int x = 0; x < 2; x++) {
      float e = tex(edges, c * 2 + ivec2(x, y));
      d += 1.0 - clamp((e - levels.x) / max(levels.y - levels.x, 1e-6), 0.0, 1.0);
    }
  d *= 0.25;
  float g = tex(base, c);
  float r = d >= 1.0 ? 1.0 : (g <= 0.0 ? 0.0 : min(1.0, g / (1.0 - d)));
  o = vec4(r, 0.0, 0.0, 1.0);
}`;

// -normalize -contrast y multiplicar la imagen consigo misma (capas).
const FS_FINAL = HEAD + `
uniform sampler2D src;
uniform vec2 levels;
uniform float layers;
uniform int height;
void main() {
  ivec2 c = px();
  c.y = height - 1 - c.y; // el lienzo tiene el origen abajo
  float v = clamp((tex(src, c) - levels.x) / max(levels.y - levels.x, 1e-6), 0.0, 1.0);
  v = clamp(v + 0.5 * (0.5 * (sin(3.14159265 * (v - 0.5)) + 1.0) - v), 0.0, 1.0);
  v = pow(v, layers);
  o = vec4(vec3(v), 1.0);
}`;

// Núcleo y desplazamientos de MotionBlurImage. Se calculan aquí en doble
// precisión porque en float32 el redondeo de los desplazamientos cambia (p. ej.
// cos 120° = -0.5 exacto) y con él la textura del trazo.
function motionKernel(sigma, angle) {
  const taps = Math.min(MAX_TAPS, Math.ceil(3 * sigma) + 1);
  const weights = new Float32Array(MAX_TAPS);
  const offsets = new Int32Array(MAX_TAPS * 2);
  const a = angle * Math.PI / 180;
  const cx = Math.cos(a), cy = Math.sin(a);
  let sum = 0;
  for (let w = 0; w < taps; w++) {
    weights[w] = Math.exp(-(w * w) / (2 * sigma * sigma));
    sum += weights[w];
    offsets[w * 2] = Math.ceil(w * cx - 0.5);
    offsets[w * 2 + 1] = Math.ceil(w * cy - 0.5);
  }
  for (let w = 0; w < taps; w++) weights[w] /= sum;
  return { weights, offsets, taps };
}

export class TrazzoGL {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.kit = new GLKit(canvas);
    this.kit.addPrograms({
      gray: FS_GRAY,
      gauss: FS_GAUSS,
      unsharp: FS_UNSHARP,
      motion: FS_MOTION,
      edge: FS_EDGE,
      dodge: FS_DODGE,
      final: FS_FINAL,
    });

    this.params = { ...GL_DEFAULTS };
    this.seed = 1;
    this.targets = null;
    this.sketchLevels = [0, 1];
    this.dirty = { sketch: true };
  }

  /**
   * Carga una foto ya decodificada (ImageBitmap, <img> o <canvas>) y la reduce
   * para que quepa en size x size.
   */
  setImage(source) {
    const kit = this.kit;
    const gl = kit.gl;
    const tmp = GLKit.fit(source, this.params.size);
    const w = tmp.width, h = tmp.height;

    kit.free(this.targets);
    const f = gl.R32F;
    this.targets = {
      w, h,
      src: kit.texture(w, h, gl.RGBA8, tmp),
      gray: kit.target(w, h, f),
      tmp: kit.target(w, h, f),
      tmp2: kit.target(w, h, f),
      base: kit.target(w, h, f),
      noise: kit.target(w * 2, h * 2, f),
      edges: kit.target(w * 2, h * 2, f),
      sketch: kit.target(w, h, f),
    };
    this.canvas.width = w;
    this.canvas.height = h;

    // Paso 1: gris + unsharp
    const t = this.targets;
    kit.pass('gray', t.gray, { src: t.src.tex });
    this.#blur(t.gray, t.tmp, t.tmp2);
    kit.pass('unsharp', t.base, { src: t.gray.tex, blurred: t.tmp2.tex });

    this.dirty.sketch = true;
    this.render();
  }

  /** Cambia uno o varios parámetros y redibuja. */
  set(params) {
    for (const k of ['sketchSigma', 'sketchAngle']) {
      if (k in params && params[k] !== this.params[k]) this.dirty.sketch = true;
    }
    Object.assign(this.params, params);
    this.render();
  }

  /** Genera otro grano de ruido (otra versión del mismo boceto). */
  reseed() {
    this.seed = (this.seed * 1103515245 + 12345) >>> 0 || 1;
    this.dirty.sketch = true;
    this.render();
  }

  render() {
    const t = this.targets;
    if (!t) return;
    const kit = this.kit;
    const { sketchSigma: sigma, sketchAngle: angle, layers } = this.params;

    if (this.dirty.sketch) {
      // Paso 2: -sketch
      const { weights, offsets, taps } = motionKernel(sigma, angle);
      kit.pass('motion', t.noise, {
        seed: ['1ui', this.seed],
        taps: ['1i', taps],
        weights: ['1fv', weights],
        offsets: ['2iv', offsets],
        size: ['2i', t.w * 2, t.h * 2],
      });
      kit.pass('edge', t.edges, { src: t.noise.tex });
      const edgeLevels = kit.levels(t.edges);
      kit.pass('dodge', t.tmp, {
        edges: t.edges.tex, base: t.base.tex, levels: ['2f', ...edgeLevels],
      });
      // Paso 3: -blur 0x1
      this.#blur(t.tmp, t.tmp2, t.sketch);
      this.sketchLevels = kit.levels(t.sketch);
      this.dirty.sketch = false;
    }

    // Paso 4: -normalize -contrast y capas
    kit.pass('final', null, {
      src: t.sketch.tex,
      levels: ['2f', ...this.sketchLevels],
      layers: ['1f', layers],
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

  #blur(src, tmp, dst) {
    this.kit.pass('gauss', tmp, { src: src.tex, dir: ['2i', 1, 0] });
    this.kit.pass('gauss', dst, { src: tmp.tex, dir: ['2i', 0, 1] });
  }
}
