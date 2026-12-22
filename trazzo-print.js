/* Trazzo — © 2026 DFX (defectosespeciales.com)
 * Autor: DFX. Todos los derechos reservados.
 */
// Efectos de impresión retro (fotocopia, fax, matricial, risografía...).
// Se aplican en WebGL2 sobre el resultado del estilo elegido (Boceto o
// Plumilla): este motor copia ese lienzo a una textura y lo "reimprime".
//
// Cada efecto lee los mismos deslizadores genéricos (contraste, grano,
// desgaste, tamaño, desplazamiento, copias); un preset solo es un efecto con
// unos valores de partida, y todo sigue siendo ajustable después.
//
// Las texturas intermedias guardan las filas de arriba abajo (como el lienzo
// de origen); solo el último pase, el que dibuja en el lienzo, da la vuelta.

import { GLKit, HEAD } from './trazzo-glkit.js';

export const PRINT_DEFAULTS = Object.freeze({
  effect: 'none',
  contrast: 0.5,  // dureza del umbral / del tono
  grain: 0.5,     // grano, ruido, textura del papel
  wear: 0.5,      // desgaste: manchas, fallos, tinta que falta
  size: 1,        // tamaño de la trama o de los puntos (multiplicador)
  shift: 0.5,     // desplazamiento: inclinación, registro, arrastre
  gens: 4,        // número de copias (fotocopia de fotocopia)
  paper: 1,       // matricial: 1 = papel continuo (bandas verdes y agujeros), 0 = folio blanco
});

// Presets: un efecto y la posición de sus deslizadores.
export const PRINT_PRESETS = {
  none:      { effect: 'none' },
  xerox77:   { effect: 'xerox', contrast: 0.9, grain: 0.8, wear: 0.75 },
  xerox85:   { effect: 'xerox', contrast: 0.6, grain: 0.4, wear: 0.35 },
  school:    { effect: 'school', contrast: 0.35, grain: 0.5, wear: 0.6, shift: 0.5 },
  copycopy:  { effect: 'copycopy', contrast: 0.6, grain: 0.5, wear: 0.5, gens: 4 },
  lowink:    { effect: 'lowink', grain: 0.5, wear: 0.6 },
  fax:       { effect: 'fax', contrast: 0.5, grain: 0.5, wear: 0.5, size: 1 },
  newspaper: { effect: 'newspaper', contrast: 0.5, grain: 0.5, wear: 0.5, size: 1 },
  dotmatrix: { effect: 'dotmatrix', contrast: 0.5, wear: 0.5, size: 1, shift: 0.4 },
  glitch:    { effect: 'glitch', wear: 0.5, shift: 0.5 },
  riso:      { effect: 'riso', contrast: 0.5, grain: 0.6, wear: 0.4, shift: 0.5 },
  stamp:     { effect: 'stamp', contrast: 0.5, grain: 0.5, wear: 0.5 },
  bleed:     { effect: 'bleed', contrast: 0.5, wear: 0.6, size: 1 },
  scanner:   { effect: 'scanner', wear: 0.5, shift: 0.5 },
};

// Deslizadores que usa cada efecto.
export const PRINT_SLIDERS = {
  none: [],
  xerox: ['contrast', 'grain', 'wear'],
  school: ['contrast', 'grain', 'wear', 'shift'],
  copycopy: ['gens', 'contrast', 'grain', 'wear'],
  lowink: ['grain', 'wear'],
  fax: ['size', 'contrast', 'grain', 'wear'],
  newspaper: ['size', 'contrast', 'grain', 'wear'],
  dotmatrix: ['size', 'contrast', 'wear', 'shift', 'paper'],
  glitch: ['wear', 'shift'],
  riso: ['contrast', 'grain', 'wear', 'shift'],
  stamp: ['contrast', 'grain', 'wear'],
  bleed: ['size', 'contrast', 'wear'],
  scanner: ['wear', 'shift'],
};

/** Valores completos de un preset (lo que no fija, por defecto). */
export const presetParams = name => ({ ...PRINT_DEFAULTS, ...PRINT_PRESETS[name] });

