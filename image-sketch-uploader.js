/* SPDX-License-Identifier: GPL-3.0-or-later
 * Trazzo — © 2026 DFX (defectosespeciales.com)
 */
import { TrazzoGL, GL_DEFAULTS, webglSupported } from './trazzo-gl.js';

class ImageSketchUploader extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          font-family: 'Segoe UI', sans-serif;
          max-width: 700px;
          margin: 2em auto;
          padding: 2em;
          background: #fff;
          border-radius: 12px;
          box-shadow: 0 8px 20px rgba(0,0,0,0.05);
        }

        h2 {
          text-align: center;
          color: #6c5ce7;
        }

        .drop-area {
          border: 2px dashed #ccc;
          border-radius: 12px;
          padding: 40px;
          text-align: center;
          cursor: pointer;
          transition: all 0.3s ease;
          color: #888;
        }

        .drop-area.highlight {
          border-color: #6c5ce7;
          background-color: #f0ebff;
        }

        .preview-container {
          margin-top: 1em;
          text-align: center;
          display: block ruby;
        }

        .preview-container img {
          max-width: 100%;
          max-height: 300px;
          display: none;
          border-radius: 12px;
          box-shadow: 0 4px 10px rgba(0,0,0,0.1);
        }

        button {
          display: block;
          margin: 2em auto 0;
          padding: 12px 24px;
          font-size: 1em;
          border: none;
          border-radius: 10px;
          background-color: #6c5ce7;
          color: white;
          cursor: pointer;
          transition: 0.3s ease;
        }

        button:hover {
          background-color: #5a4bcf;
        }

        .result {
          margin-top: 2em;
          text-align: center;
          display: none;
        }

        .result img {
          max-width: 100%;
          border-radius: 12px;
        }

        .download-link {
          display: inline-block;
          margin-top: 1em;
          padding: 10px 20px;
          background-color: #2d3436;
          color: #fff;
          text-decoration: none;
          border-radius: 10px;
        }

        input[type="file"] {
          display: none;
        }

        /* Progress bar (indeterminate) */
        #progressContainer {
          display: none;
          margin-top: 1.5em;
        }

        .progress-bar {
          width: 100%;
          height: 6px;
          background: #e0e0e0;
          border-radius: 4px;
          overflow: hidden;
          position: relative;
        }

        .progress-bar-inner {
          width: 30%;
          height: 100%;
          background: #6c5ce7;
          border-radius: 4px;
          animation: loading 1s linear infinite;
          position: absolute;
          left: -30%;
        }

        .title {
          width: 50%;
          text-align: center;
          margin: auto;
          display: block ruby;
        }

        .status {
          text-align: center;
          color: #888;
          font-size: 0.9em;
          margin: 0.8em 0 0;
        }

        .privacy {
          text-align: center;
          color: #aaa;
          font-size: 0.8em;
          margin-top: 2em;
        }

        .canvas-wrap {
          position: relative;
          display: inline-block;
          max-width: 100%;
          line-height: 0;
          cursor: pointer;
          user-select: none;
          -webkit-user-select: none;
          -webkit-touch-callout: none;
        }

        .canvas-wrap canvas,
        .canvas-wrap img {
          max-width: 100%;
          border-radius: 12px;
        }

        .canvas-wrap .original {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: none;
        }

        .canvas-wrap.show-original .original {
          display: block;
        }

        .hint {
          color: #aaa;
          font-size: 0.8em;
          margin: 0.6em 0 0;
        }

        .controls {
          margin: 1.5em auto 0;
          max-width: 420px;
          text-align: left;
        }

        .controls label {
          display: block;
          margin-bottom: 1em;
          color: #444;
          font-size: 0.95em;
        }

        .controls label span {
          display: flex;
          justify-content: space-between;
        }

        .controls output {
          color: #6c5ce7;
          font-variant-numeric: tabular-nums;
        }

        .controls input[type="range"] {
          width: 100%;
          accent-color: #6c5ce7;
        }

        .buttons {
          display: flex;
          gap: 0.6em;
          justify-content: center;
        }

        button.secondary {
          margin: 0;
          padding: 8px 16px;
          font-size: 0.9em;
          background-color: #f0ebff;
          color: #6c5ce7;
        }

        button.secondary:hover {
          background-color: #e2d9ff;
        }

        .result.busy canvas,
        .result.busy #fallbackImg {
          opacity: 0.6;
        }

        @keyframes loading {
          0%   { left: -30%; }
          50%  { left: 50%; }
          100% { left: 100%; }
        }
      </style>
      <img src="trazzo.png" alt="Trazzo" class="title">
      <div class="drop-area" id="drop-area">
        <p>📁 Arrastra una imagen o haz clic aquí</p>
        <input type="file" id="fileElem" accept="image/*,.heic,.heif">
      </div>
      <div class="preview-container">
        <img id="preview" src="" alt="Previsualización">
      </div>
      <div id="progressContainer">
        <div class="progress-bar">
          <div class="progress-bar-inner"></div>
        </div>
        <p class="status" id="status"></p>
      </div>

      <div class="result" id="result">
        <h3>Resultado:</h3>
        <div class="canvas-wrap" id="canvasWrap" title="Mantén pulsado para ver la foto original">
          <canvas id="canvas"></canvas>
          <img id="fallbackImg" alt="Resultado">
          <img id="original" class="original" alt="Original">
        </div>
        <p class="hint">Mantén pulsada la imagen para compararla con la original.</p>

        <div class="controls">
          <label>
            <span>Intensidad <output id="layersOut"></output></span>
            <input type="range" id="layers" min="1" max="10" step="0.1">
          </label>
          <label>
            <span>Ángulo del trazo <output id="angleOut"></output></span>
            <input type="range" id="angle" min="0" max="180" step="1">
          </label>
          <label>
            <span>Largo del trazo <output id="sigmaOut"></output></span>
            <input type="range" id="sigma" min="1" max="20" step="0.5">
          </label>
          <div class="buttons">
            <button type="button" id="reseed" class="secondary">🎲 Otro grano</button>
            <button type="button" id="reset" class="secondary">↺ Restablecer</button>
          </div>
        </div>

        <a id="downloadLink" class="download-link" href="#">⬇ Descargar</a>
      </div>
      <p class="privacy">Tu imagen se procesa en este dispositivo y no se envía a ningún servidor.</p>
    `;
  }

  connectedCallback() {
    const $ = id => this.shadowRoot.getElementById(id);
    const dropArea = $('drop-area');
    const fileElem = $('fileElem');
    const preview = $('preview');
    const resultDiv = $('result');
    const canvas = $('canvas');
    const fallbackImg = $('fallbackImg');
    const original = $('original');
    const canvasWrap = $('canvasWrap');
    const downloadLink = $('downloadLink');
    const progressContainer = $('progressContainer');
    const status = $('status');

    const sliders = {
      layers: { input: $('layers'), out: $('layersOut'), fmt: v => v.toFixed(1) },
      sketchAngle: { input: $('angle'), out: $('angleOut'), fmt: v => `${Math.round(v)}°` },
      sketchSigma: { input: $('sigma'), out: $('sigmaOut'), fmt: v => v.toFixed(1) },
    };

    // Motor principal: WebGL2, en tiempo real. Si el navegador no lo admite se
    // usa ImageMagick (WASM) en un Worker, que tarda unos segundos por cambio.
    let gl = null;
    if (webglSupported()) {
      try {
        gl = new TrazzoGL(canvas);
      } catch (err) {
        console.warn('WebGL no disponible, se usa ImageMagick:', err);
      }
    }
    canvas.style.display = gl ? '' : 'none';
    fallbackImg.style.display = gl ? 'none' : '';

    // ImageMagick solo se descarga (~5 MB) si hace falta: sin WebGL, o para
    // abrir formatos que el navegador no entiende (HEIC...).
    let magick = null;
    const getMagick = () =>
      (magick ??= new TrazzoEngine(new URL('./trazzo-worker.js', import.meta.url)));

    const params = { ...GL_DEFAULTS };
    let uploadedBytes = null;   // para el modo ImageMagick
    let originalUrl = null;
    let resultUrl = null;
    let loading = false;

    const showProgress = text => {
      progressContainer.style.display = text ? 'block' : 'none';
      status.textContent = text || '';
    };

    const syncSliders = () => {
      for (const [key, s] of Object.entries(sliders)) {
        s.input.value = params[key];
        s.out.textContent = s.fmt(params[key]);
      }
    };
    syncSliders();

    // --- Modo ImageMagick (sin WebGL) -----------------------------------------
    let fbTimer = 0;
    let fbRun = 0;
    const renderFallback = () => {
      clearTimeout(fbTimer);
      fbTimer = setTimeout(async () => {
        if (!uploadedBytes) return;
        const run = ++fbRun;
        resultDiv.classList.add('busy');
        const engine = getMagick();
        if (!engine.isReady) showProgress('Cargando el motor de imagen (solo la primera vez)…');
        try {
          await engine.ready;
          showProgress('Procesando imagen…');
          const png = await engine.process(uploadedBytes.slice(0), {
            sketchSigma: params.sketchSigma,
            sketchAngle: params.sketchAngle,
            layers: Math.round(params.layers),
          });
          if (run !== fbRun) return;
          if (resultUrl) URL.revokeObjectURL(resultUrl);
          resultUrl = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
          fallbackImg.src = resultUrl;
          resultDiv.style.display = 'block';
        } catch (err) {
          console.error(err);
          alert('Error: ' + (err?.message ?? err));
        } finally {
          if (run === fbRun) {
            resultDiv.classList.remove('busy');
            showProgress('');
          }
        }
      }, 250);
    };

    // --- Abrir la foto --------------------------------------------------------
    // El navegador decodifica y gira la foto según su EXIF; si no sabe abrirla
    // (HEIC en Chrome/Firefox, por ejemplo) se le pide a ImageMagick.
    const decode = async file => {
      try {
        return await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        const engine = getMagick();
        showProgress('Abriendo un formato especial (solo la primera vez tarda más)…');
        await engine.ready;
        const png = await engine.decode(await file.arrayBuffer());
        return await createImageBitmap(new Blob([png], { type: 'image/png' }));
      }
    };

    const handleFiles = async files => {
      if (!files.length || loading) return;
      const file = files[0];
      const looksLikeImage = file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name);
      if (!looksLikeImage) {
        alert('Por favor, selecciona una imagen válida.');
        return;
      }

      loading = true;
      showProgress('Abriendo la imagen…');
      try {
        if (originalUrl) URL.revokeObjectURL(originalUrl);
        originalUrl = URL.createObjectURL(file);

        if (gl) {
          const bitmap = await decode(file);
          // Vista previa y comparación con la versión ya girada y decodificada.
          const c = document.createElement('canvas');
          c.width = bitmap.width; c.height = bitmap.height;
          c.getContext('2d').drawImage(bitmap, 0, 0);
          const previewUrl = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)));
          URL.revokeObjectURL(originalUrl);
          originalUrl = previewUrl;

          gl.setImage(bitmap);
          bitmap.close?.();
          resultDiv.style.display = 'block';
          showProgress('');
        } else {
          uploadedBytes = await file.arrayBuffer();
          renderFallback();
        }

        preview.src = originalUrl;
        preview.style.display = 'block';
        original.src = originalUrl;
      } catch (err) {
        console.error(err);
        showProgress('');
        alert('No se pudo abrir la imagen: ' + (err?.message ?? err));
      } finally {
        loading = false;
      }
    };

    // --- Deslizadores -----------------------------------------------------------
    let frame = 0;
    const apply = () => {
      if (gl) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => gl.set(params));
      } else {
        renderFallback();
      }
    };

    for (const [key, s] of Object.entries(sliders)) {
      s.input.addEventListener('input', () => {
        params[key] = Number(s.input.value);
        s.out.textContent = s.fmt(params[key]);
        apply();
      });
    }

    $('reset').addEventListener('click', () => {
      Object.assign(params, GL_DEFAULTS);
      syncSliders();
      apply();
    });

    $('reseed').addEventListener('click', () => {
      if (gl) gl.reseed();
      else renderFallback(); // ImageMagick ya genera ruido nuevo en cada pasada
    });

    // Mantener pulsado el resultado muestra la foto original.
    const showOriginal = on => canvasWrap.classList.toggle('show-original', on && !!original.src);
    canvasWrap.addEventListener('pointerdown', e => {
      canvasWrap.setPointerCapture?.(e.pointerId);
      showOriginal(true);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev =>
      canvasWrap.addEventListener(ev, () => showOriginal(false)));
    canvasWrap.addEventListener('contextmenu', e => e.preventDefault());

    // --- Descarga -------------------------------------------------------------
    downloadLink.addEventListener('click', async e => {
      e.preventDefault();
      const stamp = new Date().toISOString()
        .replace(/T/, '_').replace(/:/g, '-').replace(/\..+/, '');
      let url = resultUrl;
      let temp = false;
      if (gl) {
        url = URL.createObjectURL(await gl.toBlob());
        temp = true;
      }
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      a.download = `sketch_${stamp}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (temp) setTimeout(() => URL.revokeObjectURL(url), 10000);
    });

    // --- Arrastrar y soltar ---------------------------------------------------
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(event => {
      dropArea.addEventListener(event, e => {
        e.preventDefault();
        e.stopPropagation();
      });
    });

    ['dragenter', 'dragover'].forEach(event =>
      dropArea.addEventListener(event, () => dropArea.classList.add('highlight'))
    );

    ['dragleave', 'drop'].forEach(event =>
      dropArea.addEventListener(event, () => dropArea.classList.remove('highlight'))
    );

    dropArea.addEventListener('drop', e => handleFiles(e.dataTransfer.files));
    dropArea.addEventListener('click', () => fileElem.click());
    fileElem.addEventListener('change', e => {
      handleFiles(e.target.files);
      e.target.value = '';
    });
  }
}

