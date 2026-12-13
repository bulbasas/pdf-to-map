/* georef-warp — warps the document through a WebGL mesh into a canvas aligned with the map axes.
 * Independent of the map library: the result (canvas + bounds) goes into a Leaflet ImageOverlay,
 * a MapLibre image source or an OpenLayers ImageStatic.
 */
export function createWarper({ grid = 64, maxOut = 4096 } = {}) {
  const canvas = document.createElement('canvas');
  const opts = { premultipliedAlpha: true, preserveDrawingBuffer: true };
  const gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
  if (!gl) throw new Error('WebGL unavailable');
  const gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const n = grid + 1;
  let w = 0, h = 0;

  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec2 t; varying vec2 v; void main(){ v=t; gl_Position=vec4(p,0.,1.); }'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 v; uniform sampler2D s; void main(){ gl_FragColor=texture2D(s,v); }'));
  gl.linkProgram(pr); gl.useProgram(pr);
  const vbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbuf);
  const ap = gl.getAttribLocation(pr, 'p'), at = gl.getAttribLocation(pr, 't');
  gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 16, 8);
  const idx = new Uint16Array(grid * grid * 6); let k = 0;
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.set([a, b, c, b, d, c], k); k += 6; }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.clearColor(0, 0, 0, 0);

  /** Sets the source document (canvas). One that is too large is downscaled to the texture limit. */
  function setSource(src) {
    w = src.width; h = src.height;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE); let c = src;
    if (Math.max(w, h) > max) { const s = max / Math.max(w, h); c = document.createElement('canvas'); c.width = Math.floor(w * s); c.height = Math.floor(h * s); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (gl2) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }

  /**
   * Draws the document with the transformation f([x,-y]) -> [X,Y].
   * @returns {null|{minX,minY,maxX,maxY,ow,oh,unit}} bounds in map units, canvas size,
   *          unit is map units per source pixel. null if the transformation is degenerate.
   */
  function warp(f) {
    if (!w) return null;
    const P = new Float64Array(n * n * 2);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = f([w * i / grid, -h * j / grid]);
      if (!q || !isFinite(q[0]) || !isFinite(q[1])) return null;
      const a = (j * n + i) * 2; P[a] = q[0]; P[a + 1] = q[1];
      if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0]; if (q[1] < minY) minY = q[1]; if (q[1] > maxY) maxY = q[1];
    }
    const dx = maxX - minX, dy = maxY - minY; if (!(dx > 0 && dy > 0)) return null;
    const e = (a, b) => Math.hypot(P[a * 2] - P[b * 2], P[a * 2 + 1] - P[b * 2 + 1]);
    const unit = Math.max(1e-9, (e(0, grid) / w + e(0, grid * n) / h) / 2);
    let ow = dx / unit, oh = dy / unit; const s = Math.min(1, maxOut / Math.max(ow, oh));
    ow = Math.max(2, Math.round(ow * s)); oh = Math.max(2, Math.round(oh * s));
    if (canvas.width !== ow || canvas.height !== oh) { canvas.width = ow; canvas.height = oh; }
    gl.viewport(0, 0, ow, oh);
    const V = new Float32Array(n * n * 4);
    for (let a = 0; a < n * n; a++) {
      V[a * 4] = (P[a * 2] - minX) / dx * 2 - 1; V[a * 4 + 1] = (P[a * 2 + 1] - minY) / dy * 2 - 1;
      V[a * 4 + 2] = (a % n) / grid; V[a * 4 + 3] = Math.floor(a / n) / grid;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, vbuf); gl.bufferData(gl.ARRAY_BUFFER, V, gl.DYNAMIC_DRAW);
    gl.clear(gl.COLOR_BUFFER_BIT); gl.drawElements(gl.TRIANGLES, grid * grid * 6, gl.UNSIGNED_SHORT, 0);
    return { minX, minY, maxX, maxY, ow, oh, unit };
  }

  return { canvas, setSource, warp };
}
