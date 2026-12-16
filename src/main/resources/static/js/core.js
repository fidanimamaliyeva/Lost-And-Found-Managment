// =====================================================================
// İST Kayıp Eşya – ortak altyapı (bütün sayfalar bu dosyayı yükler)
// API · Oturum · Sabit listeler · Biçimlendirme · İkonlar · UI bileşenleri
// Üst çubuk/footer · Form kuralları · Seçiciler
// =====================================================================

// ---------------------------------------------------------------- API
const Api = {
  /**
   * @param {object} opts  redirectOn401: oturum düşmüşse giriş sayfasına git (varsayılan true)
   */
  async request(method, url, body, { redirectOn401 = true } = {}) {
    const options = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (body instanceof FormData) {
      options.body = body;   // tarayıcı multipart sınırını kendisi ekler
    } else if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(url, options);
    } catch {
      throw Object.assign(new Error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.'), { status: 0 });
    }
    if (res.status === 204) return null;

    const text = await res.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch { data = null; } }

    if (!res.ok) {
      if (res.status === 401 && redirectOn401) {
        goToLogin();
      }
      const fallback = {
        400: 'Gönderilen bilgilerde hata var.',
        401: 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.',
        403: 'Bu işlem için yetkiniz yok.',
        404: 'Aradığınız kayıt bulunamadı.',
        409: 'Bu işlem şu anda yapılamıyor.',
        413: 'Fotoğraf çok büyük (en fazla 5 MB).',
      }[res.status] || `Beklenmeyen bir hata oluştu (HTTP ${res.status}).`;
      const err = new Error((data && data.message) || fallback);
      err.status = res.status;
      err.fieldErrors = data && data.fieldErrors;
      throw err;
    }
    return data;
  },
  get(url, opts) { return this.request('GET', url, undefined, opts); },
  post(url, body, opts) { return this.request('POST', url, body, opts); },
  del(url, opts) { return this.request('DELETE', url, undefined, opts); },
  upload(url, files, opts) {
    const fd = new FormData();
    files.forEach(f => fd.append('files', f));
    return this.request('POST', url, fd, opts);
  },
};

function goToLogin() {
  const here = location.pathname.split('/').pop() + location.search + location.hash;
  if (!/login\.html/.test(here)) location.href = 'login.html?next=' + encodeURIComponent(here || 'index.html');
}

// ---------------------------------------------------------------- Oturum
async function getCurrentUser() {
  try {
    return await Api.get('/api/auth/me', { redirectOn401: false });
  } catch (e) {
    if (e.status === 401) return null;
    throw e;
  }
}
const isStaff = (u) => !!u && (u.role === 'STAFF' || u.role === 'ADMIN');
const roleLabel = (r) => ({ USER: 'Yolcu', STAFF: 'Personel', ADMIN: 'Yönetici' }[r] || r);

/** Giriş zorunlu sayfalar: giriş yoksa login'e, yetki yoksa yolcu paneline */
async function requireUser({ staff = false } = {}) {
  const user = await getCurrentUser();
  if (!user) { goToLogin(); return null; }
  if (staff && !isStaff(user)) { location.href = 'app.html?yetki=yok'; return null; }
  return user;
}

async function logout() {
  try { await Api.post('/api/auth/logout', undefined, { redirectOn401: false }); } catch { /* zaten çıkılmış */ }
  location.href = 'index.html';
}

// ---------------------------------------------------------------- Sabit listeler
let lookupsPromise = null;

/** /api/lookups – sayfa başına bir kez çekilir */
function loadLookups() {
  if (!lookupsPromise) lookupsPromise = Api.get('/api/lookups').then(buildLookups);
  return lookupsPromise;
}

function buildLookups(data) {
  const locById = new Map(data.locations.map(l => [l.id, l]));
  const pathOf = (id) => {
    const parts = [];
    let cur = locById.get(id), guard = 0;
    while (cur && guard++ < 10) { parts.unshift(cur.name); cur = cur.parentId ? locById.get(cur.parentId) : null; }
    return parts.join(' › ');
  };
  const locations = data.locations.map(l => ({ ...l, path: pathOf(l.id) }))
    .sort((a, b) => a.path.localeCompare(b.path, 'tr'));

  const catById = new Map(data.categories.map(c => [c.id, c]));
  const parents = data.categories.filter(c => !c.parentId).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const childrenOf = (pid) => data.categories.filter(c => c.parentId === pid).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const parentOf = (cat) => (cat && cat.parentId ? catById.get(cat.parentId) : cat);
  /** Alt kategori adı (ve isteğe bağlı üst kategori adı) -> kategori */
  const categoryByName = (name, parentName) => data.categories.find(c =>
    c.name === name && (!parentName || (parentOf(c) && parentOf(c).name === parentName)));

  return {
    categories: data.categories, colors: data.colors, locations,
    parents, childrenOf, parentOf, catById, categoryByName, locById, pathOf,
  };
}

// ---------------------------------------------------------------- Biçimlendirme
function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const DT = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const D = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' });
function fmtDateTime(iso) { return iso ? DT.format(new Date(iso)) : '—'; }
function fmtDate(iso) {
  if (!iso) return '—';
  return D.format(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T00:00:00') : new Date(iso));
}
function fmtRelative(iso) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'az önce';
  if (diff < 3600) return `${Math.floor(diff / 60)} dk önce`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} sa önce`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} gün önce`;
  return fmtDate(iso);
}
const fmtNum = (n) => Number(n || 0).toLocaleString('tr-TR');
function localToIso(value) { return value ? new Date(value).toISOString() : null; }
function toLocalInput(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}
const todayInput = () => toLocalInput(new Date()).slice(0, 10);