const PHEAD = HEAD + `
uniform sampler2D src;   // imagen de entrada (1 = papel, 0 = tinta), filas de arriba abajo
uniform vec2 res;        // tamaño de salida en píxeles
uniform float S;         // escala: lado mayor / 1024
uniform uint seed;
uniform int toCanvas;    // 1 si se dibuja en el lienzo (origen abajo)
uniform float uContrast, uGrain, uWear, uSize, uShift;
uniform float uMed;
uniform int uPaper;      // matricial: papel continuo sí/no      // mediana del gris de la entrada (para umbrales que se adapten)

// Umbral adaptado a la imagen: un dibujo casi blanco necesita un umbral alto
// para no perder el trazo fino; uno con mucha trama gris, uno más bajo.
float key(float off) { return clamp(uMed - 0.22 + off, 0.45, 0.88); }
// Oscuridad (0 = papel) descontando el gris de fondo de los dibujos muy tramados.
float dark(float v) { return clamp((1.0 - v) - 0.6 * (1.0 - uMed), 0.0, 1.0) / (0.4 + 0.6 * uMed); }

uint hsh(uint x) {
  x ^= x >> 16; x *= 0x7feb352du;
  x ^= x >> 15; x *= 0x846ca68bu;
  x ^= x >> 16; return x;
}
// Aleatorio en [0,1) para la celda entera que contiene c.
float rnd(vec2 c, uint k) {
  uvec2 u = uvec2(ivec2(floor(c)) + 65536);
  return float(hsh(u.x + hsh(u.y + hsh(seed + k * 0x9e3779b9u))) >> 8) / 16777216.0;
}
float rnd1(float c, uint k) { return rnd(vec2(c, 0.0), k); }
float vnoise(vec2 p, uint k) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i, k), rnd(i + vec2(1, 0), k), f.x),
             mix(rnd(i + vec2(0, 1), k), rnd(i + vec2(1, 1), k), f.x), f.y);
}
float fbm(vec2 p, uint k) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p, k * 7u + uint(i));
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / 0.96875;
}
// Coordenadas del píxel con el origen arriba a la izquierda.
vec2 P() {
  vec2 p = gl_FragCoord.xy;
  if (toCanvas == 1) p.y = res.y - p.y;
  return p;
}
float L(vec2 p) { return texture(src, p / res).r; }
// Pequeño desenfoque de 9 muestras bilineales.
float Lb(vec2 p, float r) {
  float s = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) s += L(p + vec2(x, y) * r);
  return s / 9.0;
}
bool inside(vec2 q) { return all(greaterThanEqual(q, vec2(0.0))) && all(lessThan(q, res)); }
// Distancia (relativa al lado menor) al borde más cercano.
float edgeDist(vec2 p) { return min(min(p.x, res.x - p.x), min(p.y, res.y - p.y)) / min(res.x, res.y); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void put(vec3 c) { o = vec4(clamp(c, 0.0, 1.0), 1.0); }
`;

// --- Fotocopia Xerox: alto contraste, negros empastados, grano y bordes sucios
const FS_XEROX = PHEAD + `
void main() {
  vec2 p = P();
  // El tóner engorda el trazo: algo de desenfoque antes del umbral.
  float v = mix(L(p), Lb(p, 1.4 * S), 0.35);
  // Exposición desigual del cristal.
  v += (fbm(p / (240.0 * S), 1u) - 0.5) * (0.1 + 0.25 * uWear);
  float soft = mix(0.22, 0.03, uContrast);
  float thr = key(0.1 * uContrast);
  v = smoothstep(thr - soft, thr + soft, v);
  // Grano del tóner en los medios tonos y negro algo moteado.
  v += (rnd(p, 2u) - 0.5) * 0.9 * uGrain * v * (1.0 - v) * 4.0;
  v = max(v, (1.0 - v) * 0.16 * uGrain * vnoise(p / (2.5 * S), 3u));
  // Motas de polvo en el cristal.
  float speck = step(1.0 - 0.003 * uWear, rnd(p / (2.0 * S), 4u))
              + step(1.0 - 0.0006 * uWear, rnd(p / (5.0 * S), 5u));
  v *= 1.0 - 0.9 * min(speck, 1.0);
  // Bordes sucios: sombra irregular del borde del papel.
  float e = edgeDist(p) - 0.03 * uWear * fbm(p / (30.0 * S), 6u);
  v *= mix(1.0, smoothstep(0.0, 0.045, e), uWear);
  // Una raya del tambor.
  float col = floor(p.x / (1.5 * S));
  v *= 1.0 - 0.35 * uWear * step(0.997, rnd1(col, 7u)) * vnoise(vec2(col, p.y / (60.0 * S)), 8u);
  put(vec3(v) * vec3(1.0, 0.995, 0.985));
}`;