// Envoltorio con promesas alrededor del Web Worker.
class TrazzoEngine {
  constructor(workerUrl) {
    this.worker = new Worker(workerUrl, { type: 'module' });
    this.pending = new Map();
    this.nextId = 1;
    this.isReady = false;

    this.ready = new Promise((resolve, reject) => {
      this.worker.addEventListener('message', ({ data }) => {
        if (data.type === 'ready') {
          this.isReady = true;
          resolve();
        } else if (data.type === 'init-error') {
          reject(new Error('No se pudo cargar el motor de imagen: ' + data.error));
        } else {
          const job = this.pending.get(data.id);
          if (!job) return;
          this.pending.delete(data.id);
          if (data.type === 'result') job.resolve(data.png);
          else job.reject(new Error(data.error));
        }
      });
      this.worker.addEventListener('error', e =>
        reject(new Error('No se pudo iniciar el motor de imagen: ' + (e.message || 'error desconocido')))
      );
    });
    // Evita avisos de "promesa rechazada sin manejar" si falla antes de usarse.
    this.ready.catch(() => {});
  }

  process(bytes, options) {
    return this.#send('process', bytes, options);
  }

  decode(bytes, options) {
    return this.#send('decode', bytes, options);
  }

  #send(type, bytes, options) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type, id, bytes, options }, [bytes]);
    });
  }
}

customElements.define('image-sketch-uploader', ImageSketchUploader);
