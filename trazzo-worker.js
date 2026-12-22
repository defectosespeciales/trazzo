/* Trazzo — © 2026 DFX (defectosespeciales.com)
 * Autor: DFX. Todos los derechos reservados.
 */
// Web Worker: carga ImageMagick (WASM) una sola vez y procesa las imágenes
// fuera del hilo principal para que la interfaz no se congele.
import * as Magick from './vendor/magick-wasm/magick-wasm.js';
import { trazzo, decodeToPng } from './trazzo-recipe.js';

const ready = Magick.initializeImageMagick(
  new URL('./vendor/magick-wasm/magick.wasm', import.meta.url),
);

ready.then(
  () => self.postMessage({ type: 'ready' }),
  (err) => self.postMessage({ type: 'init-error', error: String(err?.message ?? err) }),
);

self.onmessage = async ({ data }) => {
  if (data?.type !== 'process' && data?.type !== 'decode') return;
  const { id, bytes, options } = data;
  try {
    await ready;
    const run = data.type === 'decode' ? decodeToPng : trazzo;
    const png = run(Magick, new Uint8Array(bytes), options);
    self.postMessage({ type: 'result', id, png }, [png.buffer]);
  } catch (err) {
    self.postMessage({ type: 'error', id, error: String(err?.message ?? err) });
  }
};
