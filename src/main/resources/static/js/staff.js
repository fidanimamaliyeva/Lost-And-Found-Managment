// Personel paneli (staff.html)
// API: /api/staff/stats/*, /api/staff/claims, /api/found-reports

const msg = document.getElementById('msg');
const foundForm = document.getElementById('foundForm');

const METHODS = [
  ['ID_CARD', 'Kimlik kartı'],
  ['PROOF_OF_PURCHASE', 'Satın alma belgesi'],
  ['SECRET_DETAILS', 'Gizli ayrıntıların doğrulanması'],
  ['OTHER', 'Diğer'],
];

// ---------------------------------------------------------------- Başlangıç
async function init() {
  const user = await requireUser({ staff: true });
  if (!user) return;
  renderTopbar(user, 'staff');

  const lk = await loadLookups();
  createCategoryPicker(document.getElementById('categoryPicker'), lk, { name: 'categoryId' });
  foundForm.colorId.innerHTML = colorOptions(lk);
  foundForm.locationId.innerHTML = locationOptions(lk);
  foundForm.storageLocationId.innerHTML = locationOptions(lk, 'Saklama yeri (isteğe bağlı)');
  foundForm.foundAt.value = toLocalInput(new Date());
  foundForm.foundAt.max = toLocalInput(new Date()); // gelecek seçilemesin

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => openTab(t.dataset.tab)));
  document.getElementById('claimFilter').addEventListener('change', loadClaims);
  document.getElementById('minScore').addEventListener('change', loadSuggestions);

  const start = location.hash.replace('#', '') || 'dashboard';
  openTab(start);
}

let activeTab = 'dashboard';

function reloadActiveTab() {
  const loaders = { dashboard: loadDashboard, suggestions: loadSuggestions, claims: loadClaims, mine: loadMine };
  return loaders[activeTab] ? loaders[activeTab]() : Promise.resolve();
}

function openTab(name) {
  activeTab = name;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('[data-panel]').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== name));
  history.replaceState(null, '', '#' + name);
  hideMsg(msg);
  const loaders = { dashboard: loadDashboard, suggestions: loadSuggestions, claims: loadClaims, mine: loadMine };
  if (loaders[name]) loaders[name]().catch(e => showMsg(msg, e.message, 'error'));
}

// ---------------------------------------------------------------- Genel durum
async function loadDashboard() {
  const [d, categories, locations, monthly] = await Promise.all([
    Api.get('/api/staff/stats/dashboard'),
    Api.get('/api/staff/stats/categories'),
    Api.get('/api/staff/stats/locations?limit=10'),
    Api.get('/api/staff/stats/monthly'),
  ]);

  const cards = [
    ['Açık kayıp bildirimi', d.openLost],
    ['Depodaki eşya', d.inStorage],
    ['Bekleyen talep', d.pendingClaims],
    ['Önerilen eşleşme', d.openMatches],
    ['Toplam teslim', d.totalHandovers],
    ['Ort. teslim süresi', d.avgHoursToHandover == null ? '—' : `${d.avgHoursToHandover} sa`],
    ['Toplam kayıp', d.totalLost],
    ['Toplam bulunan', d.totalFound],
  ];
  document.getElementById('statCards').innerHTML = cards.map(([l, v]) =>
    `<div class="stat"><div class="v">${typeof v === 'number' ? v.toLocaleString('tr-TR') : esc(v)}</div><div class="l">${l}</div></div>`).join('');

  // Aylık grafik: kayıp ve bulunan yan yana çubuklar
  const max = Math.max(1, ...monthly.map(m => Math.max(m.lostCount, m.foundCount)));
  document.getElementById('monthlyChart').innerHTML = `
    <div class="chart">
      ${monthly.map(m => `
        <div class="col" title="${m.month}: ${m.lostCount} kayıp, ${m.foundCount} bulunan, ${m.handoverCount} teslim">
          <i class="lost" style="height:${(m.lostCount / max) * 100}%"></i>
          <i class="found" style="height:${(m.foundCount / max) * 100}%"></i>
        </div>`).join('')}
    </div>
    <div class="chart-labels">${monthly.map(m => `<span>${esc(m.month.slice(5))}.${esc(m.month.slice(2, 4))}</span>`).join('')}</div>
    <div class="legend"><i class="lost" style="background:var(--accent)"></i>Kayıp <i style="background:var(--navy-2)"></i>Bulunan</div>`;

  document.getElementById('categoryRows').innerHTML = categories.map(c => `
    <tr><td>${esc(c.category)}</td><td>${c.lostCount}</td><td>${c.foundCount}</td><td>${c.handedOverCount}</td><td>%${c.returnRatePct ?? 0}</td></tr>`).join('');

  document.getElementById('locationRows').innerHTML = locations.map(l => `
    <tr><td>${l.lostRank}</td><td>${esc(l.location)}</td><td>${l.lostCount}</td><td>${l.foundCount}</td></tr>`).join('');
}


