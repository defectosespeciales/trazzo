/* Trazzo — © 2026 DFX (defectosespeciales.com)
 * Autor: DFX. Todos los derechos reservados.
 */
import { TrazzoGL, GL_DEFAULTS, webglSupported } from './trazzo-gl.js';
import { TrazzoInk, INK_DEFAULTS } from './trazzo-ink.js';
import { TrazzoPrint, PRINT_PRESETS, PRINT_SLIDERS, presetParams } from './trazzo-print.js';
import { t, getLang, setLang, onLangChange, translateDom, LANGS } from './i18n.js';

// Deslizadores de cada estilo: [clave, min, max, paso, formato, visible?].
// La etiqueta de cada uno es la clave de texto 's.<clave>' de i18n.js.
const pct = v => `${Math.round(v * 100)}%`;
const STYLES = {
  sketch: {
    defaults: GL_DEFAULTS,
    sliders: [
      ['layers', 1, 10, 0.1, v => v.toFixed(1)],
      ['sketchAngle', 0, 180, 1, v => `${Math.round(v)}°`],
      ['sketchSigma', 1, 20, 0.5, v => v.toFixed(1)],
    ],
  },
  ink: {
    defaults: INK_DEFAULTS,
    sliders: [
      ['shade', 0.3, 2, 0.05, v => `×${v.toFixed(2)}`],
      ['spacing', 4, 20, 0.5, v => `${v.toFixed(1)} px`],
      ['width', 0.5, 3.5, 0.1, v => `${v.toFixed(1)} px`],
      ['length', 5, 48, 1, v => `${Math.round(v)} px`, p => p.technique === 'hatch'],
      ['follow', 0, 1, 0.01, pct],
      ['angle', 0, 180, 1, v => `${Math.round(v)}°`],
      ['contour', 0, 2.5, 0.1, v => (v === 0 ? t('noContour') : v.toFixed(1))],
      ['detail', 0, 1, 0.01, pct, p => p.contour > 0],
    ],
  },
};

// Deslizadores de los efectos de impresión (qué efecto usa cada uno: PRINT_SLIDERS).
const PRINT_RANGES = {
  gens: [1, 8, 1, v => `×${Math.round(v)}`],
  size: [0.5, 2, 0.05, v => `×${v.toFixed(2)}`],
  contrast: [0, 1, 0.01, pct],
  grain: [0, 1, 0.01, pct],
  wear: [0, 1, 0.01, pct],
  shift: [0, 1, 0.01, pct],
};