// --- Fotocopiadora del instituto: gastada, torcida, sombra del lomo y franja lateral
const FS_SCHOOL = PHEAD + `
void main() {
  vec2 p = P();
  vec2 c = res * 0.5;
  float ang = radians(-0.6 - 3.0 * uShift);
  vec2 q = rot(ang) * (p - c) * (1.0 + 0.06 * uShift) + c + vec2(0.03 * res.x * uShift, -0.01 * res.y * uShift);
  float v;
  if (inside(q)) {
    v = mix(L(q), Lb(q, 1.6 * S), 0.5);
    float soft = mix(0.35, 0.08, uContrast);
    v = smoothstep(key(0.0) - soft, key(0.0) + soft, v);
    // Negro gastado (gris) y blanco que nunca es blanco del todo.
    v = mix(0.16 + 0.2 * (1.0 - uContrast) + 0.12 * fbm(q / (50.0 * S), 1u), 0.93, v);
    // Sombra del lomo del libro (lado izquierdo de la página).
    float spine = exp(-q.x / (0.07 * res.x)) + 0.4 * exp(-q.x / (0.02 * res.x));
    v *= 1.0 - min(0.85, 0.7 * uWear * spine * (0.8 + 0.4 * fbm(q / (80.0 * S), 2u)));
  } else {
    // Fuera de la hoja: la tapa abierta, casi negra.
    v = 0.1 + 0.08 * fbm(p / (40.0 * S), 3u);
  }
  // Franja gris lateral (borde del cristal).
  v *= 1.0 - 0.45 * uWear * smoothstep(res.x * 0.9, res.x * 0.985, p.x);
  // Rayas verticales del tambor sucio.
  float col = floor(p.x / (2.0 * S));
  float streak = step(1.0 - 0.012 * uWear, rnd1(col, 4u));
  v *= 1.0 - 0.4 * streak * vnoise(vec2(col, p.y / (40.0 * S)), 5u);
  // Grano y motas de tóner.
  v += (rnd(p, 6u) - 0.5) * 0.22 * uGrain;
  v *= 1.0 - 0.8 * step(1.0 - 0.002 * uGrain, rnd(p / (2.0 * S), 7u));
  put(vec3(v));
}`;

// --- Fotocopia de fotocopia: una pasada por copia (se repite N veces)
const FS_COPYGEN = PHEAD + `
uniform int gen;
void main() {
  vec2 p = P();
  vec2 c = res * 0.5;
  uint g = uint(gen);
  // Cada copia sale un poco más grande, movida y torcida.
  vec2 jitter = (vec2(rnd1(float(gen), 1u), rnd1(float(gen), 2u)) - 0.5) * 3.0 * S * uWear;
  vec2 q = rot(radians((rnd1(float(gen), 3u) - 0.5) * 0.6 * uWear)) * (p - c) / (1.0 + 0.006 * uWear) + c + jitter;
  float v;
  if (inside(q)) {
    v = mix(L(q), Lb(q, 0.9 * S), 0.55);
    v += (fbm(p / (170.0 * S), 10u + g) - 0.5) * 0.18 * uWear;
    float soft = mix(0.3, 0.1, uContrast);
    // La primera copia parte del dibujo; las siguientes, de una copia ya en blanco y negro.
    float thr = gen == 0 ? key(-0.04) : 0.55;
    v = smoothstep(thr - soft, thr + soft, v);
    v += (rnd(p, 20u + g) - 0.5) * 0.3 * uGrain * v * (1.0 - v) * 4.0;
    v *= 1.0 - 0.9 * step(1.0 - 0.0012 * uGrain, rnd(p / (2.0 * S), 30u + g));
  } else {
    // El borde de la copia anterior sale como un marco oscuro.
    v = 0.18;
  }
  float e = edgeDist(p) - 0.012 * uWear * fbm(p / (25.0 * S), 40u + g);
  v *= mix(1.0, smoothstep(0.0, 0.012, e), 0.7 * uWear);
  put(vec3(v));
}`;