/** Durum kodu -> [Türkçe ad, rozet rengi] */
const STATUS = {
  OPEN: ['Açık', 'info'], RESOLVED: ['Çözüldü', 'ok'], CANCELLED: ['İptal edildi', ''], EXPIRED: ['Süresi doldu', ''],
  IN_STORAGE: ['Depoda', 'info'], CLAIM_PENDING: ['Talep var', 'warn'], HANDED_OVER: ['Teslim edildi', 'ok'], DISPOSED: ['İmha edildi', ''],
  PENDING: ['İnceleniyor', 'warn'], APPROVED: ['Onaylandı', 'ok'], REJECTED: ['Reddedildi', 'bad'],
  SUGGESTED: ['Önerildi', 'info'], CONFIRMED: ['Talep edildi', 'ok'], DISMISSED: ['Reddedildi', ''],
  HIGH: ['Yüksek uyum', 'ok'], MEDIUM: ['Orta uyum', 'warn'], LOW: ['Düşük uyum', ''],
};
function badge(status, override) {
  const [label, tone] = STATUS[status] || [status, ''];
  return `<span class="badge ${tone}">${esc(override || label)}</span>`;
}

// ---------------------------------------------------------------- İkonlar (satır içi SVG, CDN yok)
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1Z"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  back: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  drop: '<path d="M12 2.7 6.3 8.4a8 8 0 1 0 11.4 0Z"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
  boxPlus: '<path d="M16 16h6M19 13v6"/><path d="M21 10V8l-9-5-9 5v8l9 5 2-1.1"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3"/><path d="m16 7 3 3"/><path d="m14 9 2 2"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M16 15h2"/><path d="M6 6V4h10v2"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  shirt: '<path d="M20.4 6.5 16 4a4 4 0 0 1-8 0L3.6 6.5a1 1 0 0 0-.5 1.2l1.1 3a1 1 0 0 0 1.2.6L7 11v9a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-9l1.6.3a1 1 0 0 0 1.2-.6l1.1-3a1 1 0 0 0-.5-1.2Z"/>',
  idcard: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M14 10h4M14 14h4"/>',
  bag: '<rect x="5" y="7" width="14" height="13" rx="2"/><path d="M9 7V4h6v3"/><path d="M9 11v5M15 11v5"/>',
  watch: '<circle cx="12" cy="12" r="6"/><path d="M12 9.5V12l1.5 1.5"/><path d="M9 3h6l.8 3.2M9 21h6l.8-3.2"/>',
  book: '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6.5A2.5 2.5 0 0 0 4 21.5"/><path d="M20 19v3H6.5"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1Z"/>',
  match: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M11 18H8a2 2 0 0 1-2-2V9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  grid: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17v-6M13 17V7M18 17v-3"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
  handover: '<path d="M11 14h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16"/><path d="m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.8-2.8l-4.2 3.9"/><path d="m2 15 6 6"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
};
function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.tag}</svg>`;
}

/** Üst kategori adına göre ikon (adlar /api/lookups'tan gelir) */
function categoryIconName(parentName = '') {
  const n = parentName.toLocaleLowerCase('tr');
  if (n.includes('anahtar')) return 'key';
  if (n.includes('cüzdan') || n.includes('kart')) return 'wallet';
  if (n.includes('elektronik')) return 'phone';
  if (n.includes('giyim') || n.includes('aksesuar')) return 'shirt';
  if (n.includes('kimlik') || n.includes('belge') || n.includes('pasaport')) return 'idcard';
  if (n.includes('çanta') || n.includes('bavul') || n.includes('bagaj')) return 'bag';
  if (n.includes('takı') || n.includes('saat')) return 'watch';
  if (n.includes('kitap')) return 'book';
  return 'box';
}

/** Renk adı -> görsel renk lekesi */
const COLOR_HEX = {
  'siyah': '#1f1f1f', 'beyaz': '#fbfaf6', 'gri': '#8f8f8f', 'gümüş': '#c3c6c8', 'altın': '#c9a227',
  'kahverengi': '#7b4a2a', 'bej': '#d8c3a0', 'kırmızı': '#b73a2e', 'bordo': '#6e1f2a', 'pembe': '#e29bb3',
  'turuncu': '#e07a2e', 'sarı': '#e3b505', 'yeşil': '#3f7a4c', 'mavi': '#2f6fad', 'lacivert': '#1f2f56',
  'mor': '#6f4a9a', 'krem': '#efe4c8', 'haki': '#7d7a4f', 'şeffaf': '#e8eef0',
};
function colorSwatch(name) {
  if (!name) return '';
  const key = name.toLocaleLowerCase('tr');
  const bg = COLOR_HEX[key] || (key.includes('renkli')
    ? 'conic-gradient(#b73a2e, #e3b505, #3f7a4c, #2f6fad, #6f4a9a, #b73a2e)' : '#bdb3a0');
  return `<span class="swatch" style="background:${bg}" aria-hidden="true"></span>`;
}

// ---------------------------------------------------------------- UI: mesaj, toast, durumlar
function alertBox(text, tone = 'info') {
  const ic = { ok: 'checkCircle', bad: 'alert', warn: 'alert', info: 'info' }[tone];
  return `<div class="alert ${tone}" role="${tone === 'bad' ? 'alert' : 'status'}">${icon(ic)}<div>${esc(text)}</div></div>`;
}
function showMsg(el, text, tone = 'info') { el.innerHTML = alertBox(text, tone); el.classList.remove('hidden'); }
function hideMsg(el) { el.classList.add('hidden'); el.innerHTML = ''; }

function toast(text, tone = 'ok') {
  let host = document.querySelector('.toasts');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toasts';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.innerHTML = `${icon(tone === 'bad' ? 'alert' : tone === 'info' ? 'info' : 'checkCircle')}<div>${esc(text)}</div>`;
  host.appendChild(el);
  setTimeout(() => el.remove(), tone === 'bad' ? 7000 : 4500);
}

function skeletonCards(n = 6) {
  return Array.from({ length: n }, () => '<div class="skeleton sk-card" aria-hidden="true"></div>').join('');
}
function skeletonLines(n = 4) {
  return `<div class="card" aria-busy="true">${Array.from({ length: n }, (_, i) =>
    `<div class="skeleton sk-line" style="width:${90 - i * 12}%"></div>`).join('')}</div>`;
}
function emptyState({ iconName = 'inbox', title, text = '', action = '' }) {
  return `<div class="empty"><div class="empty-icon">${icon(iconName, 'lg')}</div>
    <h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}