// ---------------------------------------------------------------- Ortak kart parçaları
const SCORE_PARTS = [
  ['category', 'Kategori', 25], ['location', 'Konum', 20], ['color', 'Renk', 15],
  ['brand', 'Marka', 15], ['date', 'Tarih', 15], ['description', 'Açıklama', 10],
];

function scoreBars(breakdown) {
  return SCORE_PARTS.map(([key, label, max]) => {
    const v = Number(breakdown[key] || 0);
    return `<div class="bar-row"><span>${label}</span><div class="bar"><i style="width:${(v / max) * 100}%"></i></div><span>${v}/${max}</span></div>`;
  }).join('');
}

const describe = (...parts) => parts.filter(Boolean).map(esc).join(' · ');

/** Yolcunun sahiplik talebi kartı (eşleşmeli ya da eşleşmesiz) */
function claimCard(c) {
  let actions = '';
  if (c.status === 'PENDING') {
    actions = `<button class="btn ok small" data-approve="${c.id}">Onayla</button>
               <button class="btn bad small" data-reject="${c.id}">Reddet</button>`;
  } else if (c.status === 'APPROVED' && c.foundStatus !== 'HANDED_OVER') {
    actions = `<button class="btn small" data-handover="${c.id}">Teslim et</button>`;
  }
  const matchInfo = c.matchId
    ? `<span class="badge green">Eşleşme #${c.matchId} · ${Math.round(c.matchScore)}/100</span>`
    : `<span class="badge orange">Eşleşme yok</span>`;
  return `
    <article class="card">
      <div style="display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap">
        <div>
          <h2 style="margin:0">Talep #${c.id} – ${esc(c.foundTitle)}</h2>
          <p class="meta">${describe(c.claimantName, c.claimantEmail, c.claimantPhone)}</p>
        </div>
        <div>${badge(c.status)} ${badge(c.foundStatus)} ${matchInfo}</div>
      </div>
      <div class="compare" style="margin-top:12px">
        <div>
          <h4>Yolcunun açıklaması</h4>
          <div>${esc(c.proofText)}</div>
          ${c.lostTitle ? `<p class="meta" style="margin-top:8px"><b>Kayıp bildirimi:</b> ${esc(c.lostTitle)}${c.lostDescription ? ' – ' + esc(c.lostDescription) : ''}</p>` : ''}
          ${c.lostSecretDetails ? `<p class="meta"><b>Yolcunun gizli ayrıntısı:</b> ${esc(c.lostSecretDetails)}</p>` : ''}
        </div>
        <div class="secret">
          <h4>Eşyanın gizli ayrıntısı</h4>
          <div>${esc(c.foundSecretDetails || '(girilmemiş)')}</div>
          <p class="meta" style="margin-top:8px"><b>Bulunduğu yer:</b> ${esc(c.foundLocation)}</p>
          ${c.storageLocation ? `<p class="meta"><b>Saklama:</b> ${esc(c.storageLocation)}</p>` : ''}
        </div>
      </div>
      ${c.rejectReason ? `<p class="meta"><b>Red gerekçesi:</b> ${esc(c.rejectReason)}</p>` : ''}
      <p class="meta">Açılış: ${fmtDateTime(c.createdAt)}${c.reviewedAt ? ' · İnceleme: ' + fmtDateTime(c.reviewedAt) : ''}</p>
      ${actions ? `<div class="actions">${actions}</div>` : ''}
    </article>`;
}

