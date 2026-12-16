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

        @keyframes loading {
          0%   { left: -30%; }
          50%  { left: 50%; }
          100% { left: 100%; }
        }
      </style>
      <img src="trazzo.png" alt="Trazzo" class="title">
      <form id="inkForm">
        <div class="drop-area" id="drop-area">
          <p>📁 Arrastra una imagen o haz clic aquí</p>
          <input type="file" id="fileElem" accept="image/*">
        </div>
        <div class="preview-container">
          <img id="preview" src="" alt="Previsualización">
        </div>
        <button type="submit" id="processButton" style="display: none;">🎨 Procesar Imagen</button>
        <div id="progressContainer">
          <div class="progress-bar">
            <div class="progress-bar-inner"></div>
          </div>
          <p class="status" id="status"></p>
        </div>
      </form>

      <div class="result" id="result">
        <h3>Resultado:</h3>
        <img id="processedPreview" src="" alt="Resultado">
        <br>
        <a id="downloadLink" class="download-link" href="#" download="sketch.png">⬇ Descargar</a>
      </div>
      <p class="privacy">Tu imagen se procesa en este dispositivo y no se envía a ningún servidor.</p>
    `;
  }

  connectedCallback() {
    const $ = id => this.shadowRoot.getElementById(id);
    const dropArea = $('drop-area');
    const fileElem = $('fileElem');
    const preview = $('preview');
    const processButton = $('processButton');
    const inkForm = $('inkForm');
    const resultDiv = $('result');
    const processedPreview = $('processedPreview');
    const downloadLink = $('downloadLink');
    const progressContainer = $('progressContainer');
    const status = $('status');

    let uploadedFile = null;
    let resultUrl = null;
    let busy = false;

    // El motor (ImageMagick en WebAssembly) empieza a descargarse en cuanto se
    // abre la página, para que esté listo cuando el usuario elija una foto.
    const engine = new TrazzoEngine(new URL('./trazzo-worker.js', import.meta.url));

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
    fileElem.addEventListener('change', e => handleFiles(e.target.files));

    const handleFiles = files => {
      if (!files.length) return;
      const file = files[0];
      if (!file.type.startsWith('image/')) {
        alert('Por favor, selecciona una imagen válida.');
        return;
      }

      uploadedFile = file;

      const reader = new FileReader();
      reader.onloadend = () => {
        preview.src = reader.result;
        preview.style.display = 'block';
        processButton.style.display = 'block';
      };
      reader.readAsDataURL(file);
    };

    inkForm.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      if (!uploadedFile) {
        alert('Por favor, selecciona una imagen primero.');
        return;
      }

      busy = true;
      processButton.disabled = true;
      progressContainer.style.display = 'block';
      status.textContent = engine.isReady
        ? 'Procesando imagen…'
        : 'Cargando el motor de imagen (solo la primera vez)…';

      try {
        await engine.ready;
        status.textContent = 'Procesando imagen…';
        const png = await engine.process(await uploadedFile.arrayBuffer());

        if (resultUrl) URL.revokeObjectURL(resultUrl);
        resultUrl = URL.createObjectURL(new Blob([png], { type: 'image/png' }));

        const formatted = new Date().toISOString()
          .replace(/T/, '_').replace(/:/g, '-').replace(/\..+/, '');

        processedPreview.src = resultUrl;
        downloadLink.href = resultUrl;
        downloadLink.setAttribute('download', `sketch_${formatted}.png`);
        resultDiv.style.display = 'block';
      } catch (err) {
        console.error(err);
        alert('Error: ' + (err?.message ?? err));
      } finally {
        busy = false;
        processButton.disabled = false;
        progressContainer.style.display = 'none';
        status.textContent = '';
      }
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
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'process', id, bytes, options }, [bytes]);
    });
  }
}

customElements.define('image-sketch-uploader', ImageSketchUploader);