// --- Falta de tinta: bandas claras, zonas que se desvanecen, inyectores atascados
const FS_LOWINK = PHEAD + `
void main() {
  vec2 p = P();
  float d = 1.0 - L(p);
  float k = 1.0;
  // El cartucho se va gastando de arriba abajo.
  k *= 1.0 - 0.55 * uWear * smoothstep(0.15, 1.0, p.y / res.y);
  // Bandas horizontales (cada pasada del cabezal).
  float band = vnoise(vec2(0.5, p.y / (22.0 * S)), 1u);
  k *= 1.0 - 0.6 * uWear * smoothstep(0.45, 0.85, band);
  // Zonas que se desvanecen de forma irregular.
  k *= 1.0 - 0.75 * uWear * smoothstep(0.5, 0.75, fbm(p / (180.0 * S), 2u));
  // Inyectores atascados: líneas finas sin tinta.
  float row = floor(p.y / (1.6 * S));
  k *= 1.0 - 0.9 * step(1.0 - 0.12 * uGrain, rnd1(row, 3u));
  // Tinta moteada.
  k *= 1.0 - 0.45 * uGrain * rnd(p / (1.3 * S), 4u);
  put(vec3(1.0 - d * clamp(k, 0.0, 1.0)));
}`;

// --- Fax 1992: baja resolución, umbral duro, líneas de ruido y cabecera
const FS_FAX = PHEAD + `
uniform sampler2D over;  // cabecera (texto en el canal alfa)
void main() {
  vec2 p = P();
  vec2 cell = vec2(1.0, 2.0) * 1.6 * S * uSize;   // resolución "estándar": el doble de alto
  float row = floor(p.y / cell.y);
  // Pérdida de sincronía: algunas líneas salen corridas.
  float jit = step(1.0 - 0.06 * uWear, rnd1(row, 1u)) * (rnd1(row, 2u) - 0.5) * 16.0 * S;
  vec2 pc = p + vec2(jit, 0.0);
  vec2 q = (floor(pc / cell) + 0.5) * cell;
  float v = Lb(q, 0.5 * cell.x);
  float th = key(0.12 * uContrast) + (rnd(pc / cell, 3u) - 0.5) * 0.3 * uGrain;
  float ink = step(v, th);
  // Cabecera: banda blanca con el texto del aparato.
  float header = 26.0 * S;
  if (p.y < header) ink = 0.0;
  ink = max(ink, step(0.5, texture(over, q / res).a));
  // Líneas de ruido y líneas perdidas.
  ink = max(ink, step(1.0 - 0.025 * uWear, rnd1(row, 5u)) * step(0.45, vnoise(vec2(pc.x / (7.0 * S), row), 6u)));
  ink *= 1.0 - step(1.0 - 0.03 * uWear, rnd1(row, 7u));
  // Puntos sueltos.
  ink = max(ink, step(1.0 - 0.0015 * uGrain, rnd(pc / cell, 8u)));
  vec3 paper = vec3(0.965, 0.96, 0.92) - 0.03 * uGrain * vnoise(p / (3.0 * S), 9u);
  put(mix(paper, vec3(0.11, 0.11, 0.13), ink));
}`;

// --- Papel de periódico: semitono a 45°, papel amarillento y transparencia
const FS_NEWS = PHEAD + `
void main() {
  vec2 p = P();
  float cell = 5.5 * S * uSize;
  vec2 r = rot(radians(45.0)) * p / cell;
  vec2 f = fract(r) - 0.5;
  float d = 1.0 - Lb(p, cell * 0.33);
  d = clamp((d - 0.02) * mix(1.0, 1.8, uContrast), 0.0, 1.0);
  d *= 0.85 + 0.3 * fbm(p / (120.0 * S), 1u) * (0.5 + uWear);
  float rad = 0.72 * sqrt(d);
  // Tinta que se extiende en el papel poroso: puntos irregulares.
  float dist = length(f) + (vnoise(p / (1.3 * S), 2u) - 0.5) * 0.25 * (0.3 + uGrain);
  float aa = 0.9 / cell;
  float ink = 1.0 - smoothstep(rad - aa, rad + aa, dist);
  ink *= step(0.02, d);
  // Papel de periódico: amarillento, con fibras y la página de detrás.
  vec3 paper = mix(vec3(0.95, 0.94, 0.9), vec3(0.87, 0.82, 0.68), 0.2 + 0.6 * uWear);
  paper *= 0.97 + 0.06 * fbm(p / (45.0 * S), 3u) + (rnd(p, 4u) - 0.5) * 0.06 * uGrain;
  float back = 1.0 - Lb(vec2(res.x - p.x, p.y), 2.0 * S);
  paper *= 1.0 - 0.08 * uWear * back;
  put(mix(paper, vec3(0.13, 0.13, 0.15), ink * 0.94));
}`;

