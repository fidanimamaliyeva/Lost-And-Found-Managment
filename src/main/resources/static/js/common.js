// Ortak yardımcılar: API çağrıları, oturum, üst menü, sabit listeler, biçimlendirme.
// Bütün sayfalar bu dosyayı kullanır.

// ---------------------------------------------------------------- API
const Api = {
  async request(method, url, body) {
    const options = { method, headers: {}, credentials: 'same-origin' };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const res = await fetch(url, options);
    if (res.status === 204) return null;

    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!res.ok) {
      // Backend'in ortak hata biçimi: { status, message, fieldErrors, ... }
      const err = new Error((data && data.message) || `İstek başarısız (HTTP ${res.status})`);
      err.status = res.status;
      err.fieldErrors = data && data.fieldErrors;
      throw err;
    }
    return data;
  },
  get(url) { return this.request('GET', url); },
  post(url, body) { return this.request('POST', url, body); },
};

// ---------------------------------------------------------------- Oturum
async function getCurrentUser() {
  try {
    return await Api.get('/api/auth/me');
  } catch (e) {
    if (e.status === 401) return null;
    throw e;
  }
}

function isStaff(user) {
  return user && (user.role === 'STAFF' || user.role === 'ADMIN');
}

/** Giriş zorunlu sayfalar için: giriş yoksa login sayfasına gönderir */
async function requireUser({ staff = false } = {}) {
  const user = await getCurrentUser();
  if (!user) {
    location.href = 'login.html';
    return null;
  }
  if (staff && !isStaff(user)) {
    location.href = 'app.html';
    return null;
  }
  return user;
}

async function logout() {
  try { await Api.post('/api/auth/logout'); } catch { /* zaten çıkılmış olabilir */ }
  location.href = 'index.html';
}

// ---------------------------------------------------------------- Üst menü
function renderTopbar(user, active) {
  const links = [`<a href="index.html" class="${active === 'search' ? 'active' : ''}">Eşya Ara</a>`];
  if (user) {
    links.push(`<a href="app.html" class="${active === 'app' ? 'active' : ''}">Panelim</a>`);
    if (isStaff(user)) {
      links.push(`<a href="staff.html" class="${active === 'staff' ? 'active' : ''}">Personel</a>`);
    }
    links.push(`<span class="who">${esc(user.firstName)} ${esc(user.lastName)} · ${esc(roleLabel(user.role))}</span>`);
    links.push(`<button type="button" id="logoutBtn">Çıkış</button>`);
  } else {
    links.push(`<a href="login.html" class="${active === 'login' ? 'active' : ''}">Giriş / Kayıt</a>`);
  }

  const bar = document.getElementById('topbar');
  bar.innerHTML = `
    <a class="brand" href="index.html">İST <span>Kayıp Eşya</span></a>
    <nav class="nav">${links.join('')}</nav>`;
  const btn = document.getElementById('logoutBtn');
  if (btn) btn.addEventListener('click', logout);
}

// ---------------------------------------------------------------- Sabit listeler
let lookupsCache = null;