/** Sistemin önerdiği eşleşme kartı */
function suggestionCard(m) {
  return `
    <article class="card">
      <div class="match">
        <div class="score-box">
          <div class="score">${Math.round(m.score)}<small>/100</small></div>
          <div style="margin-top:6px">${badge(m.level)}</div>
          <div class="meta" style="margin-top:6px">Eşleşme #${m.matchId}</div>
        </div>
        <div>
          <div class="compare">
            <div>
              <h4>Yolcunun kayıp bildirimi</h4>
              <b>${esc(m.lostTitle)}</b>
              <p class="meta">${describe(m.lostCategory, m.lostColor, m.lostBrand)}</p>
              ${m.lostDescription ? `<p class="meta">${esc(m.lostDescription)}</p>` : ''}
              <p class="meta"><b>Nerede:</b> ${esc(m.lostLocation)}</p>
              <p class="meta"><b>Ne zaman:</b> ${fmtDateTime(m.lostFrom)} – ${fmtDateTime(m.lostTo)}</p>
              <p class="meta"><b>Yolcu:</b> ${describe(m.ownerName, m.ownerEmail, m.ownerPhone)}</p>
            </div>
            <div>
              <h4>Depodaki eşya</h4>
              <b>${esc(m.foundTitle)}</b>
              <p class="meta">${describe(m.foundCategory, m.foundColor, m.foundBrand)}</p>
              ${m.foundDescription ? `<p class="meta">${esc(m.foundDescription)}</p>` : ''}
              <p class="meta"><b>Bulunduğu yer:</b> ${esc(m.foundLocation)}</p>
              <p class="meta"><b>Bulunma:</b> ${fmtDateTime(m.foundAt)}</p>
              ${m.storageLocation ? `<p class="meta"><b>Saklama:</b> ${esc(m.storageLocation)}</p>` : ''}
            </div>
          </div>
          <div class="compare" style="margin-top:10px">
            <div class="secret"><h4>Yolcunun gizli ayrıntısı</h4>${esc(m.lostSecretDetails || '(girilmemiş)')}</div>
            <div class="secret"><h4>Eşyanın gizli ayrıntısı</h4>${esc(m.foundSecretDetails || '(girilmemiş)')}</div>
          </div>
          <div class="bars">${scoreBars(m.breakdown)}</div>
          <div class="actions">
            <button class="btn ok small" data-confirm="${m.matchId}">Eşleşme doğru, onayla</button>
            <button class="btn secondary small" data-dismiss="${m.matchId}">Eşleşmiyor</button>
          </div>
        </div>
      </div>
    </article>`;
}

/** Kartlardaki düğmelere görevlerini bağlar */
function bindActions(root) {
  root.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', () => approve(b.dataset.approve)));
  root.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', () => reject(b.dataset.reject)));
  root.querySelectorAll('[data-handover]').forEach(b => b.addEventListener('click', () => handover(b.dataset.handover)));
  root.querySelectorAll('[data-confirm]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm(`Eşleşme #${b.dataset.confirm} onaylansın mı? Yolcuya "eşyanızı teslim alabilirsiniz" bildirimi gidecek.`)) return;
    await runAction(async () => {
      const res = await Api.post(`/api/staff/matches/${b.dataset.confirm}/confirm`);
      return `Eşleşme onaylandı: talep #${res.claimId} açıldı ve onaylandı, yolcuya bildirim gitti. Yolcu gelince "Talepler > Onaylanan" bölümünden teslim edin.`;
    });
  }));
  root.querySelectorAll('[data-dismiss]').forEach(b => b.addEventListener('click', () =>
    runAction(() => Api.post(`/api/staff/matches/${b.dataset.dismiss}/dismiss`), 'Öneri kaldırıldı.')));
}