// --- Impresora matricial 1989: puntos en rejilla, pasadas de 8 agujas, papel pijama
const FS_MATRIX = PHEAD + `
const float BAYER[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
void main() {
  vec2 p = P();
  float pitch = 3.4 * S * uSize;
  float margin = 0.05 * res.x;
  // Cada pasada del cabezal imprime 8 filas de puntos y queda algo desalineada.
  float pass = floor(p.y / (pitch * 8.0));
  float off = (rnd1(pass, 1u) - 0.5) * pitch * 1.4 * uShift;
  vec2 pp = p + vec2(off, 0.0);
  vec2 g = floor(pp / pitch);
  vec2 f = fract(pp / pitch) - 0.5;
  vec2 center = (g + 0.5) * pitch - vec2(off, 0.0);
  float d = dark(Lb(center, pitch * 0.45));
  d = clamp((d - 0.02) * mix(1.5, 3.5, uContrast), 0.0, 1.0);
  int bi = int(mod(g.y, 4.0)) * 4 + int(mod(g.x, 4.0));
  float on = step((BAYER[bi] + 0.5) / 16.0, d);
  // Una aguja rota: siempre falta la misma fila de cada pasada.
  float pin = mod(g.y, 8.0);
  if (uWear > 0.2 && pin == floor(rnd1(0.0, 2u) * 8.0)) on = 0.0;
  // La cinta se gasta: pasadas más claras y tinta irregular.
  float fade = mix(1.0, 0.45 + 0.55 * rnd1(pass, 3u), uWear);
  float ribbon = 0.8 + 0.2 * vnoise(p / (2.0 * S), 4u);
  float dotv = 1.0 - smoothstep(0.42, 0.6, length(f));
  float ink = on * dotv * fade * ribbon;
  // Papel continuo: bandas verdes, perforado y agujeros de arrastre.
  float bar = uPaper == 1 ? mod(floor(p.y / (res.y / 22.0)), 2.0) : 0.0;
  vec3 paper = mix(vec3(0.98, 0.98, 0.96), vec3(0.86, 0.94, 0.86), bar);
  float side = min(p.x, res.x - p.x);
  if (uPaper == 1 && side < margin) {
    paper = vec3(0.98, 0.98, 0.96);
    ink = 0.0;
    float hy = margin;
    vec2 hc = vec2(margin * 0.5, (floor(p.y / hy) + 0.5) * hy);
    if (length(vec2(side, p.y) - hc) < margin * 0.22) paper = vec3(0.35);
    if (abs(side - margin) < 0.6 * S && mod(p.y, 6.0 * S) < 3.0 * S) paper *= 0.7;
  }
  put(mix(paper, vec3(0.12, 0.12, 0.17), ink));
}`;

// --- Impresora con error: franjas desplazadas, líneas repetidas, basura y cortes
const FS_GLITCH = PHEAD + `
void main() {
  vec2 p = P();
  vec2 q = p;
  float w = uWear;
  // Franjas finas desplazadas en horizontal.
  float b = floor(p.y / (14.0 * S));
  if (rnd1(b, 1u) > 1.0 - 0.25 * w) q.x += (rnd1(b, 2u) - 0.5) * 0.5 * res.x * uShift;
  // Bloques grandes estirados.
  float big = floor(p.y / (70.0 * S));
  if (rnd1(big, 3u) > 1.0 - 0.2 * w) q.x = q.x * (0.4 + 0.3 * rnd1(big, 4u)) + res.x * 0.5 * rnd1(big, 5u);
  // Cabezal atascado: repite la misma fila.
  float rep = floor(p.y / (45.0 * S));
  if (rnd1(rep, 6u) > 1.0 - 0.14 * w) q.y = rep * 45.0 * S + 2.0;
  q.x = mod(q.x, res.x);
  float v = L(q);
  // Filas de basura (bits sueltos).
  float gr = floor(p.y / (5.0 * S));
  if (rnd1(gr, 7u) > 1.0 - 0.035 * w) v = step(0.45, rnd(vec2(floor(p.x / (5.0 * S)), gr), 8u));
  // Corte: el papel avanza sin imprimir durante un tramo.
  float cut = res.y * (0.45 + 0.4 * rnd1(0.0, 9u));
  if (w > 0.3 && p.y > cut && p.y < cut + res.y * 0.12 * w) {
    v = mix(1.0, v, step(0.96, rnd1(floor(p.y / (3.0 * S)), 10u)));
  }
  put(vec3(v));
}`;