/** /api/lookups -> kategori, renk ve konumlar + form seçenekleri */
async function loadLookups() {
  if (lookupsCache) return lookupsCache;
  const data = await Api.get('/api/lookups');

  // Konumların tam yolu: "İç Hatlar Terminali > Gidiş Katı > Check-in Salonu"
  const byId = new Map(data.locations.map(l => [l.id, l]));
  const pathOf = (id) => {
    const parts = [];
    let cur = byId.get(id);
    let guard = 0;
    while (cur && guard++ < 10) {
      parts.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
    return parts.join(' > ');
  };
  const locations = data.locations
    .map(l => ({ ...l, path: pathOf(l.id) }))
    .sort((a, b) => a.path.localeCompare(b.path, 'tr'));

  // Kategoriler: üst kategoriler başlık, alt kategoriler seçenek
  const parents = data.categories.filter(c => !c.parentId);
  const childrenOf = (pid) => data.categories.filter(c => c.parentId === pid);

  lookupsCache = { categories: data.categories, colors: data.colors, locations, parents, childrenOf };
  return lookupsCache;
}

/** Kayıt formları için: değer = id */
function categoryOptionsById(lk, placeholder = 'Kategori seçin') {
  let html = `<option value="">${placeholder}</option>`;
  for (const p of lk.parents) {
    const kids = lk.childrenOf(p.id);
    if (kids.length === 0) {
      html += `<option value="${p.id}">${esc(p.name)}</option>`;
    } else {
      html += `<optgroup label="${esc(p.name)}">` +
        kids.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('') +
        `</optgroup>`;
    }
  }
  return html;
}

/** Arama filtresi için: değer = ad (arama API'si adlarla süzer) */
function categoryOptionsByName(lk) {
  let html = `<option value="">Tüm kategoriler</option>`;
  for (const p of lk.parents) {
    html += `<option value="${esc(p.name)}">${esc(p.name)} (tümü)</option>`;
    for (const k of lk.childrenOf(p.id)) {
      html += `<option value="${esc(k.name)}">&nbsp;&nbsp;&nbsp;${esc(k.name)}</option>`;
    }
  }
  return html;
}

/**
 * Açılır kategori menüsü: üst kategoriler okla gösterilir, tıklanınca alt kategoriler açılır.
 * Seçilen değer, formda `name` adlı gizli alana yazılır (FormData ile okunur).
 *   byName = true  -> değer kategori adı (arama filtresi; üst kategori "Tümü" ile seçilebilir)
 *   byName = false -> değer kategori id'si (kayıt formları; sadece alt kategoriler seçilir)
 */
function createCategoryPicker(container, lk, { name, byName = false, placeholder } = {}) {
  const ph = placeholder || (byName ? 'Tüm kategoriler' : 'Kategori seçin');
  const valueOf = (c) => (byName ? c.name : c.id);
  const item = (value, label, text) =>
    `<div class="picker-item" data-value="${esc(value)}" data-label="${esc(label)}">${esc(text)}</div>`;

  let menu = byName ? item('', ph, ph) : '';
  for (const p of lk.parents) {
    const kids = lk.childrenOf(p.id);
    if (kids.length === 0) {
      menu += item(valueOf(p), p.name, p.name);
      continue;
    }
    menu += `
      <div class="picker-group">
        <div class="picker-parent"><span class="arrow">▸</span>${esc(p.name)}</div>
        <div class="picker-children hidden">
          ${byName ? item(p.name, `${p.name} (tümü)`, 'Tümü') : ''}
          ${kids.map(k => item(valueOf(k), k.name, k.name)).join('')}
        </div>
      </div>`;
  }

  container.classList.add('picker');
  container.innerHTML = `
    <input type="hidden" name="${esc(name)}" value="">
    <button type="button" class="picker-btn"><span class="picker-label">${esc(ph)}</span><span>▾</span></button>
    <div class="picker-menu hidden">${menu}</div>`;

  const hidden = container.querySelector('input');
  const label = container.querySelector('.picker-label');
  const menuEl = container.querySelector('.picker-menu');

  container.querySelector('.picker-btn').addEventListener('click', () => menuEl.classList.toggle('hidden'));

  // Üst kategoriye tıklayınca altındakileri aç/kapat
  container.querySelectorAll('.picker-parent').forEach(el => el.addEventListener('click', () => {
    const closed = el.nextElementSibling.classList.toggle('hidden');
    el.querySelector('.arrow').textContent = closed ? '▸' : '▾';
  }));

  const choose = (el) => {
    hidden.value = el ? el.dataset.value : '';
    label.textContent = el ? el.dataset.label : ph;
    container.querySelectorAll('.picker-item.selected').forEach(s => s.classList.remove('selected'));
    if (el) el.classList.add('selected');
    menuEl.classList.add('hidden');
  };
  container.querySelectorAll('.picker-item').forEach(el => el.addEventListener('click', () => choose(el)));

  // Menünün dışına tıklanınca kapansın
  document.addEventListener('click', (e) => {
    if (!container.contains(e.target)) menuEl.classList.add('hidden');
  });

  // Form temizlenince seçim de sıfırlansın
  const form = container.closest('form');
  if (form) {
    form.addEventListener('reset', () => setTimeout(() => choose(null), 0));
  }

  // Dışarıdan değer atamak için (ör. kategori kartına tıklanınca)
  return {
    set(value) {
      const el = [...container.querySelectorAll('.picker-item')].find(i => i.dataset.value === String(value));
      choose(el || null);
    },
    get label() { return label.textContent; },
  };
}

function colorOptions(lk, byName = false, placeholder = 'Renk (isteğe bağlı)') {
  return `<option value="">${placeholder}</option>` +
    lk.colors.map(c => `<option value="${byName ? esc(c.name) : c.id}">${esc(c.name)}</option>`).join('');
}

function locationOptions(lk, placeholder = 'Konum seçin') {
  return `<option value="">${placeholder}</option>` +
    lk.locations.map(l => `<option value="${l.id}">${esc(l.path)}</option>`).join('');
}

// ---------------------------------------------------------------- Biçimlendirme
function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
}

