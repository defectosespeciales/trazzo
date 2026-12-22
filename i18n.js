/* Trazzo — © 2026 DFX (defectosespeciales.com)
 * Autor: DFX. Todos los derechos reservados.
 */
// Textos de la interfaz en inglés (idioma principal) y español. El idioma se
// elige así: 1) ?lang=en|es en la URL, 2) el que la persona haya escogido antes
// (localStorage), 3) el del navegador, 4) inglés. El cambio se aplica al
// momento, sin recargar.

const STRINGS = {
  es: {
    'lang.label': 'Idioma',
    'drop': '📁 Arrastra una imagen o haz clic aquí',
    'compare.title': 'Mantén pulsado para ver la foto original',
    'result.alt': 'Resultado',
    'original.alt': 'Original',
    'hint': 'Mantén pulsada la imagen para compararla con la original. Suelta otra foto aquí para cambiarla.',
    'style.label': 'Estilo',
    'tech.label': 'Técnica',
    'tech.hatch': 'Rayado',
    'tech.stipple': 'Punteado',
    'reseed': '🎲 Otro grano',
    'reset': '↺ Restablecer',
    'download': '⬇ Descargar PNG',
    'change': '📁 Cambiar imagen',
    'privacy': 'Tu imagen se procesa en este dispositivo y no se envía a ningún servidor.',

    'style.sketch': 'Boceto',
    'style.ink': 'Plumilla',
    'file.sketch': 'boceto',
    'file.ink': 'plumilla',
    's.layers': 'Intensidad',
    's.sketchAngle': 'Ángulo del trazo',
    's.sketchSigma': 'Largo del trazo',
    's.shade': 'Sombras',
    's.spacing': 'Separación de líneas',
    's.width': 'Grosor de línea',
    's.length': 'Largo de la raya',
    's.follow': 'Seguir la forma',
    's.angle': 'Ángulo base',
    's.contour': 'Contorno',
    's.detail': 'Detalle del contorno',
    'noContour': 'sin contorno',

    'print.label': 'Impresión',
    'p.none': 'Sin efecto',
    'p.xerox77': 'Fotocopia Xerox 1977',
    'p.xerox85': 'Fotocopia Xerox 1985',
    'p.school': 'Fotocopiadora del instituto',
    'p.copycopy': 'Fotocopia de fotocopia',
    'p.lowink': 'Falta de tinta',
    'p.fax': 'Fax 1992',
    'p.newspaper': 'Papel de periódico',
    'p.dotmatrix': 'Impresora matricial 1989',
    'p.glitch': 'Impresora con error',
    'p.riso': 'Risografía',
    'p.stamp': 'Sello de goma',
    'p.bleed': 'Tinta corrida',
    'p.scanner': 'Escáner movido',
    'ps.gens': 'Copias',
    'ps.size': 'Tamaño de punto',
    'ps.contrast': 'Contraste',
    'ps.grain': 'Grano',
    'ps.wear': 'Desgaste',
    'ps.shift': 'Desplazamiento',
    'ps.paper': 'Papel continuo (bandas y agujeros)',

    'progress.engine': 'Cargando el motor de imagen (solo la primera vez)…',
    'progress.processing': 'Procesando imagen…',
    'progress.special': 'Abriendo un formato especial (solo la primera vez tarda más)…',
    'progress.opening': 'Abriendo la imagen…',

    'err.prefix': 'Error: ',
    'err.notImage': 'Por favor, selecciona una imagen válida.',
    'err.open': 'No se pudo abrir la imagen: ',
    'err.ink': 'No se pudo iniciar el estilo Plumilla: ',
    'err.print': 'No se pudo iniciar el efecto de impresión: ',
    'err.engineLoad': 'No se pudo cargar el motor de imagen: ',
    'err.engineStart': 'No se pudo iniciar el motor de imagen: ',
    'err.unknown': 'error desconocido',
    'err.webgl': 'Este navegador no admite WebGL2 con texturas en coma flotante.',
    'err.export': 'No se pudo exportar la imagen.',

    'foot.author': 'Autor:',
    'foot.rights': 'Todos los derechos reservados.',
  },
  en: {
    'lang.label': 'Language',
    'drop': '📁 Drag an image here or click to choose one',
    'compare.title': 'Press and hold to see the original photo',
    'result.alt': 'Result',
    'original.alt': 'Original',
    'hint': 'Press and hold the image to compare it with the original. Drop another photo here to replace it.',
    'style.label': 'Style',
    'tech.label': 'Technique',
    'tech.hatch': 'Hatching',
    'tech.stipple': 'Stippling',
    'reseed': '🎲 New grain',
    'reset': '↺ Reset',
    'download': '⬇ Download PNG',
    'change': '📁 Change image',
    'privacy': 'Your image is processed on this device and is never sent to a server.',

    'style.sketch': 'Sketch',
    'style.ink': 'Pen & ink',
    'file.sketch': 'sketch',
    'file.ink': 'pen-ink',
    's.layers': 'Intensity',
    's.sketchAngle': 'Stroke angle',
    's.sketchSigma': 'Stroke length',
    's.shade': 'Shadows',
    's.spacing': 'Line spacing',
    's.width': 'Line weight',
    's.length': 'Stroke length',
    's.follow': 'Follow the form',
    's.angle': 'Base angle',
    's.contour': 'Outline',
    's.detail': 'Outline detail',
    'noContour': 'no outline',

    'print.label': 'Print',
    'p.none': 'No effect',
    'p.xerox77': 'Xerox copy 1977',
    'p.xerox85': 'Xerox copy 1985',
    'p.school': 'School photocopier',
    'p.copycopy': 'Copy of a copy',
    'p.lowink': 'Low ink',
    'p.fax': 'Fax 1992',
    'p.newspaper': 'Newsprint',
    'p.dotmatrix': 'Dot-matrix printer 1989',
    'p.glitch': 'Glitchy printer',
    'p.riso': 'Risograph',
    'p.stamp': 'Rubber stamp',
    'p.bleed': 'Running ink',
    'p.scanner': 'Shifted scan',
    'ps.gens': 'Copies',
    'ps.size': 'Dot size',
    'ps.contrast': 'Contrast',
    'ps.grain': 'Grain',
    'ps.wear': 'Wear',
    'ps.shift': 'Shift',
    'ps.paper': 'Continuous paper (bars and holes)',

    'progress.engine': 'Loading the image engine (first time only)…',
    'progress.processing': 'Processing image…',
    'progress.special': 'Opening a special format (slower the first time)…',
    'progress.opening': 'Opening the image…',

    'err.prefix': 'Error: ',
    'err.notImage': 'Please choose a valid image.',
    'err.open': 'Could not open the image: ',
    'err.ink': 'Could not start the Pen & ink style: ',
    'err.print': 'Could not start the print effect: ',
    'err.engineLoad': 'Could not load the image engine: ',
    'err.engineStart': 'Could not start the image engine: ',
    'err.unknown': 'unknown error',
    'err.webgl': 'This browser does not support WebGL2 with floating-point textures.',
    'err.export': 'Could not export the image.',

    'foot.author': 'Author:',
    'foot.rights': 'All rights reserved.',
  },
};