// --- Risografía: dos tintas (rosa fluorescente y azul), registro desplazado y grano
const FS_RISO = PHEAD + `
void main() {
  vec2 p = P();
  vec2 c = res * 0.5;
  // El tambor azul queda movido y un pelín girado.
  vec2 qb = rot(radians(0.5 * uShift)) * (p - c) + c + vec2(6.0, -4.0) * S * uShift;
  vec2 qa = p - vec2(2.0, 3.0) * S * uShift;
  // Rosa: masa de tono (sombras suavizadas).
  float tone = dark(0.5 * (Lb(qa, 4.0 * S) + Lb(qa, 9.0 * S)));
  float dA = smoothstep(0.02, mix(0.5, 0.2, uContrast), tone) * 0.9;
  dA *= mix(1.0, 0.6 + 0.6 * fbm(p / (300.0 * S), 1u), uWear);
  float n = mix(0.5, rnd(p, 2u) * 0.65 + vnoise(p / (1.6 * S), 3u) * 0.35, uGrain);
  float covA = smoothstep(n - 0.08, n + 0.08, dA);
  // Azul: el dibujo.
  float dB = 1.0 - L(qb);
  dB *= mix(1.0, 0.65 + 0.5 * fbm(p / (250.0 * S), 4u), uWear);
  float covB = clamp(dB * (1.0 - 0.5 * uGrain * rnd(p / (1.2 * S), 5u)) * 1.15, 0.0, 1.0);
  vec3 pink = vec3(1.0, 0.28, 0.69), blue = vec3(0.0, 0.47, 0.75);
  vec3 paper = vec3(0.97, 0.955, 0.92) * (0.98 + 0.04 * vnoise(p / (4.0 * S), 6u));
  vec3 col = paper * mix(vec3(1.0), pink, covA) * mix(vec3(1.0), blue * 0.85, covB);
  put(col);
}`;

// --- Sello de goma / linograbado: umbral fuerte, bordes irregulares y huecos
const FS_STAMP = PHEAD + `
void main() {
  vec2 p = P();
  float d = dark(Lb(p, 1.3 * S));
  float n = fbm(p / (5.0 * S), 1u) - 0.5;
  float thr = mix(0.38, 0.12, uContrast);
  float ink = smoothstep(thr - 0.03, thr + 0.03, d + n * 0.5 * (0.2 + uGrain));
  // Presión desigual y huecos donde la goma no tocó el papel.
  float press = fbm(p / (260.0 * S), 2u);
  ink *= mix(0.55, 1.0, smoothstep(0.25, 0.6, press + 0.3 * (1.0 - uWear)));
  float voids = smoothstep(0.64 - 0.14 * uWear, 0.72 - 0.14 * uWear, fbm(p / (14.0 * S), 3u));
  ink *= 1.0 - 0.7 * voids;
  // Textura del papel que asoma en la tinta.
  ink *= 1.0 - 0.35 * uGrain * step(0.6, rnd(p / (1.2 * S), 4u));
  vec3 paper = vec3(0.96, 0.94, 0.88) * (0.97 + 0.05 * fbm(p / (30.0 * S), 5u));
  put(mix(paper, vec3(0.1, 0.08, 0.09), ink));
}`;

// --- Tinta corrida: desenfoque amplio (dos pases) y mezcla final
const FS_BLUR = PHEAD + `
uniform vec2 dir;
uniform float sigma;
void main() {
  vec2 p = gl_FragCoord.xy;
  float s = 0.0, ws = 0.0;
  int K = int(ceil(1.5 * sigma));
  for (int i = -64; i <= 64; i++) {
    if (i < -K || i > K) continue;
    float x = float(i) * 2.0;
    float w = exp(-0.5 * x * x / (sigma * sigma));
    s += w * L(p + dir * x);
    ws += w;
  }
  o = vec4(vec3(s / ws), 1.0);
}`;