function errorState(message, retryId) {
  return `<div class="empty"><div class="empty-icon" style="color:var(--c-bad)">${icon('alert', 'lg')}</div>
    <h3>Bir sorun oluştu</h3><p>${esc(message)}</p>
    ${retryId ? `<button class="btn secondary" id="${retryId}">${icon('refresh', 'sm')} Tekrar dene</button>` : ''}</div>`;
}

/** Bir alanı yükleme, hata ve tekrar deneme ile doldurur */
async function loadInto(el, { skeleton = skeletonLines(), fetcher, render }) {
  el.innerHTML = skeleton;
  try {
    const data = await fetcher();
    el.innerHTML = render(data);
    return data;
  } catch (e) {
    if (e.status === 401) return null;
    const id = 'retry-' + Math.random().toString(36).slice(2, 8);
    el.innerHTML = errorState(e.message, id);
    document.getElementById(id).addEventListener('click', () => loadInto(el, { skeleton, fetcher, render }));
    return null;
  }
}

/** Düğmeyi işlem süresince kilitler */
async function busy(button, fn) {
  if (!button) return fn();
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try { return await fn(); } finally { button.disabled = false; button.removeAttribute('aria-busy'); }
}

// ---------------------------------------------------------------- UI: diyalog
/**
 * Form penceresi. Gönderilirse {alan: değer} döner, vazgeçilirse null.
 * validate(values) bir hata metni dönerse pencere kapanmaz.
 */
