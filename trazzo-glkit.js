/* SPDX-License-Identifier: GPL-3.0-or-later
 * Trazzo — © 2026 DFX (defectosespeciales.com)
 */
// Utilidades WebGL2 compartidas por los motores de Trazzo: compilar shaders,
// crear texturas/framebuffers, dibujar un pase a pantalla completa y calcular
// percentiles (para normalizar como -normalize de ImageMagick).

export const VS = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
ivec2 px() { return ivec2(gl_FragCoord.xy); }
float tex(sampler2D s, ivec2 c) {
  ivec2 m = textureSize(s, 0) - 1;
  return texelFetch(s, clamp(c, ivec2(0), m), 0).r;
}
vec4 tex4(sampler2D s, ivec2 c) {
  ivec2 m = textureSize(s, 0) - 1;
  return texelFetch(s, clamp(c, ivec2(0), m), 0);
}
// Lectura con filtrado bilineal; p en píxeles (centro del píxel = x.5).
vec4 tap(sampler2D s, vec2 p) {
  return texture(s, p / vec2(textureSize(s, 0)));
}
`;

// Muestra la textura en una rejilla de 256x256 para calcular percentiles en JS.
const FS_SAMPLE = HEAD + `
uniform sampler2D src;
void main() {
  vec2 f = (gl_FragCoord.xy) / 256.0;
  ivec2 c = ivec2(f * vec2(textureSize(src, 0)));
  o = vec4(tex(src, c), 0.0, 0.0, 1.0);
}`;

/** ¿Puede este navegador usar los motores WebGL? */
export function webglSupported() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    return !!(gl && gl.getExtension('EXT_color_buffer_float'));
  } catch {
    return false;
  }
}

export class GLKit {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      preserveDrawingBuffer: true, // para poder descargar el lienzo con toBlob
      antialias: false,
      alpha: false,
    });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
      throw new Error('Este navegador no admite WebGL2 con texturas en coma flotante.');
    }
    this.gl = gl;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    this.programs = {};
    this.addPrograms({ sample: FS_SAMPLE });
    this.sampleTarget = this.target(256, 256, gl.RGBA32F);
    this.sampleBuf = new Float32Array(256 * 256 * 4);
  }

  /** @param {Record<string, string>} shaders  nombre -> fragment shader */
  addPrograms(shaders) {
    for (const [name, fs] of Object.entries(shaders)) this.programs[name] = this.#program(fs);
  }

  /**
   * Dibuja un pase a pantalla completa.
   * @param {string} name  programa
   * @param {object|null} target  destino (null = el lienzo)
   * @param {Record<string, WebGLTexture|Array>} uniforms  texturas o ['1f', valor...]
   */
  pass(name, target, uniforms) {
    const gl = this.gl;
    const p = this.programs[name];
    gl.useProgram(p.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height);
    let unit = 0;
    for (const [key, val] of Object.entries(uniforms)) {
      const loc = p.loc(key);
      if (val instanceof WebGLTexture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, val);
        gl.uniform1i(loc, unit++);
      } else {
        const [type, ...args] = val;
        gl['uniform' + type](loc, ...args);
      }
    }
    gl.bindVertexArray(p.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Percentiles lo y hi (0..1) de una textura de un canal, sobre una muestra de 256x256. */
  levels(target, lo = 0.02, hi = 0.99) {
    const gl = this.gl;
    this.pass('sample', this.sampleTarget, { src: target.tex });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sampleTarget.fb);
    gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.FLOAT, this.sampleBuf);
    const n = 256 * 256;
    const v = new Float32Array(n);
    for (let i = 0; i < n; i++) v[i] = this.sampleBuf[i * 4];
    v.sort();
    return [v[Math.floor(n * lo)], v[Math.min(n - 1, Math.floor(n * hi))]];
  }

  /** Textura (con datos opcionales de un <canvas>/ImageBitmap). */
  texture(w, h, internal, source, linear = false) {
    const gl = this.gl;
    const tex = gl.createTexture();
    const filter = linear ? gl.LINEAR : gl.NEAREST;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
    if (source) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
    return { tex, w, h };
  }

  /** Textura en la que se puede dibujar. */
  target(w, h, internal, linear = false) {
    const gl = this.gl;
    const t = this.texture(w, h, internal, null, linear);
    t.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return t;
  }

  /** Libera un objeto { nombre: textura } creado con texture()/target(). */
  free(targets) {
    if (!targets) return;
    const gl = this.gl;
    for (const t of Object.values(targets)) {
      if (t && t.tex) {
        gl.deleteTexture(t.tex);
        if (t.fb) gl.deleteFramebuffer(t.fb);
      }
    }
  }

  /** PNG del contenido actual del lienzo. */
  toBlob() {
    return new Promise((resolve, reject) =>
      this.canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo exportar la imagen.'))), 'image/png'));
  }

  /** Reduce una imagen para que quepa en size x size, con la calidad alta del navegador. */
  static fit(source, size) {
    const sw = source.width, sh = source.height;
    const scale = Math.min(size / sw, size / sh);
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    const ctx = tmp.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);
    return tmp;
  }

  destroy() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #program(fs) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const loc = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const cache = new Map();
    return {
      program, vao,
      loc: name => {
        if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
        return cache.get(name);
      },
    };
  }
}
