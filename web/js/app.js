/* PDF to Map — приложение: две панели (документ и карта), точки, наложение, экспорт. */
import { MIN, analyze, resolveType } from './georef-core.js';
import { createWarper } from './georef-warp.js';
import { t, has, applyDom, getLang, setLang, onLang } from './i18n.js';

const L = window.L;
const $ = id => document.getElementById(id);
const MERC = L.Projection.SphericalMercator;
const MAX_SRC = 6000, MAX_TIFF = 8192;
const S = { src: null, w: 0, h: 0, name: '', page: 1, pdf: null, pdfName: '', points: [], result: null };
let warper;
try { warper = createWarper(); } catch (e) { applyDom(); document.getElementById('hint').textContent = t('noWebgl'); throw e; }
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- карты ---------- */
const imgMap = L.map('img', { crs: L.CRS.Simple, minZoom: -6, maxZoom: 5, zoomSnap: 0.25, attributionControl: false });
imgMap.setView([0, 0], 0);
const geoMap = L.map('map', { zoomSnap: 0.5 }).setView([55.2, 23.9], 7);
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap' }).addTo(geoMap);
const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: '© Esri' });
let layerCtl = null;
function buildLayerCtl() { if (layerCtl) layerCtl.remove(); layerCtl = L.control.layers({ [t('layerMap')]: osm, [t('layerSat')]: sat }, null, { position: 'topright' }).addTo(geoMap); }
buildLayerCtl();
/* ImageOverlay, которому вместо URL отдают готовую канву */
const CanvasOverlay = L.ImageOverlay.extend({
  _initImage() { const c = this._image = this._url; c.classList.add('leaflet-image-layer'); if (this._zoomAnimated) c.classList.add('leaflet-zoom-animated'); }
});
let imgLayer = null, overlay = null;
const imgMarkers = L.layerGroup().addTo(imgMap), geoMarkers = L.layerGroup().addTo(geoMap);
const icon = (n, cls) => L.divIcon({ className: '', html: `<div class="pin ${cls}"><span>${n}</span></div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
const inImage = ll => S.src && ll.lng >= 0 && ll.lng <= S.w && -ll.lat >= 0 && -ll.lat <= S.h;
const aiming = () => document.body.classList.contains('aim');

function addImgPoint(ll) { if (!inImage(ll)) return; let p = S.points.find(p => !p.img); if (!p) S.points.push(p = {}); p.img = [ll.lng, -ll.lat]; sync(); }
function addGeoPoint(ll) { if (!S.src) return; let p = S.points.find(p => !p.geo); if (!p) S.points.push(p = {}); p.geo = [ll.lat, ll.lng]; sync(); }
imgMap.on('click', e => { if (!aiming()) addImgPoint(e.latlng); });
geoMap.on('click', e => { if (!aiming()) addGeoPoint(e.latlng); });
$('aimImg').onclick = () => addImgPoint(imgMap.getCenter());
$('aimMap').onclick = () => addGeoPoint(geoMap.getCenter());

/* Полная пересборка маркеров + пересчёт. */
function sync() {
  imgMarkers.clearLayers(); geoMarkers.clearLayers();
  recompute();
  S.points.forEach((p, i) => {
    const cls = !(p.img && p.geo) ? 'wait' : p.bad ? 'bad' : '';
    if (p.img) L.marker([-p.img[1], p.img[0]], { icon: icon(i + 1, cls), draggable: true }).addTo(imgMarkers)
      .on('drag', e => { const ll = e.target.getLatLng(); p.img = [ll.lng, -ll.lat]; schedule(); }).on('dragend', sync);
    if (p.geo) L.marker(p.geo, { icon: icon(i + 1, cls), draggable: true }).addTo(geoMarkers)
      .on('drag', e => { const ll = e.target.getLatLng(); p.geo = [ll.lat, ll.lng]; schedule(); }).on('dragend', sync);
  });
}
let raf = 0;
function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; recompute(); }); }
const fmt = m => (m >= 1000 ? (m / 1000).toFixed(2) + ' ' + t('km') : m >= 10 ? m.toFixed(0) + ' ' + t('m') : m >= 1 ? m.toFixed(1) + ' ' + t('m') : (m * 100).toFixed(0) + ' ' + t('cm')).replace('.', t('comma'));
const pairsOf = () => S.points.filter(p => p.img && p.geo);

function recompute() {
  const pairs = pairsOf(), n = pairs.length;
  S.points.forEach(p => { p.res = null; p.bad = false; });
  S.result = null;
  let msg = '';
  if (!S.src) msg = t('start');
  else if (n < 2) msg = t('need', { n });
  else {
    const src = pairs.map(p => [p.img[0], -p.img[1]]);
    const dst = pairs.map(p => { const m = MERC.project(L.latLng(p.geo)); return [m.x, m.y]; });
    const want = $('type').value, { type, downgraded } = resolveType(want, n);
    const cos = Math.cos(pairs.reduce((s, p) => s + p.geo[0], 0) / n * Math.PI / 180); /* меркатор -> метры на местности */
    const a = analyze(type, src, dst, { eps: 0.05 / cos }), box = a && warper.warp(a.f);
    if (!box) msg = t('degenerate');
    else {
      const b = L.latLngBounds(MERC.unproject(L.point(box.minX, box.minY)), MERC.unproject(L.point(box.maxX, box.maxY)));
      if (!overlay) overlay = new CanvasOverlay(warper.canvas, b, { opacity: $('op').value / 100 }).addTo(geoMap); else overlay.setBounds(b);
      pairs.forEach((p, i) => { p.res = a.residuals[i] * cos; p.bad = i === a.badIndex; });
      const rms = a.rms * cos, bad = a.badIndex >= 0;
      S.result = { type, f: a.f, box, rms, n };
      msg = [t('summary', { name: cap(t('n_' + type)), n }),
        a.exact ? t('exact') : t('rms', { cls: bad ? 'bad' : 'ok', v: fmt(rms), note: type === 'tps' ? t('tpsNote') : '' }),
        bad ? `<span class="bad">${t('check', { i: S.points.indexOf(pairs[a.badIndex]) + 1 })}</span>` : '',
        t('res', { v: fmt((box.maxX - box.minX) / box.ow * cos) }), n < 3 ? t('prelim') : '',
        downgraded ? t('downgraded', { name: t('n_' + want), m: MIN[want] }) : ''].filter(Boolean).join(' ');
    }
  }
  if (!S.result && overlay) { overlay.remove(); overlay = null; }
  setHint(msg);
  const ready = !!(S.result && S.result.n >= 3);
  ['expJson', 'expPng', 'expTif'].forEach(id => $(id).disabled = !ready);
  $('chips').innerHTML = S.points.map((p, i) => {
    const full = p.img && p.geo;
    return `<span class="chip ${!full ? 'wait' : p.bad ? 'bad' : ''}" data-i="${i}">#${i + 1} <i>${!full ? t(p.img ? 'noMap' : 'noDoc') : p.res == null ? '' : fmt(p.res)}</i><button data-del="${i}" title="${t('del')}">✕</button></span>`;
  }).join('');
}
function setHint(html) { $('hint').innerHTML = html; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fail = (what, e) => { console.error(e); setHint(`<span class="bad">${what}: ${esc(e && e.message || e)}</span>`); };

$('chips').onclick = e => {
  const d = e.target.dataset.del;
  if (d != null) { S.points.splice(+d, 1); sync(); return; }
  const c = e.target.closest('.chip'); if (!c) return; const p = S.points[+c.dataset.i];
  if (p.img) imgMap.panTo([-p.img[1], p.img[0]]); if (p.geo) geoMap.panTo(p.geo);
};

/* ---------- загрузка ---------- */
function setSource(canvas, name) {
  S.src = canvas; S.w = canvas.width; S.h = canvas.height; S.name = name; S.points = [];
  warper.setSource(canvas);
  if (imgLayer) imgLayer.remove();
  const b = [[-S.h, 0], [0, S.w]];
  imgLayer = null;
  canvas.toBlob(blob => { if (S.src === canvas) imgLayer = L.imageOverlay(URL.createObjectURL(blob), b).addTo(imgMap); });
  imgMap.invalidateSize(); imgMap.fitBounds(b);
  sync();
}
function loadScript(src) { return new Promise((ok, err) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => err(new Error('failed to load ' + src)); document.head.appendChild(s); }); }
async function ensurePdfjs() {
  if (window.pdfjsLib) return;
  await loadScript('vendor/pdfjs/pdf.min.js');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
}
async function renderPdfPage(no) {
  const page = await S.pdf.getPage(no), v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(5, 3500 / Math.max(v1.width, v1.height)) });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  S.page = no; setSource(c, S.pdfName + ' p' + no);
}
async function loadFile(file) {
  try {
    setHint(t('loading'));
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      await ensurePdfjs();
      S.pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise; S.pdfName = file.name;
      $('pageGrp').hidden = S.pdf.numPages < 2; $('page').max = S.pdf.numPages; $('page').value = 1; showPageCount();
      await renderPdfPage(1);
    } else {
      S.pdf = null; $('pageGrp').hidden = true;
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, MAX_SRC / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      setSource(c, file.name);
    }
  } catch (e) { fail(t('errOpen'), e); }
}
$('file').onchange = e => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; };
$('page').onchange = e => { const n = Math.max(1, Math.min(S.pdf.numPages, +e.target.value || 1)); e.target.value = n; renderPdfPage(n).catch(err => fail(t('errPage'), err)); };
let dragDepth = 0;
addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; $('drop').style.display = 'flex'; });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').style.display = 'none'; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('drop').style.display = 'none'; const f = e.dataTransfer.files[0]; if (f) loadFile(f); });