function askForm({ title, intro = '', body, submitText = 'Gönder', danger = false, validate }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.setAttribute('aria-labelledby', 'dlg-title');
    dlg.innerHTML = `
      <form method="dialog" novalidate>
        <div class="dialog-head">
          <div><h2 id="dlg-title" style="font-size:var(--fs-20)">${esc(title)}</h2>
            ${intro ? `<p class="muted" style="margin-top:6px;font-size:var(--fs-14)">${intro}</p>` : ''}</div>
          <button type="button" class="icon-btn" data-close aria-label="Kapat">${icon('x')}</button>
        </div>
        <div class="dialog-body">${body}<div class="dlg-error hidden"></div></div>
        <div class="dialog-foot">
          <button type="button" class="btn secondary" data-close>Vazgeç</button>
          <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${esc(submitText)}</button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    const form = dlg.querySelector('form');
    const errBox = dlg.querySelector('.dlg-error');
    let result = null;
    dlg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => dlg.close()));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const problem = (!form.checkValidity() && 'Lütfen zorunlu alanları doldurun.') || (validate && validate(values));
      if (problem) { showMsg(errBox, problem, 'bad'); return; }
      result = values;
      dlg.close();
    });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal();
    const first = dlg.querySelector('textarea, input, select');
    if (first) first.focus();
  });
}

async function confirmBox({ title, text, confirmText = 'Onayla', danger = false }) {
  const r = await askForm({ title, intro: esc(text), body: '', submitText: confirmText, danger });
  return r !== null;
}

// ---------------------------------------------------------------- Üst çubuk ve footer
async function renderChrome(user, active) {
  // Spotify tarzı çerçeve: solda kenar çubuğu, sağda yuvarlak içerik paneli
  const header = document.getElementById('topbar');
  const main = document.getElementById('main');
  const footer = document.getElementById('footer');
  let frame = document.querySelector('.frame');
  if (!frame) {
    frame = document.createElement('div');
    frame.className = 'frame';
    frame.innerHTML = `<aside class="sidebar" aria-label="Kenar çubuğu">
        <div class="sb-block sb-nav"></div>
        <div class="sb-block sb-lib"></div>
      </aside>
      <div class="panel"></div>`;
    document.body.prepend(frame);
    const panel = frame.querySelector('.panel');
    [header, main, footer].forEach(el => el && panel.appendChild(el));
  }
  const nav = frame.querySelector('.sb-nav');
  const lib = frame.querySelector('.sb-lib');
  const cur = (k) => (active === k ? 'aria-current="page"' : '');

  nav.innerHTML = `
    <a class="brand" href="index.html" aria-label="İST Kayıp Eşya ana sayfa">
      <span class="brand-mark">${icon('plane')}</span>
      <span>İST Kayıp Eşya<small>İstanbul Havalimanı</small></span>
    </a>
    <nav class="mainnav" aria-label="Ana menü">
      <a href="index.html" ${cur('home')}>${icon('search')}<span>Eşya ara</span></a>
      ${user ? `<a href="app.html" ${cur('app')}>${icon('grid')}<span>Panelim</span></a>` : ''}
      ${user && isStaff(user) ? `<a href="staff.html" ${cur('staff')}>${icon('shield')}<span>Personel</span></a>` : ''}
      ${!user ? `<a href="login.html" ${cur('login')}>${icon('user')}<span>Giriş yap</span></a>` : ''}
    </nav>`;

  // Kitaplık bloğu: panel sayfalarında bölüm menüsü, diğerlerinde kategoriler
  const sidenav = document.getElementById('sidenav');
  if (sidenav) {
    lib.innerHTML = '';
    lib.appendChild(sidenav);
    lib.classList.add('has-sections');
    const shell = document.querySelector('.shell');
    if (shell) shell.classList.add('solo');
  } else {
    lib.innerHTML = `<div class="lib-head">${icon('grid')}<span>Kategoriler</span></div>
      <div class="lib-list" id="libList">${'<div class="skeleton" style="height:56px;margin:4px 8px"></div>'.repeat(4)}</div>`;
    loadLookups().then(lk => {
      const now = new URLSearchParams(location.search).get('category');
      document.getElementById('libList').innerHTML = lk.parents.map((p, i) => {
        const kids = lk.childrenOf(p.id);
        const on = now && (now === p.name || kids.some(k => k.name === now));
        return `<a class="lib-row" href="index.html?category=${encodeURIComponent(p.name)}" ${on ? 'aria-current="page"' : ''}>
          <span class="lib-tile t${i % 8}">${icon(categoryIconName(p.name))}</span>
          <span><b>${esc(p.name)}</b><small>Kategori · ${kids.length ? kids.length + ' alt kategori' : 'tek grup'}</small></span></a>`;
      }).join('');
    }).catch(() => { document.getElementById('libList').innerHTML = ''; });
  }

  // Üst çubuk (panelin içinde, yapışkan)
  header.className = 'topbar';
  header.innerHTML = `
    <div class="tb-left">
      <a class="brand brand-mobile" href="index.html" aria-label="Ana sayfa"><span class="brand-mark">${icon('plane')}</span></a>
      <button type="button" class="round-btn" id="navBack" aria-label="Geri">${icon('chevronLeft')}</button>
      <button type="button" class="round-btn" id="navFwd" aria-label="İleri">${icon('chevronRight')}</button>
    </div>
    <div class="tb-right">
      ${user ? `
        <div class="bell">
          <button type="button" class="round-btn" id="bellBtn" aria-haspopup="true" aria-expanded="false" aria-label="Bildirimler">
            ${icon('bell')}<span class="dot hidden" id="bellDot"></span></button>
          <div class="popover hidden" id="bellPop" role="dialog" aria-label="Bildirimler"></div>
        </div>
        <div class="who" title="${esc(user.email || '')}">
          <span class="avatar">${esc((user.firstName || '?').charAt(0).toUpperCase())}</span>
          <span class="who-text"><b>${esc(user.firstName)}</b><small>${esc(roleLabel(user.role))}</small></span>
        </div>
        <button type="button" class="pill-btn ghost" id="logoutBtn">${icon('logout', 'sm')}<span>Çıkış</span></button>`
      : `
        <a class="text-link" href="login.html?mode=register">Hesap oluştur</a>
        <a class="pill-btn light" href="login.html">Giriş yap</a>`}
    </div>`;
  document.getElementById('navBack').addEventListener('click', () => history.back());
  document.getElementById('navFwd').addEventListener('click', () => history.forward());
  const lo = document.getElementById('logoutBtn');
  if (lo) lo.addEventListener('click', logout);
  if (user) setupBell();

  // Mobil alt sekme çubuğu
  let tabbar = document.querySelector('.tabbar');
  if (!tabbar) { tabbar = document.createElement('nav'); tabbar.className = 'tabbar'; tabbar.setAttribute('aria-label', 'Alt menü'); document.body.appendChild(tabbar); }
  tabbar.innerHTML = nav.querySelector('.mainnav').innerHTML;

  if (footer) {
    footer.className = 'footer';
    footer.innerHTML = `<div class="container">
      <span>İstanbul Havalimanı Kayıp Eşya Ofisi · Eşyanızı kimliğinizle ofisten teslim alabilirsiniz.</span>
      <span>VTYS dönem projesi · PostgreSQL + Spring Boot</span></div>`;
  }
}

// Zil: okunmamış sayısı + açılır liste
async function refreshBell() {
  const dot = document.getElementById('bellDot');
  if (!dot) return;
  try {
    const { unread } = await Api.get('/api/notifications/unread-count', { redirectOn401: false });
    dot.textContent = unread > 99 ? '99+' : unread;
    dot.classList.toggle('hidden', !unread);
    document.dispatchEvent(new CustomEvent('unread-changed', { detail: unread }));
  } catch { /* sayaç kritik değil */ }
}

function notifIcon(type) {
  return { MATCH_FOUND: 'spark', CLAIM_APPROVED: 'checkCircle', CLAIM_REJECTED: 'ban' }[type] || 'bell';
}
function notifLink(n) {
  if (n.type === 'MATCH_FOUND') return 'app.html#matches';
  if (n.claimId) return 'app.html#claims';
  return 'app.html#notifications';
}

function setupBell() {
  const btn = document.getElementById('bellBtn');
  const pop = document.getElementById('bellPop');
  const close = () => { pop.classList.add('hidden'); btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!pop.classList.contains('hidden')) { close(); return; }
    pop.classList.remove('hidden');
    btn.setAttribute('aria-expanded', 'true');
    pop.innerHTML = `<div class="popover-head"><b>Bildirimler</b></div><div style="padding:16px">${skeletonLines(2)}</div>`;
    try {
      const items = (await Api.get('/api/notifications')).slice(0, 8);
      pop.innerHTML = `
        <div class="popover-head"><b>Bildirimler</b>
          ${items.some(n => !n.read) ? '<button class="link-btn" id="bellReadAll" style="font-size:13px">Tümünü okundu yap</button>' : ''}</div>
        <div class="popover-list">${items.length ? items.map(n => `
          <a class="notif ${n.read ? '' : 'unread'}" href="${notifLink(n)}" data-id="${n.id}" data-read="${n.read}">
            <span class="n-icon">${icon(notifIcon(n.type), 'sm')}</span>
            <span class="n-body">${esc(n.message)}<span class="n-time" style="display:block">${fmtRelative(n.createdAt)}</span></span>
          </a>`).join('') : `<div style="padding:24px;text-align:center" class="muted">Henüz bildiriminiz yok.</div>`}</div>
        <div class="popover-foot"><a href="app.html#notifications">Tüm bildirimler</a></div>`;
      pop.querySelectorAll('.notif[data-read="false"]').forEach(a => a.addEventListener('click', () => {
        Api.post(`/api/notifications/${a.dataset.id}/read`).catch(() => {});
      }));
      const ra = document.getElementById('bellReadAll');
      if (ra) ra.addEventListener('click', async (ev) => {
        ev.preventDefault();
        await Api.post('/api/notifications/read-all');
        close();
        refreshBell();
      });
    } catch (err) {
      pop.innerHTML = `<div style="padding:16px">${alertBox(err.message, 'bad')}</div>`;
    }
  });
  document.addEventListener('click', (e) => { if (!pop.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  refreshBell();
}

// ---------------------------------------------------------------- Formlar: alan hataları
function setFieldError(input, message) {
  if (!input) return;
  const field = input.closest('.field') || input.parentElement;
  let el = field.querySelector('.field-error');
  if (!message) { if (el) el.remove(); input.removeAttribute('aria-invalid'); return; }
  if (!el) {
    el = document.createElement('div');
    el.className = 'field-error';
    el.id = (input.id || input.name || 'f') + '-err';
    field.appendChild(el);
  }
  el.innerHTML = `${icon('alert', 'sm')}<span>${esc(message)}</span>`;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', el.id);
}
function showFieldErrors(form, fieldErrors) {
  form.querySelectorAll('.field-error').forEach(e => e.remove());
  form.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  if (!fieldErrors) return;
  for (const [name, message] of Object.entries(fieldErrors)) {
    const input = form.querySelector(`[name="${name}"]`);
    setFieldError(input && input.type === 'hidden' ? (input.closest('.field').querySelector('input:not([type=hidden]), button, select') || input) : input, message);
  }
}

/** Kural dışı bir şey yazılınca alanın altında kısa süreli uyarı */
function flashFieldError(anchor, text) {
  const host = anchor.closest('.field') || anchor.parentElement;
  let box = host.querySelector('.field-flash');
  if (!box) {
    box = document.createElement('div');
    box.className = 'field-flash';
    box.setAttribute('role', 'status');
    host.appendChild(box);
  }
  box.innerHTML = `${icon('alert', 'sm')}<span>${esc(text)}</span>`;
  box.classList.remove('hidden');
  clearTimeout(box._timer);
  box._timer = setTimeout(() => box.classList.add('hidden'), 3500);
}

// ---------------------------------------------------------------- Kayıt formu alan kuralları (RegisterRequest ile birebir)
const EMAIL_DOMAINS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com'];
const EMAIL_LOCAL_MAX = 25;
const EMAIL_REGEX = /^[a-z0-9._-]{1,25}@(gmail|hotmail|outlook|yahoo|icloud)\.com$/;

function setupEmailInput(input) {
  input.addEventListener('input', (e) => {
    const inserting = !e.inputType || e.inputType.startsWith('insert');
    const raw = input.value.toLowerCase();
    const v = raw.replace(/[^a-z0-9._@-]/g, '');
    let warning = v !== raw
      ? 'E-postada sadece harf, rakam, nokta (.), alt çizgi (_) ve tire (-) kullanılabilir. Türkçe karakter kullanılamaz.' : '';
    const at = v.indexOf('@');
    const rawLocal = (at === -1 ? v : v.slice(0, at)).replace(/@/g, '');
    if (rawLocal.length > EMAIL_LOCAL_MAX) warning = `@ işaretinden önce en fazla ${EMAIL_LOCAL_MAX} karakter yazılabilir.`;
    const local = rawLocal.slice(0, EMAIL_LOCAL_MAX);
    let hasAt = at !== -1 && local.length > 0;
    if (at === 0) warning = 'Önce @ işaretinden önceki kısmı yazın.';
    let domain = hasAt ? v.slice(at + 1).replace(/[^a-z.]/g, '') : '';
    if (!hasAt && inserting && local.length === EMAIL_LOCAL_MAX) hasAt = true;
    if (domain) {
      const typed = domain;
      while (domain && !EMAIL_DOMAINS.some(d => d.startsWith(domain))) domain = domain.slice(0, -1);
      if (domain !== typed) warning = 'Sadece gmail, hotmail, outlook, yahoo veya icloud (.com) adresleri kabul edilir.';
      const options = EMAIL_DOMAINS.filter(d => d.startsWith(domain));
      if (inserting && domain && options.length === 1) domain = options[0];
    }
    input.value = local + (hasAt ? '@' + domain : '');
    if (warning && inserting) flashFieldError(input, warning);
  });
}

function setupNameInput(input, warning = 'Lütfen isminizi girin. Sadece harf kullanılabilir.') {
  input.addEventListener('input', () => {
    const cleaned = input.value.replace(/[^\p{L} ]/gu, '').replace(/ {2,}/g, ' ');
    if (cleaned !== input.value.replace(/ {2,}/g, ' ')) flashFieldError(input, warning);
    input.value = cleaned;
  });
}

const PHONE_COUNTRIES = [
  { flag: '🇹🇷', name: 'Türkiye', dial: '+90', mask: '### ### ## ##', first: '5' },
  { flag: '🇦🇿', name: 'Azerbaycan', dial: '+994', mask: '## ### ## ##', first: '' },
  { flag: '🇩🇪', name: 'Almanya', dial: '+49', mask: '### ########', first: '1' },
  { flag: '🇬🇧', name: 'Birleşik Krallık', dial: '+44', mask: '#### ######', first: '7' },
  { flag: '🇺🇸', name: 'ABD', dial: '+1', mask: '(###) ###-####', first: '' },
  { flag: '🇫🇷', name: 'Fransa', dial: '+33', mask: '# ## ## ## ##', first: '67' },
  { flag: '🇳🇱', name: 'Hollanda', dial: '+31', mask: '# ########', first: '6' },
  { flag: '🇷🇺', name: 'Rusya', dial: '+7', mask: '### ###-##-##', first: '9' },
  { flag: '🇸🇦', name: 'Suudi Arabistan', dial: '+966', mask: '## ### ####', first: '5' },
  { flag: '🇦🇪', name: 'BAE', dial: '+971', mask: '## ### ####', first: '5' },
];

/** Ülke kodu + maskeli numara. Tam numara gizli `name` alanına "+90 532 123 45 67" olarak yazılır. */
function setupPhoneInput(container, name = 'phone') {
  container.classList.add('phone-row');
  container.innerHTML = `
    <select aria-label="Ülke kodu">${PHONE_COUNTRIES.map((c, i) =>
      `<option value="${i}">${c.flag} ${c.dial} ${esc(c.name)}</option>`).join('')}</select>
    <input type="tel" inputmode="numeric" autocomplete="tel-national" aria-label="Telefon numarası">
    <input type="hidden" name="${esc(name)}">`;
  const select = container.querySelector('select');
  const input = container.querySelector('input[type=tel]');
  const hidden = container.querySelector('input[type=hidden]');
  const country = () => PHONE_COUNTRIES[Number(select.value)];
  const slots = () => (country().mask.match(/#/g) || []).length;
  const format = (digits) => {
    let out = '', i = 0;
    for (const ch of country().mask) { if (i >= digits.length) break; out += ch === '#' ? digits[i++] : ch; }
    return out;
  };
  function update(e) {
    const c = country();
    const typed = !e || !e.inputType || e.inputType.startsWith('insert');
    let warning = '';
    if (/[^0-9 ()+-]/.test(input.value)) warning = 'Lütfen sadece rakam girin.';
    let digits = input.value.replace(/\D/g, '');
    if (c.first) {
      const before = digits;
      while (digits && !c.first.includes(digits[0])) digits = digits.slice(1);
      if (digits !== before && !warning) warning = `${c.name} cep numaraları ${c.first.split('').join(' veya ')} ile başlar (ülke kodu ${c.dial} ayrıca eklenir).`;
    }
    if (digits.length > slots() && !warning) warning = `${c.name} numaraları ${slots()} hanelidir.`;
    digits = digits.slice(0, slots());
    if (warning && typed) flashFieldError(container, warning);
    input.value = format(digits);
    input.placeholder = c.mask.replace(/#/g, '_');
    if (c.first) input.placeholder = c.first[0] + input.placeholder.slice(1);
    hidden.value = digits.length === slots() ? `${c.dial} ${input.value}` : '';
  }
  input.addEventListener('input', update);
  select.addEventListener('change', () => { input.value = ''; update(); input.focus(); });
  update();
  return { isEmpty: () => input.value.replace(/\D/g, '').length === 0, isComplete: () => hidden.value !== '' };
}

// ---------------------------------------------------------------- Seçiciler
/**
 * Hiyerarşik kategori seçici. Üst kategoriler okla açılır.
 *   byName = true  -> değer kategori adı, üst kategori "Tümü" ile seçilebilir (arama)
 *   byName = false -> değer kategori id'si, sadece alt kategoriler (kayıt formları)
 */
function createCategoryPicker(container, lk, { name, byName = false, placeholder, onChange } = {}) {
  const ph = placeholder || (byName ? 'Tüm kategoriler' : 'Kategori seçin');
  const valueOf = (c) => (byName ? c.name : c.id);
  const item = (value, label, text, parentName) =>
    `<div class="picker-item" role="option" tabindex="-1" data-value="${esc(value)}" data-label="${esc(label)}" data-parent="${esc(parentName)}">
      ${text}</div>`;
  let menu = byName ? item('', ph, esc(ph), '') : '';
  for (const p of lk.parents) {
    const kids = lk.childrenOf(p.id);
    const ic = icon(categoryIconName(p.name), 'sm');
    if (kids.length === 0) { menu += item(valueOf(p), p.name, `${ic} ${esc(p.name)}`, p.name); continue; }
    menu += `<div class="picker-group">
      <div class="picker-parent" role="button" tabindex="-1" aria-expanded="false">${ic} ${esc(p.name)} <span class="chev">${icon('chevron', 'sm')}</span></div>
      <div class="picker-children hidden">
        ${byName ? item(p.name, `${p.name} (tümü)`, 'Tümü', p.name) : ''}
        ${kids.map(k => item(valueOf(k), k.name, esc(k.name), p.name)).join('')}
      </div></div>`;
  }
  container.classList.add('picker');
  container.innerHTML = `
    <input type="hidden" name="${esc(name)}" value="">
    <button type="button" class="picker-btn" data-empty="true" aria-haspopup="listbox" aria-expanded="false">
      <span class="picker-label">${esc(ph)}</span>${icon('chevron', 'sm')}</button>
    <div class="picker-menu hidden" role="listbox">${menu}</div>`;
  const hidden = container.querySelector('input');
  const btn = container.querySelector('.picker-btn');
  const label = container.querySelector('.picker-label');
  const menuEl = container.querySelector('.picker-menu');
  const open = (v) => { menuEl.classList.toggle('hidden', !v); btn.setAttribute('aria-expanded', String(v)); };

  btn.addEventListener('click', () => open(menuEl.classList.contains('hidden')));
  container.querySelectorAll('.picker-parent').forEach(el => el.addEventListener('click', () => {
    const closed = el.nextElementSibling.classList.toggle('hidden');
    el.setAttribute('aria-expanded', String(!closed));
  }));
  const choose = (el, silent) => {
    hidden.value = el ? el.dataset.value : '';
    label.textContent = el ? el.dataset.label : ph;
    btn.dataset.empty = String(!el || !el.dataset.value);
    container.querySelectorAll('.picker-item[aria-selected]').forEach(s => s.removeAttribute('aria-selected'));
    if (el) {
      el.setAttribute('aria-selected', 'true');
      const kids = el.closest('.picker-children');
      if (kids) { kids.classList.remove('hidden'); kids.previousElementSibling.setAttribute('aria-expanded', 'true'); }
    }
    open(false);
    if (!silent && onChange) onChange(hidden.value, el ? el.dataset.parent : '');
  };
  container.querySelectorAll('.picker-item').forEach(el => {
    el.addEventListener('click', () => choose(el));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(el); } });
  });
  document.addEventListener('click', (e) => { if (!container.contains(e.target)) open(false); });
  container.addEventListener('keydown', (e) => { if (e.key === 'Escape') { open(false); btn.focus(); } });
  const form = container.closest('form');
  if (form) form.addEventListener('reset', () => setTimeout(() => choose(null, true), 0));

  return {
    set(value, silent = true) {
      const el = [...container.querySelectorAll('.picker-item')].find(i => i.dataset.value === String(value ?? ''));
      choose(el && el.dataset.value ? el : null, silent);
    },
    get value() { return hidden.value; },
    get label() { return label.textContent; },
    focus() { btn.focus(); },
  };
}

/** Konum seçimi: üst seviyeye göre gruplanmış, tam yolu gösteren <select> seçenekleri */
function locationOptions(lk, placeholder = 'Konum seçin') {
  const roots = lk.locations.filter(l => !l.parentId);
  let html = `<option value="">${esc(placeholder)}</option>`;
  for (const r of roots) {
    const inside = lk.locations.filter(l => l.path === r.path || l.path.startsWith(r.path + ' › '));
    html += `<optgroup label="${esc(r.name)}">${inside.map(l =>
      `<option value="${l.id}">${esc(l.path === r.path ? r.name + ' (genel)' : l.path.slice(r.path.length + 3))}</option>`).join('')}</optgroup>`;
  }
  return html;
}

function colorOptions(lk, { byName = false, placeholder = 'Renk (isteğe bağlı)' } = {}) {
  return `<option value="">${esc(placeholder)}</option>` +
    lk.colors.map(c => `<option value="${byName ? esc(c.name) : c.id}">${esc(c.name)}</option>`).join('');
}

/** Puan dökümü çubukları (V5 ağırlıkları) */
const SCORE_PARTS = [
  ['category', 'Kategori', 25], ['location', 'Konum', 20], ['color', 'Renk', 15],
  ['brand', 'Marka', 15], ['date', 'Tarih', 15], ['description', 'Açıklama', 10],
];
function scoreBars(b) {
  return `<div class="bars">${SCORE_PARTS.map(([k, label, max]) => {
    const v = Number((b && b[k]) || 0);
    return `<div class="bar-row"><span>${label}</span><div class="bar"><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div><span>${+v.toFixed(1)}/${max}</span></div>`;
  }).join('')}</div>`;
}
function scoreRing(score) {
  const v = Math.round(Number(score) || 0);
  return `<div class="score-ring" style="--v:${v}" role="img" aria-label="Uyum puanı ${v} / 100"><span>${v}</span></div>`;
}

/** Sayfa hatası: başlangıçta bir şey çökerse kullanıcıya göster */
function fatal(e) {
  const main = document.querySelector('main');
  if (main && e && e.status !== 401) main.innerHTML = `<div class="container page">${errorState(e.message || String(e))}</div>`;
  console.error(e);
}


// ---------------------------------------------------------------- Fotoğraflar
// API: GET/POST /api/{lost|found}-reports/{id}/photos, GET/DELETE /api/photos/{id}
const PHOTO_MAX = 4;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const photoUrl = (id) => `/api/photos/${id}`;
const photosApi = (kind, id) => `/api/${kind}-reports/${id}/photos`;

/**
 * Fotoğraf seçici (yüklemeden önce önizleme). kind/id verilmez; form gönderilince
 * uploadPhotos(kind, reportId, picker.files()) ile yüklenir.
 */
function createPhotoPicker(container, { max = PHOTO_MAX, hint = '' } = {}) {
  let files = [];
  let limit = max;
  container.innerHTML = `
    <div class="photo-picker">
      <div class="pp-grid"></div>
      <input type="file" accept="image/jpeg,image/png" multiple hidden>
      <span class="hint">JPG veya PNG · en fazla 5 MB · en çok <b class="pp-max">${max}</b> fotoğraf${hint ? ' · ' + hint : ''}</span>
    </div>`;
  const grid = container.querySelector('.pp-grid');
  const input = container.querySelector('input[type=file]');
  const render = () => {
    grid.innerHTML = files.map((f, i) => `<div class="pp-thumb"><img src="${f.url}" alt="Seçilen fotoğraf ${i + 1}">
        <button type="button" class="pp-remove" data-i="${i}" aria-label="Fotoğrafı kaldır">${icon('x', 'sm')}</button></div>`).join('') +
      (files.length < limit ? `<button type="button" class="pp-add">${icon('camera')}<span>Fotoğraf ekle</span></button>` : '');
    const add = grid.querySelector('.pp-add');
    if (add) add.addEventListener('click', () => input.click());
    grid.querySelectorAll('.pp-remove').forEach(b => b.addEventListener('click', () => {
      URL.revokeObjectURL(files[b.dataset.i].url);
      files.splice(Number(b.dataset.i), 1);
      render();
    }));
  };
  input.addEventListener('change', () => {
    const problems = [];
    for (const file of input.files) {
      if (files.length >= limit) { problems.push(`En çok ${limit} fotoğraf ekleyebilirsiniz.`); break; }
      if (!['image/jpeg', 'image/png'].includes(file.type)) { problems.push(`"${file.name}" JPG veya PNG değil.`); continue; }
      if (file.size > PHOTO_MAX_BYTES) { problems.push(`"${file.name}" 5 MB'tan büyük.`); continue; }
      files.push({ file, url: URL.createObjectURL(file) });
    }
    input.value = '';
    if (problems.length) toast(problems.join(' '), 'bad');
    render();
  });
  render();
  return {
    files: () => files.map(f => f.file),
    setLimit(n) { limit = Math.max(0, n); container.querySelector('.pp-max').textContent = limit; files = files.slice(0, limit); render(); },
    clear() { files.forEach(f => URL.revokeObjectURL(f.url)); files = []; render(); },
  };
}

