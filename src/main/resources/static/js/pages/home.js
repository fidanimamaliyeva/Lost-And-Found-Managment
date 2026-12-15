// Ana sayfa (index.html): hero + arama, kategoriye göre göz atma, sonuçlar
// API: GET /api/lookups, GET /api/found-items (category zorunlu)
// Filtre durumu URL'de tutulur: ?category=&q=&color=&location=&from=&page=

const PAGE_SIZE = 12;
const form = document.getElementById('searchForm');
const msg = document.getElementById('searchMsg');
const grid = document.getElementById('resultGrid');
let lk = null;
let picker = null;

async function init() {
  const user = await getCurrentUser();
  renderChrome(user, 'home');

  // Tabela piktogramları
  document.getElementById('pictSearch').innerHTML = icon('search');
  document.getElementById('pictReport').innerHTML = icon('file');
  document.getElementById('pictId').innerHTML = icon('idcard');
  ['arr1', 'arr2', 'arr3'].forEach(id => { document.getElementById(id).innerHTML = icon('arrow'); });
  document.getElementById('qSearch').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('q').focus(); document.getElementById('searchForm').scrollIntoView({ behavior: 'smooth', block: 'center' }); });

  lk = await loadLookups();
  picker = createCategoryPicker(document.getElementById('categoryPicker'), lk, {
    name: 'category', byName: true,
    onChange: (value) => { if (value) search(0); },
  });
  form.color.innerHTML = colorOptions(lk, { byName: true, placeholder: 'Tüm renkler' });
  form.from.max = todayInput();
  renderCategoryGrid();

  form.addEventListener('submit', (e) => { e.preventDefault(); search(0); });
  document.getElementById('clearBtn').addEventListener('click', () => {
    form.reset();
    history.pushState(null, '', 'index.html');
    showBrowse();
  });
  window.addEventListener('popstate', applyUrl);
  applyUrl();
}

// ---------------------------------------------------------------- Kategori kartları
function renderCategoryGrid() {
  const el = document.getElementById('catGrid');
  el.innerHTML = lk.parents.map(p => {
    const kids = lk.childrenOf(p.id);
    const sub = kids.length ? kids.slice(0, 3).map(k => k.name).join(', ') + (kids.length > 3 ? ` +${kids.length - 3}` : '') : 'Bu kategorideki eşyalar';
    return `
      <div class="cat" data-open="false">
        <button type="button" class="cat-btn" data-parent="${esc(p.name)}" data-kids="${kids.length}" aria-expanded="false">
          <span class="item-icon">${icon(categoryIconName(p.name))}</span>
          <span><b>${esc(p.name)}</b><small>${esc(sub)}</small></span>
          ${kids.length ? `<span class="chev">${icon('chevron', 'sm')}</span>` : ''}
        </button>
        ${kids.length ? `<div class="chips hidden">
          <button type="button" class="chip all" data-value="${esc(p.name)}">Tümü</button>
          ${kids.map(k => `<button type="button" class="chip" data-value="${esc(k.name)}">${esc(k.name)}</button>`).join('')}
        </div>` : ''}
      </div>`;
  }).join('');

  el.querySelectorAll('.cat-btn').forEach(btn => btn.addEventListener('click', () => {
    if (btn.dataset.kids === '0') { choose(btn.dataset.parent); return; }
    const card = btn.closest('.cat');
    const opening = card.dataset.open !== 'true';
    el.querySelectorAll('.cat[data-open="true"]').forEach(c => toggle(c, false));
    toggle(card, opening);
  }));
  el.querySelectorAll('.chip').forEach(ch => ch.addEventListener('click', () => choose(ch.dataset.value)));
}

function toggle(card, open) {
  card.dataset.open = String(open);
  card.querySelector('.cat-btn').setAttribute('aria-expanded', String(open));
  const chips = card.querySelector('.chips');
  if (chips) chips.classList.toggle('hidden', !open);
}

