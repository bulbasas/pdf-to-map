/* i18n — three languages: Lithuanian (default), English, Russian.
 * In HTML: data-i18n="key" (text), data-i18n-title, data-i18n-placeholder. In code: t('key', {vars}).
 * The choice is stored in localStorage; ?lang=en in the URL sets the language explicitly.
 */
export const LANGS = ['lt', 'en', 'ru'];
const KEY = 'pdfmap.lang';

const D = {
  lt: {
    open: 'Atidaryti failą', demo: 'Demo', page: 'psl.', pageOf: 'iš {n}', transform: 'Transformacija',
    t_auto: 'Auto', t_sim: 'Panašumo (2+)', t_affine: 'Afininė (3+)', t_proj: 'Perspektyva (4+)', t_poly2: '2 laipsnio polinomas (6+)', t_tps: 'Thin plate spline (3+)',
    n_sim: 'panašumo', n_affine: 'afininė', n_proj: 'perspektyva', n_poly2: '2 laipsnio polinomas', n_tps: 'TPS',
    opacity: 'Skaidrumas', vDoc: 'Dokumentas', vBoth: 'Abu', vMap: 'Žemėlapis',
    aim: '⌖ Taikiklis', aimTitle: 'Taikiklio režimas: stumkite vaizdą po kryželiu ir spauskite „Padėti tašką“ – patogu telefone',
    search: 'Adresas ar vieta…', tifTitle: 'GeoTIFF sukuria serveris (GDAL)', srsTitle: 'GeoTIFF koordinačių sistema',
    place: 'Padėti tašką', drop: 'Paleiskite failą', del: 'Šalinti', layerMap: 'Žemėlapis (OSM)', layerSat: 'Palydovas (Esri)',
    start: 'Atidarykite paveikslėlį arba PDF (failą galima įtempti) arba spauskite <b>„Demo“</b>.',
    need: 'Spustelėkite tašką dokumente, tada tą patį tašką žemėlapyje. Reikia bent <b>3 porų</b>, dabar yra {n}.',
    degenerate: '<span class="bad">Transformacija išsigimusi</span> (taškai vienoje tiesėje arba per stipri perspektyva). Pastumkite taškus arba pasirinkite „Afininė“.',
    summary: '<b>{name}</b>, porų: {n}.', exact: 'Taškų tik minimalus skaičius – paklaidos patikrinti negalima, pridėkite dar vieną.',
    rms: 'RMS <b class="{cls}">{v}</b>{note}.', tpsNote: ' (nuokrypis nuo afininės)', check: 'Patikrinkite tašką #{i}.',
    res: 'Skiriamoji geba ≈ {v}/piks.', prelim: 'Tai preliminaru: padėkite 3-ią tašką.',
    downgraded: 'Transformacijai „{name}“ reikia {m}+ taškų – kol kas rodoma supaprastintai.',
    noMap: 'nėra taško žemėlapyje', noDoc: 'nėra taško dokumente',
    loading: 'Įkeliama…', errOpen: 'Nepavyko atidaryti failo', errPage: 'Nepavyko atidaryti puslapio',
    demoPrep: 'Ruošiamas demo…', demoTitle: 'Demo planas: Vilniaus centras (pasuktas 23°)', demoFail: 'Demo nepavyko', tilesDown: 'OSM plytelės nepasiekiamos',
    addrNotFound: 'Adresas nerastas', addrDown: 'Adresų paieška nepasiekiama',
    tifPrep: 'Serveryje ruošiamas GeoTIFF…', tifFail: 'GeoTIFF sukurti nepavyko', errHttp: 'klaida {s}', noWebgl: 'Šioje naršyklėje WebGL nepasiekiamas.',
    e_too_large: 'failas per didelis (riba 64 MB)', e_busy: 'serveris užimtas, pabandykite po minutės', e_bad_request: 'neteisinga užklausa',
    e_timeout: 'apdorojimas užtruko per ilgai', e_gdal_failed: 'GDAL nepavyko apdoroti failo', e_internal: 'vidinė serverio klaida',
    km: 'km', m: 'm', cm: 'cm', comma: ','
  },
  en: {
    open: 'Open file', demo: 'Demo', page: 'page', pageOf: 'of {n}', transform: 'Transformation',
    t_auto: 'Auto', t_sim: 'Similarity (2+)', t_affine: 'Affine (3+)', t_proj: 'Perspective (4+)', t_poly2: 'Polynomial 2 (6+)', t_tps: 'Thin plate spline (3+)',
    n_sim: 'similarity', n_affine: 'affine', n_proj: 'perspective', n_poly2: 'polynomial 2', n_tps: 'TPS',
    opacity: 'Opacity', vDoc: 'Document', vBoth: 'Both', vMap: 'Map',
    aim: '⌖ Crosshair', aimTitle: 'Crosshair mode: move the view under the crosshair and press “Place point” — handy on a phone',
    search: 'Address or place…', tifTitle: 'The GeoTIFF is made on the server (GDAL)', srsTitle: 'GeoTIFF coordinate system',
    place: 'Place point', drop: 'Drop the file', del: 'Delete', layerMap: 'Map (OSM)', layerSat: 'Satellite (Esri)',
    start: 'Open an image or PDF (you can drag a file in) or press <b>Demo</b>.',
    need: 'Click a point on the document, then the same point on the map. At least <b>3 pairs</b> are needed, now {n}.',
    degenerate: '<span class="bad">The transformation is degenerate</span> (points on one line or the perspective is too strong). Move the points or choose “Affine”.',
    summary: '<b>{name}</b>, pairs: {n}.', exact: 'Only the minimum number of points — the error cannot be checked, add one more.',
    rms: 'RMS <b class="{cls}">{v}</b>{note}.', tpsNote: ' (deviation from affine)', check: 'Check point #{i}.',
    res: 'Resolution ≈ {v}/px.', prelim: 'This is preliminary: place a 3rd point.',
    downgraded: '“{name}” needs {m}+ points — a simpler one is shown for now.',
    noMap: 'no point on the map', noDoc: 'no point on the document',
    loading: 'Loading…', errOpen: 'Could not open the file', errPage: 'Could not open the page',
    demoPrep: 'Preparing the demo…', demoTitle: 'Demo plan: Vilnius centre (rotated 23°)', demoFail: 'The demo failed', tilesDown: 'OSM tiles are unavailable',
    addrNotFound: 'Address not found', addrDown: 'Address search is unavailable',
    tifPrep: 'Preparing the GeoTIFF on the server…', tifFail: 'The GeoTIFF failed', errHttp: 'error {s}', noWebgl: 'WebGL is not available in this browser.',
    e_too_large: 'the file is too large (limit 64 MB)', e_busy: 'the server is busy, try again in a minute', e_bad_request: 'bad request',
    e_timeout: 'processing took too long', e_gdal_failed: 'GDAL could not process the file', e_internal: 'internal server error',
    km: 'km', m: 'm', cm: 'cm', comma: '.'
  },
  ru: {
    open: 'Открыть файл', demo: 'Демо', page: 'стр.', pageOf: 'из {n}', transform: 'Преобразование',
    t_auto: 'Авто', t_sim: 'Подобие (2+)', t_affine: 'Аффинное (3+)', t_proj: 'Перспектива (4+)', t_poly2: 'Полином 2 (6+)', t_tps: 'Thin plate spline (3+)',
    n_sim: 'подобие', n_affine: 'аффинное', n_proj: 'перспектива', n_poly2: 'полином 2', n_tps: 'TPS',
    opacity: 'Прозрачность', vDoc: 'Документ', vBoth: 'Оба', vMap: 'Карта',
    aim: '⌖ Прицел', aimTitle: 'Режим прицела: двигайте вид под перекрестие и жмите «Поставить точку» — удобно на телефоне',
    search: 'Адрес или место…', tifTitle: 'GeoTIFF считает сервер (GDAL)', srsTitle: 'Система координат GeoTIFF',
    place: 'Поставить точку', drop: 'Отпустите файл', del: 'Удалить', layerMap: 'Схема (OSM)', layerSat: 'Спутник (Esri)',
    start: 'Откройте картинку или PDF (можно перетащить файл) либо нажмите <b>«Демо»</b>.',
    need: 'Кликните точку на документе, затем ту же точку на карте. Нужно минимум <b>3 пары</b>, сейчас {n}.',
    degenerate: '<span class="bad">Преобразование вырождено</span> (точки на одной линии или слишком сильная перспектива). Сдвиньте точки или выберите «Аффинное».',
    summary: '<b>{name}</b>, пар: {n}.', exact: 'Точек ровно минимум — контроля ошибки нет, добавьте ещё одну.',
    rms: 'RMS <b class="{cls}">{v}</b>{note}.', tpsNote: ' (отклонение от аффинного)', check: 'Проверьте точку #{i}.',
    res: 'Разрешение ≈ {v}/пикс.', prelim: 'Это предварительно: поставьте 3-ю точку.',
    downgraded: 'Для «{name}» нужно {m}+ точек — пока показано упрощённо.',
    noMap: 'нет точки на карте', noDoc: 'нет точки на документе',
    loading: 'Загрузка…', errOpen: 'Не удалось открыть файл', errPage: 'Не удалось открыть страницу',
    demoPrep: 'Готовлю демо…', demoTitle: 'Демо-план: Вильнюс, центр (повёрнут на 23°)', demoFail: 'Демо не удалось', tilesDown: 'тайлы OSM недоступны',
    addrNotFound: 'Адрес не найден', addrDown: 'Поиск адреса недоступен',
    tifPrep: 'Готовлю GeoTIFF на сервере…', tifFail: 'GeoTIFF не получился', errHttp: 'ошибка {s}', noWebgl: 'WebGL недоступен в этом браузере.',
    e_too_large: 'файл слишком большой (предел 64 МБ)', e_busy: 'сервер занят, повторите через минуту', e_bad_request: 'неверный запрос',
    e_timeout: 'обработка заняла слишком много времени', e_gdal_failed: 'GDAL не смог обработать файл', e_internal: 'внутренняя ошибка сервера',
    km: 'км', m: 'м', cm: 'см', comma: ','
  }
};

function initial() {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  try { const s = localStorage.getItem(KEY); if (LANGS.includes(s)) return s; } catch (_) { /* storage unavailable */ }
  return 'lt';
}
let lang = initial();
const listeners = [];

export const getLang = () => lang;
export const has = key => key in D[lang] || key in D.lt;
export function t(key, vars) {
  let s = D[lang][key] ?? D.lt[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return s;
}
/** Applies translations to the markup. */
export function applyDom(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
}
export function onLang(fn) { listeners.push(fn); }
export function setLang(l) {
  if (!LANGS.includes(l) || l === lang) return;
  lang = l;
  try { localStorage.setItem(KEY, l); } catch (_) { /* storage unavailable */ }
  applyDom(); listeners.forEach(fn => fn(l));
}