/** Seçilen fotoğrafları bildirime yükler; hata olursa bildirimi bozmadan uyarı verir */
async function uploadPhotos(kind, reportId, files) {
  if (!files || !files.length) return [];
  try {
    return await Api.upload(photosApi(kind, reportId), files);
  } catch (e) {
    toast(`Bildirim kaydedildi ama fotoğraflar yüklenemedi: ${e.message}`, 'bad');
    return [];
  }
}

/** Sonradan doldurulacak küçük fotoğraf şeridi */
function photoStrip(kind, reportId, { label = '' } = {}) {
  return `<div class="pstrip" data-pkind="${kind}" data-pid="${reportId}" data-plabel="${esc(label)}"></div>`;
}

/** Sayfadaki tüm .pstrip alanlarının fotoğraflarını getirir */
function hydratePhotoStrips(root = document) {
  root.querySelectorAll('.pstrip:not([data-done])').forEach(async (el) => {
    el.dataset.done = '1';
    try {
      const list = await Api.get(photosApi(el.dataset.pkind, el.dataset.pid), { redirectOn401: false });
      if (!list.length) { el.remove(); return; }
      const urls = list.map(p => p.url);
      el.innerHTML = list.map((p, i) => `<button type="button" class="pstrip-thumb" data-i="${i}" aria-label="Fotoğrafı büyüt">
        <img src="${p.url}" alt="${esc(el.dataset.plabel || 'Eşya fotoğrafı')} ${i + 1}" loading="lazy"></button>`).join('');
      el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => openLightbox(urls, Number(b.dataset.i))));
    } catch { el.remove(); }
  });
}

