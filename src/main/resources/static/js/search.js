// Herkese açık arama sayfası (index.html)
// 1. adım: kategori kartları  ->  2. adım: o kategorideki bulunan eşyalar
// API: GET /api/found-items?category=...&q=&color=&location=&from=&page=&size=
//      (category zorunlu; backend kategorisiz aramayı 400 ile reddeder)

const PAGE_SIZE = 12;
let currentPage = 0;
let totalPages = 0;
let user = null;
let picker = null; // üstteki açılır kategori menüsü

const form = document.getElementById('searchForm');
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const msg = document.getElementById('msg');

const ICONS = {
  'Anahtar': '🔑',
  'Cüzdan ve Kart': '👛',
  'Elektronik': '📱',
  'Giyim ve Aksesuar': '🧥',
  'Kimlik ve Belge': '🪪',
  'Çanta ve Bavul': '🧳',
  'Takı ve Saat': '⌚',
  'Diğer': '📦',
};

async function init() {
  user = await getCurrentUser();
  renderTopbar(user, 'search');

  const lk = await loadLookups();
  picker = createCategoryPicker(document.getElementById('category'), lk, { name: 'category', byName: true });
  document.getElementById('color').innerHTML = colorOptions(lk, true, 'Tüm renkler');
  document.getElementById('from').max = toLocalInput(new Date()).slice(0, 10); // gelecek seçilemesin
  renderCategoryGrid(lk);

  form.addEventListener('submit', (e) => { e.preventDefault(); totalPages = 0; search(0, true); });
  document.getElementById('resetBtn').addEventListener('click', showCategories);
  document.getElementById('backToCategories').addEventListener('click', () => { form.reset(); showCategories(); });
  document.getElementById('prevBtn').addEventListener('click', () => search(currentPage - 1));
  document.getElementById('nextBtn').addEventListener('click', () => search(currentPage + 1));
}

// ---------------------------------------------------------------- Kategori kartları
function renderCategoryGrid(lk) {
  const grid = document.getElementById('categoryGrid');
  grid.innerHTML = lk.parents.map(p => {
    const kids = lk.childrenOf(p.id);
    const chips = kids.length === 0 ? '' : `
      <div class="chips hidden">
        <button type="button" class="chip" data-value="${esc(p.name)}">Tümü</button>
        ${kids.map(k => `<button type="button" class="chip" data-value="${esc(k.name)}">${esc(k.name)}</button>`).join('')}
      </div>`;
    return `
      <div class="cat-card" data-parent="${esc(p.name)}" data-has-kids="${kids.length > 0}">
        <div class="icon">${ICONS[p.name] || '📦'}</div>
        <h3>${esc(p.name)} <span class="arrow">${kids.length ? '▸' : ''}</span></h3>
        <div class="meta">${kids.length ? kids.map(k => esc(k.name)).slice(0, 3).join(', ') + (kids.length > 3 ? '…' : '') : 'Bu kategorideki eşyalar'}</div>
        ${chips}
      </div>`;
  }).join('');

  grid.querySelectorAll('.cat-card').forEach(card => card.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) {
      chooseCategory(chip.dataset.value);
      return;
    }
    if (card.dataset.hasKids !== 'true') {
      chooseCategory(card.dataset.parent);
      return;
    }
    // Alt kategorileri aç/kapat (aynı anda tek kart açık)
    const opening = !card.classList.contains('open');
    grid.querySelectorAll('.cat-card.open').forEach(c => toggleCard(c, false));
    toggleCard(card, opening);
  }));
}

function toggleCard(card, open) {
  card.classList.toggle('open', open);
  const chips = card.querySelector('.chips');
  if (chips) chips.classList.toggle('hidden', !open);
  const arrow = card.querySelector('.arrow');
  if (arrow && arrow.textContent) arrow.textContent = open ? '▾' : '▸';
}

/** Karttan seçilen kategori üstteki menüye yazılır ve arama yapılır */
function chooseCategory(value) {
  picker.set(value);
  totalPages = 0;
  search(0);
  window.scrollTo({ top: document.getElementById('msg').offsetTop - 20, behavior: 'smooth' });
}

function showCategories() {
  hideMsg(msg);
  results.innerHTML = '';
  document.getElementById('resultStep').classList.add('hidden');
  document.getElementById('categoryStep').classList.remove('hidden');
}