export const LANGS = { en: 'EN', es: 'ES' };
const KEY = 'trazzo.lang';

function detect() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl in STRINGS) return fromUrl;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved in STRINGS) return saved;
  } catch { /* almacenamiento bloqueado */ }
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || 'en'];
  for (const l of prefs) {
    const code = String(l).slice(0, 2).toLowerCase();
    if (code in STRINGS) return code;
  }
  return 'en';
}

let lang = detect();
const listeners = new Set();

export const getLang = () => lang;

/** Texto traducido de una clave (cae al inglés y luego a la propia clave). */
export const t = key => STRINGS[lang][key] ?? STRINGS.en[key] ?? key;

/** Traduce los elementos con data-i18n (texto) y data-i18n-<atributo> de una raíz. */
export function translateDom(root) {
  for (const el of root.querySelectorAll('*')) {
    for (const { name, value } of [...el.attributes]) {
      if (name === 'data-i18n') el.textContent = t(value);
      else if (name.startsWith('data-i18n-')) el.setAttribute(name.slice(10), t(value));
    }
  }
}

function applyDocument() {
  document.documentElement.lang = lang;
  translateDom(document);
}

export function setLang(next) {
  if (!(next in STRINGS) || next === lang) return;
  lang = next;
  try { localStorage.setItem(KEY, lang); } catch { /* sin persistencia */ }
  applyDocument();
  for (const fn of listeners) fn(lang);
}

export const onLangChange = fn => listeners.add(fn);

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyDocument);
else applyDocument();