/** Fotoğrafı tam ekran gösterir */
function openLightbox(urls, index = 0) {
  const dlg = document.createElement('dialog');
  dlg.className = 'lightbox';
  dlg.setAttribute('aria-label', 'Fotoğraf');
  dlg.innerHTML = `<img alt="Eşya fotoğrafı">
    <button type="button" class="round-btn lb-close" aria-label="Kapat">${icon('x')}</button>
    ${urls.length > 1 ? `<button type="button" class="round-btn lb-prev" aria-label="Önceki">${icon('chevronLeft')}</button>
    <button type="button" class="round-btn lb-next" aria-label="Sonraki">${icon('chevronRight')}</button>
    <span class="lb-count"></span>` : ''}`;
  document.body.appendChild(dlg);
  const img = dlg.querySelector('img');
  const show = () => {
    img.src = urls[index];
    const c = dlg.querySelector('.lb-count');
    if (c) c.textContent = `${index + 1} / ${urls.length}`;
  };
  const step = (d) => { index = (index + d + urls.length) % urls.length; show(); };
  dlg.querySelector('.lb-close').addEventListener('click', () => dlg.close());
  dlg.querySelector('.lb-prev')?.addEventListener('click', () => step(-1));
  dlg.querySelector('.lb-next')?.addEventListener('click', () => step(1));
  dlg.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  show();
  dlg.showModal();
}