class ImageSketchUploader extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });

    this.shadowRoot.innerHTML = `
      <style>
        /* Estilo DFX (compañera de Fanzinesque): Courier, monocromo, sin esquinas redondeadas */
        :host {
          --ink: #000;
          --paper: #fff;
          --grey: #f4f4f4;
          --grey-2: #e6e6e6;
          --muted: #555;
          /* alias por compatibilidad con reglas antiguas */
          --accent: var(--ink);
          --accent-soft: var(--grey);
          display: block;
          font-family: 'Courier New', Courier, monospace;
          color: #222;
          max-width: 1200px;
          margin: 1.5em auto;
          padding: 1.5em 2em 2em;
          background: var(--paper);
          box-sizing: border-box;
          position: relative;
        }

        *, *::before, *::after { box-sizing: border-box; border-radius: 0 !important; }

        button, input, select { font-family: inherit; }

        :focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }

        .lang {
          position: absolute;
          top: 1em;
          right: 1em;
        }

        .lang button { padding: 4px 10px; font-size: 14px; font-weight: bold; }

        .title {
          display: block;
          max-width: 320px;
          width: 60%;
          margin: 0 auto 1.2em;
        }

        .drop-area {
          max-width: 640px;
          margin: 0 auto;
          border: 2px dashed #666;
          background: var(--grey);
          padding: 48px 24px;
          text-align: center;
          cursor: pointer;
          transition: border-color .2s, background .2s;
          color: #444;
        }

        .drop-area:hover { border-color: var(--ink); }

        .drop-area.highlight,
        .workspace.highlight .stage {
          border-color: var(--ink);
          border-style: dashed;
          background-color: #e9e9e9;
        }

        :host(.has-image) .drop-area { display: none; }

        :host(.has-image) .title {
          max-width: 200px;
          margin-bottom: 0.8em;
        }

        input[type="file"] { display: none; }

        /* --- Zona de trabajo: imagen a la izquierda, controles a la derecha --- */
        .workspace {
          display: none;
          grid-template-columns: minmax(0, 1fr) 320px;
          gap: 1.5em;
          align-items: start;
        }

        :host(.has-image) .workspace { display: grid; }

        .stage {
          border: 2px solid var(--ink);
          background: var(--grey);
          padding: 1em;
          text-align: center;
          transition: background .2s;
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
          max-height: calc(100vh - 190px);
          border: 1px solid #ccc;
          background: var(--paper);
        }

        .canvas-wrap .original {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: none;
        }

        .canvas-wrap.show-original .original { display: block; }

        .stage.busy .canvas-wrap { opacity: 0.6; }

        .hint {
          color: #666;
          font-size: 12px;
          margin: 0.8em 0 0;
          line-height: 1.4;
        }

        .panel {
          position: sticky;
          top: 1em;
          max-height: calc(100vh - 2em);
          overflow-y: auto;
          scrollbar-gutter: stable;
          padding-right: 16px;
          scrollbar-width: thin;
          scrollbar-color: var(--ink) transparent;
          display: flex;
          flex-direction: column;
          gap: 1.1em;
        }

        .panel::-webkit-scrollbar { width: 6px; }
        .panel::-webkit-scrollbar-track { background: transparent; }
        .panel::-webkit-scrollbar-thumb { background: var(--ink); }

        /* Selectores segmentados (idioma, estilo, técnica) */
        .seg {
          display: flex;
          border: 2px solid var(--ink);
          background: var(--paper);
        }

        .seg button {
          flex: 1;
          border: 0;
          background: var(--paper);
          color: var(--muted);
          padding: 8px 10px;
          font: inherit;
          font-size: 15px;
          cursor: pointer;
        }

        .seg button + button { border-left: 2px solid var(--ink); }

        .seg button:not(.on):hover { background: #eee; color: var(--ink); }

        .seg button.on {
          background: var(--ink);
          color: var(--paper);
          font-weight: bold;
          cursor: default;
        }

        .seg[hidden] { display: none; }

        .seg.small button { font-size: 13px; padding: 6px 8px; }

        .controls label {
          display: block;
          margin-bottom: 0.9em;
          color: #333;
          font-size: 14px;
        }

        .controls label[hidden] { display: none; }

        .controls label span {
          display: flex;
          justify-content: space-between;
        }

        .controls output {
          color: var(--ink);
          font-weight: bold;
          font-variant-numeric: tabular-nums;
        }

        /* Deslizadores: pista fina negra y tirador cuadrado */
        .controls input[type="range"] {
          -webkit-appearance: none;
          appearance: none;
          width: 100%;
          height: 18px;
          margin: 4px 0 0;
          background: transparent;
          cursor: pointer;
          accent-color: var(--ink);
        }

        .controls input[type="range"]::-webkit-slider-runnable-track {
          height: 2px;
          background: var(--ink);
        }

        .controls input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 14px;
          height: 14px;
          margin-top: -6px;
          background: var(--ink);
          border: 2px solid var(--ink);
        }

        .controls input[type="range"]::-moz-range-track {
          height: 2px;
          background: var(--ink);
        }

        .controls input[type="range"]::-moz-range-thumb {
          width: 10px;
          height: 10px;
          background: var(--ink);
          border: 2px solid var(--ink);
        }

        .controls input[type="range"]:hover::-webkit-slider-thumb,
        .controls input[type="range"]:focus-visible::-webkit-slider-thumb { background: var(--paper); }

        .controls input[type="range"]:hover::-moz-range-thumb,
        .controls input[type="range"]:focus-visible::-moz-range-thumb { background: var(--paper); }

        .controls input[type="range"]:focus-visible { outline-offset: 4px; }

        .buttons {
          display: flex;
          gap: 0.6em;
        }

        button.secondary {
          flex: 1;
          padding: 8px 12px;
          font: inherit;
          font-size: 14px;
          border: 2px solid var(--ink);
          background-color: var(--grey);
          color: #333;
          cursor: pointer;
          transition: background .2s;
        }

        button.secondary:hover { background-color: var(--grey-2); }

        .print h3 {
          margin: 0 0 0.5em;
          font-size: 0.78em;
          font-weight: 600;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: var(--muted);
        }

        .print[hidden] { display: none; }

        .controls label.check {
          display: flex;
          align-items: center;
          gap: 0.5em;
          cursor: pointer;
        }

        .controls label.check input {
          width: 16px;
          height: 16px;
          margin: 0;
          accent-color: var(--ink);
        }

        .chips {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 4px;
          margin-bottom: 0.8em;
        }

        .chips button {
          border: 2px solid var(--ink);
          background: var(--paper);
          color: var(--muted);
          padding: 6px 6px;
          font: inherit;
          font-size: 12px;
          line-height: 1.2;
          cursor: pointer;
          text-align: left;
        }

        .chips button:not(.on):hover { background: #eee; color: var(--ink); }

        .chips button.on {
          background: var(--ink);
          color: var(--paper);
          font-weight: bold;
        }

        .download-link {
          display: block;
          text-align: center;
          padding: 12px 20px;
          font-size: 18px;
          font-weight: bold;
          background-color: var(--ink);
          color: var(--paper);
          border: 2px solid var(--ink);
          text-decoration: none;
          transition: background .2s;
        }

        .download-link:hover { background-color: #333; }

        /* Barra de progreso (indeterminada) */
        #progressContainer {
          display: none;
          max-width: 640px;
          margin: 1.5em auto 0;
        }

        .progress-bar {
          width: 100%;
          height: 10px;
          background: var(--paper);
          border: 2px solid var(--ink);
          overflow: hidden;
          position: relative;
        }

        .progress-bar-inner {
          width: 30%;
          height: 100%;
          background: var(--ink);
          animation: loading 1s linear infinite;
          position: absolute;
          left: -30%;
        }

        .status {
          text-align: center;
          color: var(--muted);
          font-size: 13px;
          margin: 0.8em 0 0;
        }

        .privacy {
          text-align: center;
          color: #777;
          font-size: 12px;
          margin: 1.5em 0 0;
        }

        @keyframes loading {
          0%   { left: -30%; }
          50%  { left: 50%; }
          100% { left: 100%; }
        }

        @media (max-width: 820px) {
          :host { padding: 1em; margin: 0.5em; }
          .workspace { grid-template-columns: 1fr; }
          .panel { position: static; max-height: none; overflow: visible; padding-right: 0; }
          .lang { position: static; width: max-content; margin: 0 0 0.6em auto; }
          .stage { padding: 0.5em; }
          .canvas-wrap canvas, .canvas-wrap img { max-height: 70vh; }
        }
      </style>
      <div class="seg lang" id="langSeg" role="group" data-i18n-aria-label="lang.label"></div>
      <img src="trazzo.png" alt="Trazzo" class="title">

      <div class="drop-area" id="drop-area">
        <p data-i18n="drop"></p>
      </div>
      <input type="file" id="fileElem" accept="image/*,.heic,.heif">

      <div id="progressContainer">
        <div class="progress-bar">
          <div class="progress-bar-inner"></div>
        </div>
        <p class="status" id="status"></p>
      </div>

      <div class="workspace" id="workspace">
        <div class="stage" id="stage">
          <div class="canvas-wrap" id="canvasWrap" data-i18n-title="compare.title">
            <canvas id="canvas"></canvas>
            <canvas id="inkCanvas" hidden></canvas>
            <canvas id="printCanvas" hidden></canvas>
            <img id="fallbackImg" data-i18n-alt="result.alt">
            <img id="original" class="original" data-i18n-alt="original.alt">
          </div>
          <p class="hint" data-i18n="hint"></p>
        </div>

        <div class="panel">
          <div class="seg" id="styleSeg" role="tablist" data-i18n-aria-label="style.label"></div>
          <div class="seg small" id="techSeg" data-i18n-aria-label="tech.label" hidden>
            <button type="button" data-tech="hatch" data-i18n="tech.hatch"></button>
            <button type="button" data-tech="stipple" data-i18n="tech.stipple"></button>
          </div>
          <div class="controls" id="controls"></div>
          <div class="print" id="printBox">
            <h3 data-i18n="print.label"></h3>
            <div class="chips" id="printSeg" role="group" data-i18n-aria-label="print.label"></div>
            <div class="controls" id="printControls"></div>
          </div>
          <div class="buttons">
            <button type="button" id="reseed" class="secondary" data-i18n="reseed"></button>
            <button type="button" id="reset" class="secondary" data-i18n="reset"></button>
          </div>
          <a id="downloadLink" class="download-link" href="#" data-i18n="download"></a>
          <button type="button" id="change" class="secondary" data-i18n="change"></button>
        </div>
      </div>
      <p class="privacy" data-i18n="privacy"></p>
    `;
  }

  disconnectedCallback() {
    for (const ev of ['dragover', 'drop']) window.removeEventListener(ev, this._onWindowDrag);
  }

  connectedCallback() {
    const $ = id => this.shadowRoot.getElementById(id);
    const dropArea = $('drop-area');
    const fileElem = $('fileElem');
    const workspace = $('workspace');
    const stage = $('stage');
    const canvas = $('canvas');
    const inkCanvas = $('inkCanvas');
    const fallbackImg = $('fallbackImg');
    const original = $('original');
    const canvasWrap = $('canvasWrap');
    const downloadLink = $('downloadLink');
    const progressContainer = $('progressContainer');
    const status = $('status');
    const styleSeg = $('styleSeg');
    const techSeg = $('techSeg');
    const controls = $('controls');
    const langSeg = $('langSeg');
    const printCanvas = $('printCanvas');
    const printBox = $('printBox');
    const printSeg = $('printSeg');
    const printControls = $('printControls');

    // Motor principal: WebGL2, en tiempo real. Si el navegador no lo admite se
    // usa ImageMagick (WASM) en un Worker, que tarda unos segundos por cambio
    // (y solo ofrece el estilo Boceto).
    let gl = null;
    if (webglSupported()) {
      try {
        gl = new TrazzoGL(canvas);
      } catch (err) {
        console.warn('WebGL no disponible, se usa ImageMagick:', err);
      }
    }
    fallbackImg.hidden = !!gl;

    // El motor de plumilla se crea la primera vez que se elige ese estilo.
    let ink = null;
    let inkHasImage = false;

    // ImageMagick solo se descarga (~5 MB) si hace falta: sin WebGL, o para
    // abrir formatos que el navegador no entiende (HEIC...).
    let magick = null;
    const getMagick = () =>
      (magick ??= new TrazzoEngine(new URL('./trazzo-worker.js', import.meta.url)));

    const params = { sketch: { ...GL_DEFAULTS }, ink: { ...INK_DEFAULTS } };
    let style = 'sketch';
    let source = null;          // foto decodificada (canvas), para pasarla al otro motor
    let uploadedBytes = null;   // para el modo ImageMagick
    let originalUrl = null;
    let resultUrl = null;
    let loading = false;

    // Efectos de impresión: se aplican sobre el lienzo del estilo elegido.
    let printer = null;
    let preset = 'none';
    let print = presetParams('none');

    const showProgress = text => {
      progressContainer.style.display = text ? 'block' : 'none';
      status.textContent = text || '';
    };

    // --- Selector de estilo y deslizadores --------------------------------------
    for (const key of Object.keys(STYLES)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i18n = 'style.' + key;
      b.dataset.style = key;
      b.setAttribute('role', 'tab');
      styleSeg.appendChild(b);
    }
    if (!gl) styleSeg.hidden = true; // sin WebGL solo hay Boceto

    let sliderEls = [];
    const buildControls = () => {
      controls.textContent = '';
      sliderEls = STYLES[style].sliders.map(([key, min, max, step, fmt, visible]) => {
        const el = document.createElement('label');
        el.innerHTML = `<span><span data-i18n="s.${key}"></span> <output></output></span><input type="range">`;
        const input = el.querySelector('input');
        const out = el.querySelector('output');
        Object.assign(input, { min, max, step });
        input.addEventListener('input', () => {
          params[style][key] = Number(input.value);
          out.textContent = fmt(params[style][key]);
          refreshVisibility();
          apply();
        });
        controls.appendChild(el);
        return { key, el, input, out, fmt, visible };
      });
      translateDom(controls);
      syncControls();
    };

    const refreshVisibility = () => {
      for (const s of sliderEls) s.el.hidden = s.visible ? !s.visible(params[style]) : false;
    };

    const syncControls = () => {
      for (const s of sliderEls) {
        s.input.value = params[style][s.key];
        s.out.textContent = s.fmt(params[style][s.key]);
      }
      for (const b of styleSeg.children) b.classList.toggle('on', b.dataset.style === style);
      techSeg.hidden = style !== 'ink';
      for (const b of techSeg.children) b.classList.toggle('on', b.dataset.tech === params.ink.technique);
      refreshVisibility();
    };

    const engine = () => (style === 'ink' ? ink : gl);

    const setStyle = next => {
      if (next === style) return;
      if (next === 'ink' && !ink) {
        try {
          ink = new TrazzoInk(inkCanvas);
        } catch (err) {
          console.error(err);
          alert(t('err.ink') + (err?.message ?? err));
          return;
        }
      }
      style = next;
      updateCanvases();
      buildControls();
      if (style === 'ink' && source && !inkHasImage) {
        ink.set(params.ink);
        ink.setImage(source);
        inkHasImage = true;
        refreshPrint();
      } else {
        apply();
      }
    };

    styleSeg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) setStyle(b.dataset.style);
    });

    techSeg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      params.ink.technique = b.dataset.tech;
      syncControls();
      apply();
    });

    buildControls();

    // --- Efectos de impresión ----------------------------------------------------
    const printing = () => !!printer && print.effect !== 'none';

    const updateCanvases = () => {
      canvas.hidden = !gl || style !== 'sketch' || printing();
      inkCanvas.hidden = style !== 'ink' || printing();
      printCanvas.hidden = !printing();
    };

    const refreshPrint = () => {
      if (!printing() || !source || (style === 'ink' && !inkHasImage)) return;
      printer.render(style === 'ink' ? inkCanvas : canvas, print);
    };

    let printFrame = 0;
    const applyPrint = () => {
      cancelAnimationFrame(printFrame);
      printFrame = requestAnimationFrame(refreshPrint);
    };

    for (const key of Object.keys(PRINT_PRESETS)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i18n = 'p.' + key;
      b.dataset.preset = key;
      printSeg.appendChild(b);
    }

    let printSliders = [];
    const buildPrintControls = () => {
      printControls.textContent = '';
      printSliders = PRINT_SLIDERS[print.effect].map(key => {
        const el = document.createElement('label');
        if (key === 'paper') {
          // Opción de sí/no: casilla en lugar de deslizador.
          el.className = 'check';
          el.innerHTML = `<input type="checkbox"><span data-i18n="ps.${key}"></span>`;
          const input = el.querySelector('input');
          input.addEventListener('change', () => {
            print[key] = input.checked ? 1 : 0;
            applyPrint();
          });
          printControls.appendChild(el);
          return { key, input, check: true };
        }
        const [min, max, step, fmt] = PRINT_RANGES[key];
        el.innerHTML = `<span><span data-i18n="ps.${key}"></span> <output></output></span><input type="range">`;
        const input = el.querySelector('input');
        const out = el.querySelector('output');
        Object.assign(input, { min, max, step });
        input.addEventListener('input', () => {
          print[key] = Number(input.value);
          out.textContent = fmt(print[key]);
          applyPrint();
        });
        printControls.appendChild(el);
        return { key, input, out, fmt };
      });
      translateDom(printControls);
      syncPrint();
    };

    const syncPrint = () => {
      for (const s of printSliders) {
        if (s.check) {
          s.input.checked = !!print[s.key];
          continue;
        }
        s.input.value = print[s.key];
        s.out.textContent = s.fmt(print[s.key]);
      }
      for (const b of printSeg.children) b.classList.toggle('on', b.dataset.preset === preset);
    };

    // Un preset solo coloca el efecto y sus deslizadores; luego todo se puede tocar.
    const setPreset = name => {
      if (name !== 'none' && !printer) {
        try {
          printer = new TrazzoPrint(printCanvas);
        } catch (err) {
          console.error(err);
          alert(t('err.print') + (err?.message ?? err));
          return;
        }
      }
      preset = name;
      print = presetParams(name);
      updateCanvases();
      buildPrintControls();
      refreshPrint();
    };

    printSeg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) setPreset(b.dataset.preset);
    });

    if (!gl) printBox.hidden = true; // los efectos necesitan WebGL2
    buildPrintControls();
    updateCanvases();

    // --- Idioma -----------------------------------------------------------------
    for (const [code, label] of Object.entries(LANGS)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.lang = code;
      b.dataset.lang = code;
      langSeg.appendChild(b);
    }
    const applyLang = () => {
      translateDom(this.shadowRoot);
      for (const b of langSeg.children) {
        const on = b.dataset.lang === getLang();
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      }
      syncControls(); // los valores con texto ("sin contorno") cambian de idioma
    };
    langSeg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) setLang(b.dataset.lang);
    });
    onLangChange(applyLang);
    applyLang();

    // --- Modo ImageMagick (sin WebGL) -----------------------------------------
    let fbTimer = 0;
    let fbRun = 0;
    const renderFallback = () => {
      clearTimeout(fbTimer);
      fbTimer = setTimeout(async () => {
        if (!uploadedBytes) return;
        const run = ++fbRun;
        stage.classList.add('busy');
        const engine = getMagick();
        if (!engine.isReady) showProgress(t('progress.engine'));
        try {
          await engine.ready;
          showProgress(t('progress.processing'));
          const p = params.sketch;
          const png = await engine.process(uploadedBytes.slice(0), {
            sketchSigma: p.sketchSigma,
            sketchAngle: p.sketchAngle,
            layers: Math.round(p.layers),
          });
          if (run !== fbRun) return;
          if (resultUrl) URL.revokeObjectURL(resultUrl);
          resultUrl = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
          fallbackImg.src = resultUrl;
          this.classList.add('has-image');
        } catch (err) {
          console.error(err);
          alert(t('err.prefix') + (err?.message ?? err));
        } finally {
          if (run === fbRun) {
            stage.classList.remove('busy');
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
        showProgress(t('progress.special'));
        await engine.ready;
        const png = await engine.decode(await file.arrayBuffer());
        return await createImageBitmap(new Blob([png], { type: 'image/png' }));
      }
    };

    const handleFiles = async files => {
      if (!files.length || loading) return;
      const file = files[0];
      const looksLikeImage = file.type.startsWith('image/') ||
        /\.(jpe?g|png|gif|webp|avif|bmp|tiff?|heic|heif)$/i.test(file.name);
      if (!looksLikeImage) {
        alert(t('err.notImage'));
        return;
      }

      loading = true;
      showProgress(t('progress.opening'));
      try {
        if (originalUrl) URL.revokeObjectURL(originalUrl);
        originalUrl = URL.createObjectURL(file);

        if (gl) {
          const bitmap = await decode(file);
          // Copia ya girada y decodificada: sirve para comparar y para pasarla
          // al otro estilo sin volver a abrir el archivo.
          const c = document.createElement('canvas');
          c.width = bitmap.width; c.height = bitmap.height;
          c.getContext('2d').drawImage(bitmap, 0, 0);
          bitmap.close?.();
          source = c;
          const previewUrl = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)));
          URL.revokeObjectURL(originalUrl);
          originalUrl = previewUrl;

          // La plumilla (más pesada) solo se calcula si es el estilo visible;
          // si no, al cambiar a ella.
          inkHasImage = false;
          if (style === 'ink') {
            ink.setImage(source);
            inkHasImage = true;
          }
          gl.setImage(source);
          refreshPrint();
          this.classList.add('has-image');
          showProgress('');
        } else {
          uploadedBytes = await file.arrayBuffer();
          renderFallback();
        }

        original.src = originalUrl;
      } catch (err) {
        console.error(err);
        showProgress('');
        alert(t('err.open') + (err?.message ?? err));
      } finally {
        loading = false;
      }
    };

    // --- Redibujar --------------------------------------------------------------
    let frame = 0;
    const apply = () => {
      const e = engine();
      if (e) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          e.set(params[style]);
          refreshPrint();
        });
      } else {
        renderFallback();
      }
    };

    $('reset').addEventListener('click', () => {
      params[style] = { ...STYLES[style].defaults };
      print = presetParams(preset);
      syncControls();
      syncPrint();
      apply();
    });

    $('reseed').addEventListener('click', () => {
      const e = engine();
      if (e) {
        e.reseed();
        printer?.reseed();
        refreshPrint();
      } else {
        renderFallback();
      } // ImageMagick ya genera ruido nuevo en cada pasada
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
      const eng = printing() ? printer : engine();
      if (eng) {
        url = URL.createObjectURL(await eng.toBlob());
        temp = true;
      }
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      const fx = printing() ? `_${preset}` : '';
      a.download = `${t('file.' + style)}${fx}_${stamp}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (temp) setTimeout(() => URL.revokeObjectURL(url), 10000);
    });

    // --- Arrastrar y soltar (en la zona inicial o sobre la imagen) --------------
    for (const zone of [dropArea, workspace]) {
      ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(event =>
        zone.addEventListener(event, e => {
          e.preventDefault();
          e.stopPropagation();
        }));
      ['dragenter', 'dragover'].forEach(event =>
        zone.addEventListener(event, () => zone.classList.add('highlight')));
      ['dragleave', 'drop'].forEach(event =>
        zone.addEventListener(event, () => zone.classList.remove('highlight')));
      zone.addEventListener('drop', e => handleFiles(e.dataTransfer.files));
    }

    // Si la imagen cae fuera de esas zonas, el navegador la abriría en la
    // pestaña y se perdería la aplicación: se carga igualmente.
    this._onWindowDrag = e => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      if (e.type === 'drop') handleFiles(e.dataTransfer.files);
    };
    for (const ev of ['dragover', 'drop']) window.addEventListener(ev, this._onWindowDrag);

    dropArea.addEventListener('click', () => fileElem.click());
    $('change').addEventListener('click', () => fileElem.click());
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
          reject(new Error(t('err.engineLoad') + data.error));
        } else {
          const job = this.pending.get(data.id);
          if (!job) return;
          this.pending.delete(data.id);
          if (data.type === 'result') job.resolve(data.png);
          else job.reject(new Error(data.error));
        }
      });
      this.worker.addEventListener('error', e =>
        reject(new Error(t('err.engineStart') + (e.message || t('err.unknown'))))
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