const FS_BLEED = PHEAD + `
uniform sampler2D wide;  // la imagen muy desenfocada
void main() {
  vec2 p = P();
  // Zonas mojadas.
  float wet = fbm(p / (260.0 * S), 1u);
  float lim = 0.63 - 0.14 * uWear;
  float m = smoothstep(lim, lim + 0.08, wet);
  // La tinta avanza por las fibras: desplazamiento irregular.
  vec2 w = (vec2(fbm(p / (12.0 * S), 2u), fbm(p / (12.0 * S), 3u)) - 0.5) * 8.0 * S * m;
  float d0 = 1.0 - L(p + w);
  float d1 = 1.0 - texture(wide, (p + w) / res).r;
  float feather = smoothstep(0.15, mix(0.45, 0.25, uContrast), d1 * 1.5 + (vnoise(p / (2.5 * S), 4u) - 0.5) * 0.12);
  float d = max(d0 * (1.0 - 0.4 * m), feather * m * 0.45);
  // Cerco donde se secó el agua.
  float ring = exp(-pow((wet - lim) / 0.01, 2.0)) * uWear;
  vec3 paper = vec3(0.97, 0.96, 0.93) * mix(1.0, 0.93, m) - ring * vec3(0.1, 0.12, 0.16);
  vec3 deep = vec3(0.07, 0.09, 0.22), diluted = vec3(0.4, 0.48, 0.74);
  vec3 inkc = mix(diluted, deep, smoothstep(0.2, 0.8, d0) * (1.0 - 0.5 * m) + (1.0 - m) * 0.5);
  put(mix(paper, inkc, clamp(d, 0.0, 1.0)));
}`;

// --- Escáner con el folio movido: un tramo estirado y arrastrado
const FS_SCANNER = PHEAD + `
void main() {
  vec2 p = P();
  float y0 = res.y * (0.25 + 0.4 * rnd1(0.0, 1u));
  float len = res.y * (0.04 + 0.3 * uShift);
  float k = 0.2;   // en el tramo arrastrado solo entra el 20% del original
  float drift = 10.0 * S * uShift;
  vec2 q = p;
  float v;
  if (p.y >= y0 && p.y < y0 + len) {
    float t = (p.y - y0) / len;
    q.y = y0 + (p.y - y0) * k;
    q.x += t * drift + sin(t * 9.0 + rnd1(0.0, 2u) * 6.0) * 2.5 * S * uShift;
    // Arrastre: borrón vertical.
    v = 0.0;
    for (int i = 0; i < 8; i++) v += L(q - vec2(0.0, float(i) * 1.5 * S));
    v /= 8.0;
  } else if (p.y >= y0 + len) {
    q.y = p.y - len * (1.0 - k);
    q.x += drift;
    v = L(q);
  } else {
    v = L(q);
  }
  vec3 c = vec3(v);
  // Lo que queda al final: la tapa del escáner.
  float lidTop = res.y - len * (1.0 - k);
  if (p.y >= lidTop) c = vec3(0.97 - 0.03 * vnoise(p / (30.0 * S), 3u));
  c *= 1.0 - 0.5 * exp(-abs(p.y - lidTop) / (3.0 * S));
  // Sombra del borde de la hoja (la tapa no cierra del todo).
  float edge = smoothstep(res.x * 0.94, res.x, p.x - drift * 0.5) * uWear;
  c = mix(c, vec3(0.08), 0.85 * edge);
  // Columnas del sensor estropeadas.
  float col = floor(p.x);
  float dead = step(1.0 - 0.003 * uWear, rnd1(col, 4u));
  c = mix(c, c * vec3(1.0, 0.75 + 0.2 * rnd1(col, 5u), 0.6 + 0.4 * rnd1(col, 6u)), dead);
  // Luz de la lámpara algo desigual.
  c *= 1.0 - 0.06 * uWear * vnoise(vec2(p.x / (200.0 * S), 0.5), 7u);
  put(c);
}`;

// Efectos de un solo pase.
const SIMPLE = {
  xerox: 'xerox', school: 'school', lowink: 'lowink', fax: 'fax', newspaper: 'newspaper',
  dotmatrix: 'dotmatrix', glitch: 'glitch', riso: 'riso', stamp: 'stamp', scanner: 'scanner',
};

