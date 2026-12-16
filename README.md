# Trazzo V.3

Convierte una foto en un boceto de tinta. Todo ocurre en el navegador: no hay
servidor, ni PHP, ni carpeta `output/`, y la foto nunca sale del dispositivo.

Desde la V.2 el efecto se calcula en la GPU (WebGL2) y se ajusta en tiempo
real con tres deslizadores:

- **Intensidad**: cuántas veces se multiplica el boceto consigo mismo (5 en la versión PHP). Más alto, más oscuro.
- **Ángulo del trazo**: dirección de las rayas (120° por defecto).
- **Largo del trazo**: longitud de las rayas (el sigma de `-sketch`, 6 por defecto).

Además, **Otro grano** genera otra versión aleatoria del mismo boceto y, al
mantener pulsada la imagen, se ve la foto original para comparar.

### Estilo Plumilla (V.3)

Un segundo estilo, inspirado en el dibujo a plumilla: en vez de difuminar la
foto, la dibuja con líneas de tinta reales (`trazzo-ink.js`, solo WebGL2).

- **Contornos** con XDoG guiado por el flujo de los bordes (FDoG): diferencia
  de gaussianas a lo ancho del borde y suavizado a lo largo, así que las
  líneas salen limpias y continuas.
- **Dirección del trazo**: un campo de flujo (*edge tangent flow*, a partir
  del tensor de estructura) hace que las rayas sigan las curvas de la cara,
  la ropa, etc.
- **Sombreado por tramas**: el tono se divide en 4 niveles y cada nivel añade
  una capa de rayado (simple, cruzado, doble cruzado) o de punteado. Las
  rayas acaban en punta.

Deslizadores: Sombras, Separación de líneas, Grosor de línea, Largo de la
raya, Seguir la forma (0% = todas las rayas con el ángulo base), Ángulo base,
Contorno (0 = sin contorno) y Detalle del contorno. Se procesa a 1600 px.

El motor WebGL reproduce paso a paso la receta de ImageMagick
(`trazzo-recipe.js`), con el mismo núcleo de desenfoque de movimiento, bordes,
normalizado y fusión "color dodge", así que el resultado es equivalente.
ImageMagick en WebAssembly (`@imagemagick/magick-wasm` 0.0.47) solo se descarga
si hace falta: en navegadores sin WebGL2 (entonces cada cambio tarda unos
segundos) o para abrir formatos que el navegador no entiende, como HEIC.

## Archivos

- `index.html`: página.
- `image-sketch-uploader.js`: el Web Component (arrastrar, elegir estilo, deslizadores, comparar, descargar).
- `trazzo-gl.js`: el motor WebGL2 del estilo Boceto.
- `trazzo-ink.js`: el motor WebGL2 del estilo Plumilla.
- `trazzo-glkit.js`: utilidades WebGL2 compartidas por los dos motores.
- `trazzo-worker.js`: Web Worker con ImageMagick, de reserva.
- `trazzo-recipe.js`: la receta del efecto en ImageMagick, traducida de los comandos `convert` de `process.php`.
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

## Licencia

- **Código** (`index.html`, `*.js`): © 2026 DFX · defectosespeciales.com. Se distribuye bajo **GNU GPL v3 o posterior** (`GPL-3.0-or-later`), con el texto completo en [`LICENSE`](LICENSE). Puedes usarlo, estudiarlo, modificarlo y redistribuirlo, pero cualquier versión derivada que publiques tiene que llevar también la GPL y su código fuente.
- **Logos y gráficos** (`trazzo.png`, `favicon.ico`): © 2026 DFX · defectosespeciales.com. Se distribuyen bajo **Creative Commons Atribución-NoComercial 4.0 Internacional** (`CC BY-NC 4.0`), con el texto completo en [`LICENSE-CC-BY-NC-4.0.txt`](LICENSE-CC-BY-NC-4.0.txt). Puedes compartirlos y adaptarlos citando la autoría, pero no con fines comerciales.
- **Librerías de terceros** (`vendor/`): conservan sus propias licencias. magick-wasm e ImageMagick van bajo Apache-2.0, con sus textos en `vendor/magick-wasm/`.
- Las imágenes que crea cada persona con la herramienta son suyas. Estas licencias no se aplican a ellas.