/** Bir bildirimin fotoğraflarını görme, ekleme ve silme penceresi */
async function managePhotos(kind, reportId, title, { onChange } = {}) {
  const dlg = document.createElement('dialog');
  dlg.setAttribute('aria-labelledby', 'mp-title');
  dlg.innerHTML = `
    <div class="dialog-head">
      <div><h2 id="mp-title" style="font-size:var(--fs-20)">Fotoğraflar</h2>
        <p class="muted" style="margin-top:6px;font-size:var(--fs-14)">${esc(title)}</p></div>
      <button type="button" class="icon-btn" data-close aria-label="Kapat">${icon('x')}</button>
    </div>
    <div class="dialog-body">
      <div class="mp-current"><div class="skeleton" style="height:96px"></div></div>
      <div class="mp-picker"></div>
      <div class="mp-msg hidden"></div>
    </div>
    <div class="dialog-foot">
      <button type="button" class="btn secondary" data-close>Kapat</button>
      <button type="button" class="btn primary mp-upload">${icon('camera', 'sm')} Yükle</button>
    </div>`;
  document.body.appendChild(dlg);
  dlg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => dlg.close()));
  dlg.addEventListener('close', () => dlg.remove());
  const current = dlg.querySelector('.mp-current');
  const msg = dlg.querySelector('.mp-msg');
  const picker = createPhotoPicker(dlg.querySelector('.mp-picker'));

  const load = async () => {
    try {
      const list = await Api.get(photosApi(kind, reportId));
      picker.setLimit(PHOTO_MAX - list.length);
      current.innerHTML = list.length ? `<div class="pp-grid">${list.map((p, i) => `<div class="pp-thumb">
          <button type="button" class="pp-view" data-i="${i}" aria-label="Büyüt"><img src="${p.url}" alt="Fotoğraf ${i + 1}"></button>
          <button type="button" class="pp-remove" data-del="${p.id}" aria-label="Fotoğrafı sil">${icon('trash', 'sm')}</button></div>`).join('')}</div>`
        : '<p class="muted" style="font-size:var(--fs-14)">Henüz fotoğraf yok.</p>';
      current.querySelectorAll('.pp-view').forEach(b => b.addEventListener('click', () => openLightbox(list.map(p => p.url), Number(b.dataset.i))));
      current.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        try {
          await Api.del(photoUrl(b.dataset.del));
          toast('Fotoğraf silindi.');
          onChange && onChange();
          load();
        } catch (e) { showMsg(msg, e.message, 'bad'); }
      }));
    } catch (e) { current.innerHTML = alertBox(e.message, 'bad'); }
  };
  dlg.querySelector('.mp-upload').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    hideMsg(msg);
    const files = picker.files();
    if (!files.length) { showMsg(msg, 'Önce fotoğraf seçin.', 'bad'); return; }
    try {
      await Api.upload(photosApi(kind, reportId), files);
      picker.clear();
      toast(files.length > 1 ? `${files.length} fotoğraf yüklendi.` : 'Fotoğraf yüklendi.');
      onChange && onChange();
      load();
    } catch (err) { showMsg(msg, err.message, 'bad'); }
  }));
  dlg.showModal();
  load();
}
