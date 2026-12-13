/* georef-core — georeferencing maths. No DOM, no dependencies: runs in the browser and in Node.
 *
 * Document points are passed as [x, -y] (Y axis up), map points in any planar system
 * (the app uses EPSG:3857, metres). All functions are pure.
 */

/** Solves A·x = b by Gaussian elimination with pivoting. null means a singular system. */
export function solve(A, b) {
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-11) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/** Least squares via normal equations (inputs are normalised beforehand). */
export function lsq(rows, rhs) {
  const m = rows[0].length, A = Array.from({ length: m }, () => new Array(m).fill(0)), b = new Array(m).fill(0);
  rows.forEach((r, k) => { for (let i = 0; i < m; i++) { b[i] += r[i] * rhs[k]; for (let j = 0; j < m; j++) A[i][j] += r[i] * r[j]; } });
  return solve(A, b);
}

function normer(pts) {
  let cx = 0, cy = 0; pts.forEach(p => { cx += p[0]; cy += p[1]; }); cx /= pts.length; cy /= pts.length;
  let s = 0; pts.forEach(p => s += Math.hypot(p[0] - cx, p[1] - cy)); s = s / pts.length || 1;
  return { to: p => [(p[0] - cx) / s, (p[1] - cy) / s], from: q => [q[0] * s + cx, q[1] * s + cy] };
}

/** Minimum number of point pairs for each transformation. */
export const MIN = { sim: 2, affine: 3, proj: 4, poly2: 6, tps: 3 };

/**
 * Fits a transformation src -> dst.
 * @param {'sim'|'affine'|'proj'|'poly2'|'tps'} type
 * @returns {((p:number[])=>number[]|null)|null} point function; null if degenerate.
 *          For 'proj' the function returns null beyond the horizon line.
 */
export function fit(type, src, dst) {
  if (src.length < MIN[type]) return null;
  const ns = normer(src), nd = normer(dst), a = src.map(ns.to), b = dst.map(nd.to);
  const X = b.map(p => p[0]), Y = b.map(p => p[1]);
  let g = null;
  if (type === 'sim') {
    const rows = [], rhs = [];
    a.forEach(([u, v], i) => { rows.push([u, -v, 1, 0], [v, u, 0, 1]); rhs.push(X[i], Y[i]); });
    const c = lsq(rows, rhs); if (!c) return null;
    g = ([u, v]) => [c[0] * u - c[1] * v + c[2], c[1] * u + c[0] * v + c[3]];
  } else if (type === 'affine' || type === 'poly2') {
    const basis = type === 'affine' ? ([u, v]) => [u, v, 1] : ([u, v]) => [1, u, v, u * u, u * v, v * v];
    const rows = a.map(basis), cx = lsq(rows, X), cy = lsq(rows, Y); if (!cx || !cy) return null;
    g = p => { const r = basis(p); let x = 0, y = 0; for (let i = 0; i < r.length; i++) { x += cx[i] * r[i]; y += cy[i] * r[i]; } return [x, y]; };
  } else if (type === 'proj') {
    const rows = [], rhs = [];
    a.forEach(([u, v], i) => { rows.push([u, v, 1, 0, 0, 0, -u * X[i], -v * X[i]], [0, 0, 0, u, v, 1, -u * Y[i], -v * Y[i]]); rhs.push(X[i], Y[i]); });
    const h = lsq(rows, rhs); if (!h) return null;
    g = ([u, v]) => { const w = h[6] * u + h[7] * v + 1; return w > 1e-6 ? [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w] : null; };
  } else if (type === 'tps') {
    const n = a.length, U = r2 => r2 > 0 ? r2 * Math.log(r2) : 0, A = [];
    for (let i = 0; i < n; i++) { const r = []; for (let j = 0; j < n; j++) r.push(U((a[i][0] - a[j][0]) ** 2 + (a[i][1] - a[j][1]) ** 2)); r.push(1, a[i][0], a[i][1]); A.push(r); }
    for (let k = 0; k < 3; k++) { const r = []; for (let j = 0; j < n; j++) r.push(k === 0 ? 1 : a[j][k - 1]); r.push(0, 0, 0); A.push(r); }
    const wx = solve(A, [...X, 0, 0, 0]), wy = solve(A, [...Y, 0, 0, 0]); if (!wx || !wy) return null;
    g = ([u, v]) => {
      let x = wx[n] + wx[n + 1] * u + wx[n + 2] * v, y = wy[n] + wy[n + 1] * u + wy[n + 2] * v;
      for (let i = 0; i < n; i++) { const k = U((u - a[i][0]) ** 2 + (v - a[i][1]) ** 2); x += wx[i] * k; y += wy[i] * k; }
      return [x, y];
    };
  } else return null;
  return p => { const q = g(ns.to(p)); return q && nd.from(q); };
}

/** Which transformation to actually apply: 'auto' and too few points fall back to similarity/affine. */
export function resolveType(requested, n) {
  const fallback = n >= 3 ? 'affine' : 'sim';
  if (requested === 'auto') return { type: fallback, downgraded: false };
  return n < MIN[requested] ? { type: fallback, downgraded: true } : { type: requested, downgraded: false };
}

/**
 * Full analysis: transformation, residuals, RMS, suspicious point.
 * Residuals are in dst units. For TPS (which passes through the points exactly) the check uses the affine fit.
 * The bad point is found by leave-one-out: the one whose removal at least halves the RMS of the rest.
 * @returns {null|{type,f,residuals:number[],rms:number,exact:boolean,control:string,badIndex:number}}
 */
export function analyze(type, src, dst, { eps = 0 } = {}) {
  const f = fit(type, src, dst); if (!f) return null;
  const n = src.length, control = type === 'tps' ? 'affine' : type, fc = control === type ? f : fit(control, src, dst);
  const err = (g, s, d) => { const q = g && g(s); return q ? Math.hypot(q[0] - d[0], q[1] - d[1]) : 0; };
  const residuals = src.map((s, i) => err(fc, s, dst[i]));
  const rms = Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / n), exact = n <= MIN[control];
  let badIndex = -1;
  if (!exact && n >= MIN[control] + 2 && n <= 40 && rms > eps) {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const s2 = src.filter((_, k) => k !== i), d2 = dst.filter((_, k) => k !== i), g = fit(control, s2, d2); if (!g) continue;
      const r = Math.sqrt(s2.reduce((a, s, k) => a + err(g, s, d2[k]) ** 2, 0) / (n - 1));
      if (r < best) { best = r; badIndex = i; }
    }
    if (!(best < 0.5 * rms)) badIndex = -1;
  }
  return { type, f, residuals, rms, exact, control, badIndex };
}