const section = (title, hint, body) => `
  <h2 style="margin-top:8px">${title}</h2>
  ${hint ? `<p class="subtitle" style="margin-bottom:12px">${hint}</p>` : ''}
  ${body}`;

// ---------------------------------------------------------------- Eşleşme önerileri
async function loadSuggestions() {
  const min = document.getElementById('minScore').value;
  const [claimed, suggested] = await Promise.all([
    Api.get('/api/staff/claims?status=PENDING&matched=true'),
    Api.get(`/api/staff/matches?minScore=${min}`),
  ]);
  setCount('suggestCount', claimed.length + suggested.length);

  const list = document.getElementById('suggestionList');
  list.innerHTML =
    section(`Yolcunun talep ettiği eşleşmeler (${claimed.length})`,
      'Yolcu, sistemin önerdiği eşleşmeyi görüp "bu benim" dedi. Açıklamasını eşyanın gizli ayrıntısıyla karşılaştırın.',
      claimed.length ? claimed.map(claimCard).join('') : `<div class="card empty">Bekleyen talep yok.</div>`) +
    section(`Sistemin önerdiği eşleşmeler (${suggested.length})`,
      'Henüz kimse talep etmedi. Doğruysa onaylayın; yolcuya teslim bildirimi gider.',
      suggested.length ? suggested.map(suggestionCard).join('') : `<div class="card empty">İncelenecek öneri yok.</div>`);
  bindActions(list);
}

// ---------------------------------------------------------------- Talepler
async function loadClaims() {
  const status = document.getElementById('claimFilter').value;
  const list = document.getElementById('claimList');

  if (status === 'PENDING') {
    // Eşleşmesi olmayanlar: aramadan doğrudan açılan talepler + eşleşen eşyası olmayan kayıp bildirimleri
    const [claims, unmatched] = await Promise.all([
      Api.get('/api/staff/claims?status=PENDING&matched=false'),
      Api.get('/api/staff/matches/unmatched-lost?limit=30'),
    ]);
    setCount('pendingCount', claims.length);

    const lostRows = unmatched.items.map(l => `
      <tr>
        <td><b>${esc(l.title)}</b><div class="meta">${describe(l.category, l.color, l.brand)}</div></td>
        <td>${esc(l.location)}</td>
        <td>${fmtDateTime(l.lostFrom)}<br>${fmtDateTime(l.lostTo)}</td>
        <td>${describe(l.ownerName, l.ownerEmail)}</td>
        <td><span class="badge orange">Eşleşen eşya yok</span></td>
      </tr>`).join('');

    list.innerHTML =
      section(`Sahiplik talepleri – eşleşme yok (${claims.length})`,
        'Yolcu, aramadan doğrudan bir eşyayı talep etti; sistemde buna ait bir eşleşme yok. Açıklamayı dikkatle kontrol edin.',
        claims.length ? claims.map(claimCard).join('') : `<div class="card empty">Bekleyen talep yok.</div>`) +
      section(`Kayıp bildirimleri – eşleşen eşya yok (${unmatched.total.toLocaleString('tr-TR')})`,
        'Bu bildirimlere benzeyen bir eşya depoda henüz yok. Yeni bir eşya girildiğinde sistem otomatik karşılaştırır; eşleşme çıkarsa "Eşleşme Önerileri"ne düşer.' +
          (unmatched.total > unmatched.items.length ? ` En yeni ${unmatched.items.length} tanesi gösteriliyor.` : ''),
        unmatched.items.length
          ? `<div class="table-wrap"><table><thead><tr><th>Eşya</th><th>Konum</th><th>Zaman</th><th>Yolcu</th><th></th></tr></thead><tbody>${lostRows}</tbody></table></div>`
          : `<div class="card empty">Eşleşmesi olmayan kayıp bildirimi yok.</div>`);
  } else {
    const claims = await Api.get('/api/staff/claims' + (status ? `?status=${status}` : ''));
    list.innerHTML = claims.length ? claims.map(claimCard).join('') : `<div class="card empty">Bu durumda talep yok.</div>`;
  }
  bindActions(list);
}

