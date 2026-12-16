# Trazzo (versión sin PHP)

Convierte una foto en un boceto de tinta, igual que `trazzo_bak`, pero todo el
procesado ocurre en el navegador con ImageMagick compilado a WebAssembly
(`@imagemagick/magick-wasm` 0.0.47, ImageMagick 7.1.2). No hay servidor, ni
PHP, ni carpeta `output/`: la foto nunca sale del dispositivo.

## Archivos

- `index.html`: página.
- `image-sketch-uploader.js`: el Web Component de siempre (arrastrar, previsualizar, descargar). Ahora usa un Worker en vez de `process.php`.
- `trazzo-worker.js`: Web Worker que carga ImageMagick y procesa la imagen sin congelar la página.
- `trazzo-recipe.js`: la receta del efecto, traducida de los comandos `convert` de `process.php`.
- `vendor/magick-wasm/`: la librería (JS + `magick.wasm`, ~15 MB, ~5 MB comprimido) con su licencia.

## Probar en local

Los módulos y el Worker no funcionan abriendo el archivo con doble clic
(`file://`): hace falta un servidor estático cualquiera. Por ejemplo, desde esta carpeta:

    npx serve .
    # o bien
    python -m http.server 8000

y abrir http://localhost:8000 (o el puerto que indique).

## Publicar

Basta con subir la carpeta tal cual a cualquier hosting estático (tu Apache
actual, Netlify, GitHub Pages, Cloudflare Pages...). El `.htaccess` incluido
ya declara el tipo `application/wasm` para Apache.

## Diferencias con la versión PHP

- ImageMagick 7 genera el efecto `-sketch` bastante más claro que el
  ImageMagick 6 del servidor. Para igualar tono y contraste se usa sigma 6 en
  vez de 20 (`DEFAULTS.sketchSigma` en `trazzo-recipe.js`). El resultado es
  equivalente pero no idéntico: el grano de fondo es algo más punteado y
  menos rayado. Además, `-sketch` usa ruido aleatorio, así que ni siquiera
  la versión PHP da dos veces la misma imagen.
- Corrige la rotación de las fotos de móvil (orientación EXIF).
- Corrige el resaltado de la zona de arrastre, que en la versión anterior no funcionaba.