function choose(categoryName) {
  picker.set(categoryName);
  search(0);
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------------------------------------------------------------- Arama
function currentParams(page) {
  const params = new URLSearchParams();
  for (const [k, v] of new FormData(form)) if (v) params.set(k, v.trim ? v.trim() : v);
  if (page) params.set('page', page);
  return params;
}

async function search(page = 0, { push = true } = {}) {
  hideMsg(msg);
  const params = currentParams(page);
  if (!params.get('category')) {
    showMsg(msg, 'Aramak için bir kategori seçin. Aşağıdaki kartlardan da seçebilirsiniz.', 'info');
    picker.focus();
    showBrowse();
    return;
  }
  if (push) history.pushState(null, '', 'index.html?' + params.toString());

  document.getElementById('browse').classList.add('hidden');
  document.getElementById('results').classList.remove('hidden');
  renderCrumb(params.get('category'));
  document.getElementById('summary').textContent = 'Aranıyor…';
  grid.innerHTML = skeletonCards(6);
  document.getElementById('pager').innerHTML = '';

  const apiParams = new URLSearchParams(params);
  apiParams.set('size', PAGE_SIZE);
  apiParams.set('page', page);
  try {
    const data = await Api.get('/api/found-items?' + apiParams.toString());
    document.getElementById('summary').textContent =
      data.totalItems ? `${fmtNum(data.totalItems)} eşya bulundu` : 'Sonuç yok';
    renderItems(data.items, params);
    renderPager(data);
  } catch (e) {
    grid.innerHTML = errorState(e.message, 'retrySearch');
    document.getElementById('retrySearch').addEventListener('click', () => search(page, { push: false }));
  }
}

function renderCrumb(categoryName) {
  const cat = lk.categoryByName(categoryName);
  const parent = cat ? lk.parentOf(cat) : null;
  const label = !cat ? categoryName : (cat.parentId ? `${parent.name} › ${cat.name}` : `${cat.name} (tümü)`);
  document.getElementById('crumb').innerHTML =
    `<span class="item-icon">${icon(categoryIconName(parent ? parent.name : categoryName))}</span>${esc(label)}`;
}

function renderItems(items, params) {
  if (!items.length) {
    grid.innerHTML = emptyState({
      iconName: 'search',
      title: 'Bu filtrelere uyan eşya yok',
      text: 'Filtreleri gevşetmeyi deneyin. Eşyanızı bulamadıysanız kayıp bildirimi oluşturun; bulunduğu anda sistem sizi haberdar eder.',
      action: `<a class="btn" href="app.html#report">Kayıp bildir</a>`,
    });
    return;
  }
  const back = encodeURIComponent('index.html?' + params.toString());
  grid.innerHTML = items.map(it => `
    <a class="item-card" href="item.html?id=${it.id}&back=${back}">
      <div class="item-head">
        <span class="item-icon${it.coverPhotoId ? ' has-photo' : ''}">${it.coverPhotoId
          ? `<img src="${photoUrl(it.coverPhotoId)}" alt="${esc(it.title)}" loading="lazy">`
          : icon(categoryIconName(it.parentCategory))}</span>
        <div style="min-width:0">
          <h3>${esc(it.title)}</h3>
          <div class="item-sub">${esc(it.parentCategory)} › ${esc(it.category)}</div>
        </div>
      </div>
      <div class="meta-list">
        ${it.color || it.brand ? `<div>${it.color ? colorSwatch(it.color) : icon('tag', 'sm')}<span>${esc([it.color, it.brand].filter(Boolean).join(' · '))}</span></div>` : ''}
        <div>${icon('pin', 'sm')}<span>${esc(it.foundLocation)}</span></div>
      </div>
      <div class="item-foot">
        <span class="muted">${icon('calendar', 'sm')} ${fmtDate(it.foundDate)}</span>
        ${badge(it.status)}
      </div>
    </a>`).join('');
}

function renderPager(data) {
  const el = document.getElementById('pager');
  if (data.totalPages <= 1) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <button class="btn secondary sm" id="prevPage" ${data.page === 0 ? 'disabled' : ''}>${icon('back', 'sm')} Önceki</button>
    <span>Sayfa ${data.page + 1} / ${fmtNum(data.totalPages)}</span>
    <button class="btn secondary sm" id="nextPage" ${data.page + 1 >= data.totalPages ? 'disabled' : ''}>Sonraki ${icon('arrow', 'sm')}</button>`;
  document.getElementById('prevPage').addEventListener('click', () => { search(data.page - 1); scrollTo({ top: 0, behavior: 'smooth' }); });
  document.getElementById('nextPage').addEventListener('click', () => { search(data.page + 1); scrollTo({ top: 0, behavior: 'smooth' }); });
}

function showBrowse() {
  document.getElementById('results').classList.add('hidden');
  document.getElementById('browse').classList.remove('hidden');
}

/** URL'deki filtreleri forma uygular (paylaşılan link, geri tuşu) */
function applyUrl() {
  const p = new URLSearchParams(location.search);
  form.q.value = p.get('q') || '';
  form.color.value = p.get('color') || '';
  form.location.value = p.get('location') || '';
  form.from.value = p.get('from') || '';
  picker.set(p.get('category') || '');
  if (p.get('category')) search(Number(p.get('page') || 0), { push: false });
  else showBrowse();
}

init().catch(fatal);