function setCount(id, n) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = n;
  el.classList.toggle('hidden', !n);
}

async function approve(id) {
  if (!confirm(`Talep #${id} onaylansın mı?`)) return;
  await runAction(() => Api.post(`/api/staff/claims/${id}/approve`), 'Talep onaylandı. Yolcuya bildirim gönderildi.');
}

async function reject(id) {
  const values = await askForm(`Talep #${id} reddediliyor`, `
    <div class="field">
      <label>Red gerekçesi (yolcuya gösterilir)</label>
      <textarea name="reason" required maxlength="1000"></textarea>
    </div>`, 'Reddet');
  if (!values) return;
  await runAction(() => Api.post(`/api/staff/claims/${id}/reject`, { reason: values.reason }), 'Talep reddedildi.');
}

async function handover(id) {
  const values = await askForm(`Talep #${id} – teslim`, `
    <div class="field">
      <label>Kimlik doğrulama yöntemi</label>
      <select name="method" required>${METHODS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
    </div>
    <div class="field">
      <label>Not (isteğe bağlı)</label>
      <textarea name="notes" maxlength="1000"></textarea>
    </div>`, 'Teslim edildi');
  if (!values) return;
  await runAction(() => Api.post(`/api/staff/claims/${id}/handover`, values), 'Teslim kaydedildi.');
}

async function runAction(fn, okText) {
  try {
    const result = await fn();
    await reloadActiveTab();
    showMsg(msg, typeof result === 'string' ? result : okText, 'ok');
  } catch (e) {
    showMsg(msg, e.message, 'error');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------------------------------------------------------- Bulunan eşya gir
foundForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg(msg);
  showFieldErrors(foundForm, null);

  const f = Object.fromEntries(new FormData(foundForm));
  if (f.foundAt && new Date(f.foundAt) > new Date()) {
    showMsg(msg, 'Bulunma zamanı gelecekte olamaz.', 'error');
    return;
  }
  if (!f.categoryId) {
    showMsg(msg, 'Lütfen bir kategori seçin.', 'error');
    return;
  }
  const body = {
    title: f.title,
    categoryId: Number(f.categoryId),
    colorId: f.colorId ? Number(f.colorId) : null,
    brand: f.brand || null,
    description: f.description || null,
    secretDetails: f.secretDetails || null,
    locationId: Number(f.locationId),
    storageLocationId: f.storageLocationId ? Number(f.storageLocationId) : null,
    foundAt: localToIso(f.foundAt),
  };

  try {
    const res = await Api.post('/api/found-reports', body);
    foundForm.reset();
    foundForm.foundAt.value = toLocalInput(new Date());
    showMsg(msg, `Eşya #${res.reportId} kaydedildi. ` +
      (res.matchCount > 0 ? `${res.matchCount} kayıp bildirimiyle eşleşti; sahiplerine bildirim gitti.` : 'Şimdilik eşleşen kayıp bildirimi yok.'), 'ok');
  } catch (err) {
    showMsg(msg, err.message, 'error');
    showFieldErrors(foundForm, err.fieldErrors);
  }
});

// ---------------------------------------------------------------- Girdiğim eşyalar
async function loadMine() {
  const rows = await Api.get('/api/found-reports/mine');
  const tbody = document.getElementById('foundRows');
  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">Henüz eşya girmediniz.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td><b>${esc(r.title)}</b><div class="meta">${esc(r.category)}${r.color ? ' · ' + esc(r.color) : ''}</div></td>
      <td>${esc(r.location)}</td>
      <td>${esc(r.storageLocation || '—')}</td>
      <td>${fmtDateTime(r.foundAt)}</td>
      <td>${badge(r.status)}</td>
      <td>${r.matchCount}</td>
    </tr>`).join('');
}

init().catch(e => showMsg(msg, e.message, 'error'));