export class TrazzoPrint {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.kit = new GLKit(canvas);
    this.kit.addPrograms({
      xerox: FS_XEROX,
      school: FS_SCHOOL,
      copygen: FS_COPYGEN,
      lowink: FS_LOWINK,
      fax: FS_FAX,
      newspaper: FS_NEWS,
      dotmatrix: FS_MATRIX,
      glitch: FS_GLITCH,
      riso: FS_RISO,
      stamp: FS_STAMP,
      blur: FS_BLUR,
      bleed: FS_BLEED,
      scanner: FS_SCANNER,
    });
    this.seed = 1;
    this.input = null;
    this.targets = null;
    this.overlay = null;
  }

  /** Otro grano / otros fallos aleatorios. */
  reseed() {
    this.seed = (this.seed * 1103515245 + 12345) >>> 0 || 1;
  }

  /**
   * Reimprime el contenido de un lienzo con un efecto.
   * @param {HTMLCanvasElement} source  lienzo del estilo (Boceto o Plumilla)
   * @param {object} p  parámetros (ver PRINT_DEFAULTS)
   */
  render(source, p) {
    const kit = this.kit;
    const gl = kit.gl;
    const w = source.width, h = source.height;
    if (!w || !h || p.effect === 'none') return;

    if (!this.input || this.input.w !== w || this.input.h !== h) {
      kit.free({ input: this.input, overlay: this.overlay });
      kit.free(this.targets);
      this.input = kit.texture(w, h, gl.RGBA8, null, true);
      this.targets = { a: kit.target(w, h, gl.RGBA16F, true), b: kit.target(w, h, gl.RGBA16F, true) };
      this.overlay = null;
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.input.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);

    const S = Math.max(w, h) / 1024;
    const med = kit.levels(this.input, 0.5, 0.5)[0];
    const common = {
      res: ['2f', w, h],
      S: ['1f', S],
      seed: ['1ui', this.seed],
      uContrast: ['1f', p.contrast],
      uGrain: ['1f', p.grain],
      uWear: ['1f', p.wear],
      uSize: ['1f', p.size],
      uShift: ['1f', p.shift],
      uMed: ['1f', med],
      uPaper: ['1i', p.paper ? 1 : 0],
    };
    const toCanvas = ['1i', 1];
    const t = this.targets;

    if (p.effect === 'copycopy') {
      const n = Math.max(1, Math.round(p.gens));
      let src = this.input;
      for (let g = 0; g < n; g++) {
        const last = g === n - 1;
        const dst = last ? null : (src === t.a ? t.b : t.a);
        kit.pass('copygen', dst, { ...common, src: src.tex, gen: ['1i', g], toCanvas: ['1i', last ? 1 : 0] });
        src = dst;
      }
    } else if (p.effect === 'bleed') {
      const sigma = (3 + 6 * p.size) * S;
      kit.pass('blur', t.a, { ...common, src: this.input.tex, dir: ['2f', 1, 0], sigma: ['1f', sigma], toCanvas: ['1i', 0] });
      kit.pass('blur', t.b, { ...common, src: t.a.tex, dir: ['2f', 0, 1], sigma: ['1f', sigma], toCanvas: ['1i', 0] });
      kit.pass('bleed', null, { ...common, src: this.input.tex, wide: t.b.tex, toCanvas });
    } else if (p.effect === 'fax') {
      kit.pass('fax', null, { ...common, src: this.input.tex, over: this.#faxHeader(w, h, S).tex, toCanvas });
    } else if (SIMPLE[p.effect]) {
      kit.pass(SIMPLE[p.effect], null, { ...common, src: this.input.tex, toCanvas });
    }
  }

  /** PNG del resultado actual. */
  toBlob() {
    return this.kit.toBlob();
  }

  destroy() {
    this.kit.free({ input: this.input, overlay: this.overlay });
    this.kit.free(this.targets);
    this.kit.destroy();
  }

  // Cabecera del fax: fecha de hoy (pero de 1992), remitente y página.
  #faxHeader(w, h, S) {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const text = `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-92  ${pad(now.getHours())}:${pad(now.getMinutes())}` +
      '      DFX TRAZZO                    P.01';
    const key = `${w}x${h}:${text}`;
    if (this.overlay?.key === key) return this.overlay;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.font = `bold ${Math.round(13 * S)}px "Courier New", monospace`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 10 * S, 13 * S, w - 20 * S);
    this.kit.free({ overlay: this.overlay });
    this.overlay = this.kit.texture(w, h, this.kit.gl.RGBA8, c, true);
    this.overlay.key = key;
    return this.overlay;
  }
}