// ---------------------------------------------------------------- Arama
async function search(page, fromButton = false) {
  if (page < 0 || (totalPages && page >= totalPages)) return;
  hideMsg(msg);

  const params = new URLSearchParams();
  for (const [key, value] of new FormData(form)) {
    if (value) params.set(key, value);
  }

  // Kategori seçilmeden eşya listelenmez (backend de reddeder)
  if (!params.get('category')) {
    showCategories();
    if (fromButton) showMsg(msg, 'Aramak için bir kategori seçin: yukarıdaki menüden ya da aşağıdaki kartlardan.', 'info');
    return;
  }

  params.set('page', page);
  params.set('size', PAGE_SIZE);

  try {
    const data = await Api.get('/api/found-items?' + params.toString());
    currentPage = data.page;
    totalPages = data.totalPages;
    document.getElementById('chosenCategory').textContent = picker.label;
    document.getElementById('categoryStep').classList.add('hidden');
    document.getElementById('resultStep').classList.remove('hidden');
    summary.textContent = `${data.totalItems.toLocaleString('tr-TR')} eşya bulundu.`;
    document.getElementById('pageInfo').textContent =
      data.totalPages ? `Sayfa ${data.page + 1} / ${data.totalPages}` : '';
    document.getElementById('prevBtn').disabled = data.page === 0;
    document.getElementById('nextBtn').disabled = data.page + 1 >= data.totalPages;
    renderItems(data.items);
  } catch (e) {
    showMsg(msg, e.message, 'error');
  }
}

function renderItems(items) {
  if (items.length === 0) {
    results.innerHTML = `<div class="empty card" style="grid-column:1/-1">Bu filtrelere uyan eşya bulunamadı.
      <a href="app.html">Kayıp bildirimi</a> oluşturursanız, eşyanız bulunduğunda sistem sizi otomatik olarak haberdar eder.</div>`;
    return;
  }
  results.innerHTML = items.map(item => `
    <article class="item-card">
      <h3>${esc(item.title)}</h3>
      <p class="meta">${badge(item.status)}</p>
      <p class="meta"><b>Kategori:</b> ${esc(item.parentCategory)} › ${esc(item.category)}</p>
      <p class="meta"><b>Renk:</b> ${esc(item.color || '—')} · <b>Marka:</b> ${esc(item.brand || '—')}</p>
      <p class="meta"><b>Bulunduğu yer:</b> ${esc(item.foundLocation)}</p>
      <p class="meta"><b>Tarih:</b> ${fmtDate(item.foundDate)}</p>
      ${item.description ? `<p class="meta">${esc(item.description)}</p>` : ''}
      <div class="actions">
        ${item.status === 'IN_STORAGE' || item.status === 'CLAIM_PENDING'
          ? `<button class="btn small" data-claim="${item.id}" data-title="${esc(item.title)}">Bu benim</button>`
          : ''}
      </div>
    </article>`).join('');

  results.querySelectorAll('[data-claim]').forEach(btn =>
    btn.addEventListener('click', () => claim(Number(btn.dataset.claim), btn.dataset.title)));
}

// Doğrudan bulunan eşya üzerinden talep (eşleşme olmadan)
async function claim(foundReportId, title) {
  if (!user) {
    location.href = 'login.html';
    return;
  }
  const values = await askForm(`"${title}" için talep`, `
    <p class="hint">Personel, yazdıklarınızı eşyanın yalnızca kendisinin bildiği ayrıntılarıyla karşılaştıracak.
      Eşyaya dair ayırt edici bilgiler verin (içindekiler, iz, çizik, yazı vb.).</p>
    <div class="field">
      <label>Sahiplik açıklaması (en az 10 karakter)</label>
      <textarea name="proofText" required minlength="10"></textarea>
    </div>`, 'Talep aç');
  if (!values) return;

  try {
    await Api.post('/api/claims', { foundReportId, proofText: values.proofText });
    showMsg(msg, 'Talebiniz alındı. Durumunu "Panelim > Taleplerim" bölümünden takip edebilirsiniz.', 'ok');
    search(currentPage);
  } catch (e) {
    showMsg(msg, e.message, 'error');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

init().catch(e => showMsg(msg, e.message, 'error'));
