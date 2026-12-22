/* Trazzo — © 2026 DFX (defectosespeciales.com)
 * Autor: DFX. Todos los derechos reservados.
 */
// Receta de Trazzo: traducción directa de los dos comandos `convert` de process.php
// a la API de magick-wasm. No depende del navegador, así que sirve también en Node
// para comparar resultados.
//
//   convert IN -resize 1024x1024 -colorspace Gray -unsharp 0x1+1+0.005 \
//     -sketch 0x20+120 -blur 0x1 -normalize -contrast \
//     -background white -flatten PNG32:TMP
//   convert TMP TMP -compose Multiply -composite (x4) PNG32:OUT

export const DEFAULTS = Object.freeze({
  size: 1024,     // -resize 1024x1024 (ajusta dentro, conserva proporción)
  // En PHP era -sketch 0x20+120 (ImageMagick 6). El -sketch de ImageMagick 7,
  // que es el que trae magick-wasm, sale mucho más claro con sigma 20; con 6
  // se obtienen el mismo tono y contraste (medido sobre fotos de prueba).
  sketchSigma: 6,
  sketchAngle: 120,
  layers: 5,      // 1 imagen base + 4 multiplicaciones
});

/**
 * @param {typeof import('./vendor/magick-wasm/magick-wasm.js')} Magick  módulo magick-wasm ya inicializado
 * @param {Uint8Array} input  bytes de la imagen original (JPG, PNG, WebP, HEIC...)
 * @param {Partial<typeof DEFAULTS>} [options]
 * @returns {Uint8Array} PNG resultante
 */
export function trazzo(Magick, input, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const {
    ImageMagick, MagickFormat, MagickColors, ColorSpace,
    AlphaAction, CompositeOperator, MagickGeometry,
  } = Magick;

  return ImageMagick.read(input, (img) => {
    // Mejora sobre la versión PHP: respeta la rotación EXIF de las fotos de móvil.
    img.autoOrient();

    // Paso 1: boceto
    img.resize(new MagickGeometry(o.size, o.size));
    img.colorSpace = ColorSpace.Gray;
    img.unsharpMask(0, 1, 1, 0.005);
    img.sketch(0, o.sketchSigma, o.sketchAngle);
    img.blur(0, 1);
    img.normalize();
    img.contrast();
    img.backgroundColor = MagickColors.White;
    img.alpha(AlphaAction.Remove); // equivalente a -background white -flatten

    // Paso 2: multiplicar la imagen consigo misma (layers - 1) veces
    return img.clone((layer) => {
      for (let i = 1; i < o.layers; i++) {
        img.composite(layer, CompositeOperator.Multiply);
      }
      return img.write(MagickFormat.Png32, (data) => new Uint8Array(data));
    });
  });
}

/**
 * Solo decodifica: para formatos que el navegador no sabe abrir (p. ej. HEIC),
 * devuelve un PNG ya girado y reducido que luego procesa el motor WebGL.
 */
export function decodeToPng(Magick, input, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const { ImageMagick, MagickFormat, MagickGeometry } = Magick;
  return ImageMagick.read(input, (img) => {
    img.autoOrient();
    img.resize(new MagickGeometry(o.size, o.size));
    return img.write(MagickFormat.Png32, (data) => new Uint8Array(data));
  });
}