/* ---------- демо: «план» из повёрнутых тайлов OSM, точки известны аналитически ---------- */
async function demo() {
  try {
    setHint(t('demoPrep'));
    const z = 16, lat = 54.6858, lon = 25.2877, nt = 2 ** z;
    const tx = Math.floor((lon + 180) / 360 * nt), ty = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * nt);
    const tiles = document.createElement('canvas'); tiles.width = tiles.height = 768; const tc = tiles.getContext('2d');
    await Promise.all([-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => new Promise((ok, err) => {
      const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { tc.drawImage(im, (dx + 1) * 256, (dy + 1) * 256); ok(); };
      im.onerror = () => err(new Error(t('tilesDown'))); im.src = `https://tile.openstreetmap.org/${z}/${tx + dx}/${ty + dy}.png`;
    }))));
    const c = document.createElement('canvas'); c.width = 1500; c.height = 1240; const ctx = c.getContext('2d');
    ctx.fillStyle = '#f4efe2'; ctx.fillRect(0, 0, c.width, c.height);
    const ang = 0.4, sc = 1, ox = 750, oy = 650;
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(ang); ctx.scale(sc, sc); ctx.filter = 'sepia(.6) contrast(1.1)'; ctx.drawImage(tiles, -384, -384);
    ctx.filter = 'none'; ctx.lineWidth = 4; ctx.strokeStyle = '#5b4a2f'; ctx.strokeRect(-384, -384, 768, 768); ctx.restore();
    ctx.fillStyle = '#3b2f1c'; ctx.font = 'bold 34px Georgia'; ctx.fillText(t('demoTitle'), 40, 56);
    setSource(c, 'demo-plan.png');
    const toDoc = (px, py) => { const x = (px - 384) * sc, y = (py - 384) * sc; return [ox + x * Math.cos(ang) - y * Math.sin(ang), oy + x * Math.sin(ang) + y * Math.cos(ang)]; };
    const toGeo = (px, py) => { const X = (tx - 1) * 256 + px, Y = (ty - 1) * 256 + py, w = 256 * nt; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / w))) * 180 / Math.PI, X / w * 360 - 180]; };
    S.points = [[90, 110], [690, 80], [670, 700], [110, 660]].map(([px, py]) => ({ img: toDoc(px, py), geo: toGeo(px, py) }));
    sync();
    geoMap.invalidateSize(); if (overlay) geoMap.fitBounds(overlay.getBounds(), { padding: [20, 20] });
  } catch (e) { fail(t('demoFail'), e); }
}
$('demo').onclick = demo;