function fmtDate(iso) {
  if (!iso) return '—';
  // "2026-12-14" gibi saatsiz tarihler yerel gün olarak gösterilsin
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T00:00:00') : new Date(iso);
  return d.toLocaleDateString('tr-TR', { dateStyle: 'medium' });
}

/** <input type="datetime-local"> değeri -> ISO (UTC) */
function localToIso(value) {
  return value ? new Date(value).toISOString() : null;
}

/** Date -> <input type="datetime-local"> değeri */
function toLocalInput(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const STATUS = {
  OPEN: ['Açık', 'blue'],
  RESOLVED: ['Çözüldü', 'green'],
  CANCELLED: ['İptal edildi', ''],
  EXPIRED: ['Süresi doldu', ''],
  IN_STORAGE: ['Depoda', 'blue'],
  CLAIM_PENDING: ['Talep var', 'orange'],
  HANDED_OVER: ['Teslim edildi', 'green'],
  DISPOSED: ['İmha edildi', ''],
  PENDING: ['Bekliyor', 'orange'],
  APPROVED: ['Onaylandı', 'green'],
  REJECTED: ['Reddedildi', 'red'],
  SUGGESTED: ['Önerildi', 'blue'],
  CONFIRMED: ['Talep edildi', 'green'],
  DISMISSED: ['Reddedildi', ''],
  HIGH: ['Yüksek', 'green'],
  MEDIUM: ['Orta', 'orange'],
  LOW: ['Düşük', ''],
};

function badge(status) {
  const [label, color] = STATUS[status] || [status, ''];
  return `<span class="badge ${color}">${esc(label)}</span>`;
}

function roleLabel(role) {
  return { USER: 'Yolcu', STAFF: 'Personel', ADMIN: 'Yönetici' }[role] || role;
}

// ---------------------------------------------------------------- Mesajlar
function showMsg(el, text, type = 'info') {
  el.className = `msg ${type}`;
  el.textContent = text;
  el.classList.remove('hidden');
}

function hideMsg(el) {
  el.classList.add('hidden');
}

/** Formdaki alan hatalarını ilgili alanın altına yazar (backend fieldErrors) */
function showFieldErrors(form, fieldErrors) {
  form.querySelectorAll('.field-error').forEach(e => e.remove());
  if (!fieldErrors) return;
  for (const [name, message] of Object.entries(fieldErrors)) {
    const input = form.querySelector(`[name="${name}"]`);
    if (input) {
      const div = document.createElement('div');
      div.className = 'field-error';
      div.textContent = message;
      input.insertAdjacentElement('afterend', div);
    }
  }
}

// ---------------------------------------------------------------- Diyalog
/**
 * Basit form penceresi. Gönderilirse alan değerlerini {ad: değer} olarak döner, vazgeçilirse null.
 * Örnek: await askForm('Talep aç', '<textarea name="proof"></textarea>', 'Gönder')
 */
function askForm(title, bodyHtml, submitText = 'Gönder') {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `
      <form method="dialog">
        <h2>${esc(title)}</h2>
        ${bodyHtml}
        <div class="actions">
          <button class="btn" value="ok">${esc(submitText)}</button>
          <button class="btn secondary" value="cancel" formnovalidate>Vazgeç</button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => {
      const ok = dlg.returnValue === 'ok';
      const values = ok ? Object.fromEntries(new FormData(dlg.querySelector('form'))) : null;
      dlg.remove();
      resolve(values);
    });
    dlg.showModal();
  });
}

// ---------------------------------------------------------------- Kayıt formu alan kuralları
const EMAIL_DOMAINS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com'];
const EMAIL_LOCAL_MAX = 25;
const EMAIL_REGEX = /^[a-z0-9._-]{1,25}@(gmail|hotmail|outlook|yahoo|icloud)\.com$/;

/** Kurala uymayan bir şey yazılınca alanın altında kısa süreli uyarı gösterir */
function flashFieldError(anchor, text) {
  let box = anchor.nextElementSibling;
  if (!box || !box.classList.contains('field-flash')) {
    box = document.createElement('div');
    box.className = 'field-flash';
    anchor.insertAdjacentElement('afterend', box);
  }
  box.textContent = text;
  box.classList.remove('hidden');
  clearTimeout(box._timer);
  box._timer = setTimeout(() => box.classList.add('hidden'), 3500);
}

/**
 * E-posta: @ öncesi en fazla 25 karakter (harf, rakam . _ -), 25'e ulaşınca @ kendiliğinden eklenir.
 * @ sonrası sadece izin verilen uzantılar yazılabilir; tek seçenek kalınca tamamlanır (g -> gmail.com).
 */
function setupEmailInput(input) {
  input.addEventListener('input', (e) => {
    const inserting = !e.inputType || e.inputType.startsWith('insert');
    const raw = input.value.toLowerCase();
    let v = raw.replace(/[^a-z0-9._@-]/g, '');
    let warning = v !== raw
      ? 'E-postada sadece harf, rakam, nokta (.), alt çizgi (_) ve tire (-) kullanılabilir. Türkçe karakter kullanılamaz.'
      : '';

    const at = v.indexOf('@');
    const rawLocal = (at === -1 ? v : v.slice(0, at)).replace(/@/g, '');
    if (rawLocal.length > EMAIL_LOCAL_MAX) warning = `@ işaretinden önce en fazla ${EMAIL_LOCAL_MAX} karakter yazılabilir.`;
    const local = rawLocal.slice(0, EMAIL_LOCAL_MAX);
    let hasAt = at !== -1 && local.length > 0;
    if (at === 0) warning = 'Önce @ işaretinden önceki kısmı yazın.';
    let domain = hasAt ? v.slice(at + 1).replace(/[^a-z.]/g, '') : '';

    // 25 karaktere ulaşıldıysa @ kendiliğinden gelsin
    if (!hasAt && inserting && local.length === EMAIL_LOCAL_MAX) hasAt = true;

    if (domain) {
      // Listede olmayan bir harf yazıldıysa kabul etme
      const typed = domain;
      while (domain && !EMAIL_DOMAINS.some(d => d.startsWith(domain))) domain = domain.slice(0, -1);
      if (domain !== typed) warning = 'Sadece gmail, hotmail, outlook, yahoo veya icloud (.com) adresleri kabul edilir.';
      // Tek seçenek kaldıysa tamamla (silerken tamamlama yapma)
      const options = EMAIL_DOMAINS.filter(d => d.startsWith(domain));
      if (inserting && domain && options.length === 1) domain = options[0];
    }

    input.value = local + (hasAt ? '@' + domain : '');
    if (warning && inserting) flashFieldError(input, warning);
  });
}

/** Ad / soyad: sadece harf (Türkçe dahil) ve boşluk */
function setupNameInput(input, warning = 'Lütfen isminizi girin. Sadece harf kullanılabilir.') {
  input.addEventListener('input', () => {
    const cleaned = input.value.replace(/[^\p{L} ]/gu, '').replace(/ {2,}/g, ' ');
    if (cleaned !== input.value.replace(/ {2,}/g, ' ')) flashFieldError(input, warning);
    input.value = cleaned;
  });
}

// # = rakam. first = numaranın ilk rakamı için izin verilenler (boşsa serbest)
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

/**
 * Telefon: ülke seçilir, numara o ülkenin biçimine göre şekillenir.
 * Tam numara "+90 532 123 45 67" biçiminde `name` adlı gizli alana yazılır (eksikse boş kalır).
 * Dönen nesne: { isComplete(), isEmpty() }
 */
function setupPhoneInput(container, name = 'phone') {
  container.classList.add('phone-row');
  container.innerHTML = `
    <select aria-label="Ülke kodu">${PHONE_COUNTRIES.map((c, i) =>
      `<option value="${i}">${c.flag} ${c.dial} ${esc(c.name)}</option>`).join('')}</select>
    <input type="tel" inputmode="numeric" autocomplete="tel-national">
    <input type="hidden" name="${esc(name)}">`;
  const select = container.querySelector('select');
  const input = container.querySelector('input[type=tel]');
  const hidden = container.querySelector('input[type=hidden]');

  const country = () => PHONE_COUNTRIES[Number(select.value)];
  const slots = () => (country().mask.match(/#/g) || []).length;

  function format(digits) {
    const mask = country().mask;
    let out = '';
    let i = 0;
    for (const ch of mask) {
      if (i >= digits.length) break;
      if (ch === '#') out += digits[i++];
      else out += ch;
    }
    return out;
  }

  function update(e) {
    const c = country();
    const typed = !e || !e.inputType || e.inputType.startsWith('insert');
    let warning = '';
    if (/[^0-9 ()+-]/.test(input.value)) warning = 'Lütfen sadece rakam girin.';
    let digits = input.value.replace(/\D/g, '');
    if (c.first) {
      const before = digits;
      while (digits && !c.first.includes(digits[0])) digits = digits.slice(1);
      if (digits !== before && !warning) {
        warning = `${c.name} cep numaraları ${c.first.split('').join(' veya ')} ile başlar (ülke kodu ${c.dial} ayrıca eklenir).`;
      }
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

  return {
    isEmpty: () => input.value.replace(/\D/g, '').length === 0,
    isComplete: () => hidden.value !== '',
  };
}