/* ---------- панель ---------- */
$('type').onchange = sync;
$('op').oninput = e => { if (overlay) overlay.setOpacity(e.target.value / 100); };
document.querySelectorAll('#views .btn').forEach(b => b.onclick = () => {
  document.querySelectorAll('#views .btn').forEach(x => x.classList.toggle('on', x === b));
  document.body.classList.remove('v-img', 'v-both', 'v-map'); document.body.classList.add('v-' + b.dataset.v);
  imgMap.invalidateSize(); geoMap.invalidateSize();
});
$('aim').onclick = e => { e.currentTarget.classList.toggle('on', document.body.classList.toggle('aim')); };
$('q').onkeydown = async e => {
  if (e.key !== 'Enter' || !e.target.value.trim()) return;
  try {
    const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=${getLang()}&q=` + encodeURIComponent(e.target.value.trim()))).json();
    if (!r.length) { setHint(`<span class="bad">${t('addrNotFound')}</span>`); return; }
    const b = r[0].boundingbox.map(Number); geoMap.fitBounds([[b[0], b[2]], [b[1], b[3]]], { maxZoom: 18 });
  } catch (err) { setHint(`<span class="bad">${t('addrDown')}</span>`); }
};

/* ---------- экспорт ---------- */
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
const baseName = () => S.name.replace(/\.[^.]+$/, '').replace(/[^\w\-а-яё]+/gi, '_').replace(/^_+|_+$/g, '') || 'georef';
const WARP_OPT = { sim: '-order 1', affine: '-order 1', proj: '-tps', poly2: '-order 2', tps: '-tps' };

$('expJson').onclick = () => {
  const r6 = v => +v.toFixed(7), r2 = v => +v.toFixed(2), b = S.result.box;
  const gcps = pairsOf().map(p => ({ image: [r2(p.img[0]), r2(p.img[1])], geo: [r6(p.geo[1]), r6(p.geo[0])], residualMeters: p.res == null ? null : +p.res.toFixed(3) }));
  const data = {
    format: 'pdf-to-map/georef', version: 1, source: { name: S.name, width: S.w, height: S.h, page: S.pdf ? S.page : null },
    transformation: S.result.type, crs: 'EPSG:4326', gcps, rmsMeters: +S.result.rms.toFixed(3),
    boundsEPSG3857: [b.minX, b.minY, b.maxX, b.maxY].map(r2),
    gdal: ['gdal_translate -of VRT -a_srs EPSG:4326 ' + gcps.map(g => `-gcp ${g.image[0]} ${g.image[1]} ${g.geo[0]} ${g.geo[1]}`).join(' ') + ' input.png gcp.vrt',
      `gdalwarp -t_srs EPSG:3857 ${WARP_OPT[S.result.type]} -r bilinear -dstalpha -co COMPRESS=DEFLATE gcp.vrt output.tif`]
  };
  download(baseName() + '.georef.json', new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
};
$('expPng').onclick = () => {
  const b = S.result.box, px = (b.maxX - b.minX) / b.ow, py = (b.maxY - b.minY) / b.oh;
  warper.canvas.toBlob(blob => {
    download(baseName() + '.warped.png', blob);
    download(baseName() + '.warped.pgw', new Blob([[px, 0, 0, -py, b.minX + px / 2, b.maxY - py / 2].join('\n') + '\n'], { type: 'text/plain' }));
  });
};

/* GeoTIFF считает сервер (GDAL). Чтобы результат совпал с экраном для любого преобразования,
 * отправляем не пользовательские точки, а сетку точек уже подобранного преобразования в EPSG:3857:
 * 2×2 для линейных (order 1 точен), 4×4 для полинома 2, 15×15 + TPS для перспективы и TPS. */
function tiffRequest() {
  const { type, f, box } = S.result;
  const k = type === 'sim' || type === 'affine' ? 1 : type === 'poly2' ? 3 : 14;
  const gcps = [];
  for (let j = 0; j <= k; j++) for (let i = 0; i <= k; i++) {
    const x = S.w * i / k, y = S.h * j / k, q = f([x, -y]);
    gcps.push([+x.toFixed(2), +y.toFixed(2), +q[0].toFixed(3), +q[1].toFixed(3)]);
  }
  const s = Math.min(1, MAX_TIFF / Math.max((box.maxX - box.minX) / box.unit, (box.maxY - box.minY) / box.unit));
  return {
    name: baseName(), method: k === 1 ? 'order1' : k === 3 ? 'order2' : 'tps', srs: $('srs').value, gcps,
    bounds: [box.minX, box.minY, box.maxX, box.maxY],
    width: Math.max(2, Math.round((box.maxX - box.minX) / box.unit * s)), height: Math.max(2, Math.round((box.maxY - box.minY) / box.unit * s))
  };
}
const toBlob = (c, type, q) => new Promise(ok => c.toBlob(ok, type, q));
$('expTif').onclick = async () => {
  const btn = $('expTif');
  try {
    btn.disabled = true; setHint(t('tifPrep'));
    const req = tiffRequest();
    let img = await toBlob(S.src, 'image/png');
    if (img.size > 25e6) img = await toBlob(S.src, 'image/jpeg', 0.92);
    const meta = new TextEncoder().encode(JSON.stringify(req)), head = new Uint8Array(4);
    new DataView(head.buffer).setUint32(0, meta.length);
    const r = await fetch('api/export/geotiff', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: new Blob([head, meta, img]) });
    if (!r.ok) {
      let code = { 413: 'too_large', 429: 'busy', 503: 'busy', 504: 'timeout' }[r.status];
      try { code = (await r.json()).error || code; } catch (_) { /* ответ не JSON (например, от nginx) */ }
      throw new Error(has('e_' + code) ? t('e_' + code) : t('errHttp', { s: r.status }));
    }
    download(`${req.name}.${req.srs.replace(':', '')}.tif`, await r.blob());
    recompute();
  } catch (e) { fail(t('tifFail'), e); }
  finally { btn.disabled = !(S.result && S.result.n >= 3); }
};

/* ---------- язык ---------- */
function showPageCount() { $('pageN').textContent = S.pdf ? t('pageOf', { n: S.pdf.numPages }) : ''; }
function markLang() { document.querySelectorAll('#langs .btn').forEach(b => b.classList.toggle('on', b.dataset.lang === getLang())); }
document.querySelectorAll('#langs .btn').forEach(b => b.onclick = () => setLang(b.dataset.lang));
onLang(() => { markLang(); buildLayerCtl(); showPageCount(); recompute(); });
applyDom(); markLang();

recompute();
window.pdfmap = { S, demo, sync, loadFile, tiffRequest, setLang, getLang }; /* для отладки и тестов в браузере */
