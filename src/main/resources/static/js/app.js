// Kullanıcı paneli (app.html)
// API: /api/lost-reports, /api/matches/mine, /api/claims, /api/notifications

const msg = document.getElementById('msg');
const lostForm = document.getElementById('lostForm');

const SCORE_PARTS = [
  ['category', 'Kategori', 25],
  ['location', 'Konum', 20],
  ['color', 'Renk', 15],
  ['brand', 'Marka', 15],
  ['date', 'Tarih', 15],
  ['description', 'Açıklama', 10],
];

// ---------------------------------------------------------------- Başlangıç
async function init() {
  const user = await requireUser();
  if (!user) return;
  renderTopbar(user, 'app');

  const lk = await loadLookups();
  createCategoryPicker(document.getElementById('categoryPicker'), lk, { name: 'categoryId' });
  lostForm.colorId.innerHTML = colorOptions(lk);
  lostForm.locationId.innerHTML = locationOptions(lk);

  // Varsayılan zaman aralığı: son 6 saat
  const now = new Date();
  lostForm.lostTo.value = toLocalInput(now);
  lostForm.lostFrom.value = toLocalInput(new Date(now.getTime() - 6 * 3600 * 1000));
  lostForm.lostFrom.max = lostForm.lostTo.max = toLocalInput(now); // gelecek seçilemesin

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => openTab(t.dataset.tab)));
  document.getElementById('readAllBtn').addEventListener('click', readAll);

  refreshUnread();
  const start = location.hash.replace('#', '');
  if (start) openTab(start);
}

function openTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('[data-panel]').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== name));
  history.replaceState(null, '', '#' + name);
  hideMsg(msg);
  const loaders = { lost: loadLost, matches: loadMatches, claims: loadClaims, notifications: loadNotifications };
  if (loaders[name]) loaders[name]().catch(e => showMsg(msg, e.message, 'error'));
}

// ---------------------------------------------------------------- Kayıp bildir
lostForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg(msg);
  showFieldErrors(lostForm, null);

  const f = Object.fromEntries(new FormData(lostForm));
  if ((f.lostFrom && new Date(f.lostFrom) > new Date()) || (f.lostTo && new Date(f.lostTo) > new Date())) {
    showMsg(msg, 'Kaybolma zamanı gelecekte olamaz.', 'error');
    return;
  }
  if (f.lostFrom && f.lostTo && new Date(f.lostFrom) > new Date(f.lostTo)) {
    showMsg(msg, '"En erken" zaman, "en geç" zamandan sonra olamaz.', 'error');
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
    lostFrom: localToIso(f.lostFrom),
    lostTo: localToIso(f.lostTo),
  };

  try {
    const res = await Api.post('/api/lost-reports', body);
    lostForm.reset();
    const now = new Date();
    lostForm.lostTo.value = toLocalInput(now);
    lostForm.lostFrom.value = toLocalInput(new Date(now.getTime() - 6 * 3600 * 1000));

    if (res.matchCount > 0) {
      openTab('matches');
      showMsg(msg, `Bildiriminiz kaydedildi. Sistem ${res.matchCount} olası eşleşme buldu, aşağıda görebilirsiniz.`, 'ok');
    } else {
      showMsg(msg, 'Bildiriminiz kaydedildi. Şimdilik eşleşen bir eşya yok; bulunduğunda size bildirim gelecek.', 'ok');
    }
    refreshUnread();
  } catch (err) {
    showMsg(msg, err.message, 'error');
    showFieldErrors(lostForm, err.fieldErrors);
  }
});

// ---------------------------------------------------------------- Bildirimlerim
async function loadLost() {
  const rows = await Api.get('/api/lost-reports/mine');
  const tbody = document.getElementById('lostRows');
  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">Henüz kayıp bildiriminiz yok.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td><b>${esc(r.title)}</b><div class="meta">${esc(r.category)}${r.color ? ' · ' + esc(r.color) : ''}</div></td>
      <td>${esc(r.location)}</td>
      <td>${fmtDateTime(r.lostFrom)}<br>${fmtDateTime(r.lostTo)}</td>
      <td>${badge(r.status)}</td>
      <td>${r.matchCount}</td>
      <td>${r.status === 'OPEN' ? `<button class="btn secondary small" data-cancel="${r.id}">İptal et</button>` : ''}</td>
    </tr>`).join('');

  tbody.querySelectorAll('[data-cancel]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Bu kayıp bildirimini iptal etmek istiyor musunuz?')) return;
    try {
      await Api.post(`/api/lost-reports/${b.dataset.cancel}/cancel`);
      showMsg(msg, 'Bildirim iptal edildi.', 'ok');
      loadLost();
    } catch (e) {
      showMsg(msg, e.message, 'error');
    }
  }));
}

// ---------------------------------------------------------------- Eşleşmeler
async function loadMatches() {
  const matches = await Api.get('/api/matches/mine');
  const list = document.getElementById('matchList');
  if (matches.length === 0) {
    list.innerHTML = `<div class="card empty">Henüz eşleşme yok. Yeni bir eşya bulunduğunda sistem otomatik karşılaştırır.</div>`;
    return;
  }

  list.innerHTML = matches.map(m => {
    const bars = SCORE_PARTS.map(([key, label, max]) => {
      const v = Number(m.breakdown[key] || 0);
      return `<div class="bar-row"><span>${label}</span><div class="bar"><i style="width:${(v / max) * 100}%"></i></div><span>${v}/${max}</span></div>`;
    }).join('');

    const canAct = m.status === 'SUGGESTED' && m.lostStatus === 'OPEN';
    return `
      <article class="card">
        <div class="match">
          <div class="score-box">
            <div class="score">${Math.round(m.score)}<small>/100</small></div>
            <div style="margin-top:6px">${badge(m.level)}</div>
            <div class="meta" style="margin-top:6px">#${m.rank}. aday</div>
          </div>
          <div>
            <div class="compare">
              <div>
                <h4>Sizin bildiriminiz</h4>
                <b>${esc(m.lostTitle)}</b>
                <p class="meta">${badge(m.lostStatus)}</p>
              </div>
              <div>
                <h4>Bulunan eşya</h4>
                <b>${esc(m.foundTitle || '(artık listede değil)')}</b>
                <p class="meta">${esc(m.foundCategory || '')}${m.foundColor ? ' · ' + esc(m.foundColor) : ''}${m.foundBrand ? ' · ' + esc(m.foundBrand) : ''}</p>
                <p class="meta">${esc(m.foundLocation || '')}</p>
                <p class="meta">${m.foundDate ? fmtDate(m.foundDate) : ''} ${m.foundStatus ? badge(m.foundStatus) : ''}</p>
              </div>
            </div>
            <div class="bars">${bars}</div>
            <div class="actions">
              ${badge(m.status)}
              ${canAct ? `<button class="btn small" data-claim="${m.matchId}">Bu benim, talep et</button>
                          <button class="btn secondary small" data-dismiss="${m.matchId}">Benim değil</button>` : ''}
            </div>
          </div>
        </div>
      </article>`;
  }).join('');

  list.querySelectorAll('[data-claim]').forEach(b => b.addEventListener('click', () => claimMatch(Number(b.dataset.claim))));
  list.querySelectorAll('[data-dismiss]').forEach(b => b.addEventListener('click', async () => {
    try {
      await Api.post(`/api/matches/${b.dataset.dismiss}/dismiss`);
      showMsg(msg, 'Eşleşme listenizden kaldırıldı.', 'ok');
      loadMatches();
    } catch (e) {
      showMsg(msg, e.message, 'error');
    }
  }));
}

async function claimMatch(matchId) {
  const values = await askForm('Sahiplik talebi', `
    <p class="hint">Personel, yazdıklarınızı eşyanın gizli ayrıntılarıyla karşılaştıracak.
      İçindekiler, iz, çizik, üzerindeki yazı gibi ayırt edici bilgiler verin.</p>
    <div class="field">
      <label>Sahiplik açıklaması (en az 10 karakter)</label>
      <textarea name="proofText" required minlength="10"></textarea>
    </div>`, 'Talep aç');
  if (!values) return;
  try {
    await Api.post('/api/claims', { matchId, proofText: values.proofText });
    openTab('claims');
    showMsg(msg, 'Talebiniz alındı. Personel inceledikten sonra size bildirim gelecek.', 'ok');
  } catch (e) {
    showMsg(msg, e.message, 'error');
  }
}

// ---------------------------------------------------------------- Taleplerim
async function loadClaims() {
  const claims = await Api.get('/api/claims/mine');
  const tbody = document.getElementById('claimRows');
  if (claims.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">Henüz talebiniz yok.</td></tr>`;
    return;
  }
  tbody.innerHTML = claims.map(c => `
    <tr>
      <td><b>${esc(c.foundTitle)}</b><div class="meta">${esc(c.proofText)}</div></td>
      <td>${c.handedOverAt ? badge('HANDED_OVER') : badge(c.status)}</td>
      <td>${fmtDateTime(c.createdAt)}</td>
      <td>${fmtDateTime(c.reviewedAt)}</td>
      <td>${fmtDateTime(c.handedOverAt)}</td>
      <td>${c.rejectReason ? esc(c.rejectReason)
            : c.status === 'APPROVED' && !c.handedOverAt ? 'Kimliğinizle Kayıp Eşya Ofisi\'ne başvurabilirsiniz.' : ''}</td>
    </tr>`).join('');
}

// ---------------------------------------------------------------- Bildirimler
async function loadNotifications() {
  const items = await Api.get('/api/notifications');
  const list = document.getElementById('notifList');
  if (items.length === 0) {
    list.innerHTML = `<div class="empty">Bildiriminiz yok.</div>`;
    return;
  }
  list.innerHTML = items.map(n => `
    <div class="notif ${n.read ? '' : 'unread'}">
      <div>
        <div>${esc(n.message)}</div>
        <div class="meta">${fmtDateTime(n.createdAt)}</div>
      </div>
      ${n.read ? '' : `<button class="btn secondary small" data-read="${n.id}">Okundu</button>`}
    </div>`).join('');

  list.querySelectorAll('[data-read]').forEach(b => b.addEventListener('click', async () => {
    await Api.post(`/api/notifications/${b.dataset.read}/read`);
    loadNotifications();
    refreshUnread();
  }));
}

async function readAll() {
  try {
    await Api.post('/api/notifications/read-all');
    loadNotifications();
    refreshUnread();
  } catch (e) {
    showMsg(msg, e.message, 'error');
  }
}

async function refreshUnread() {
  try {
    const { unread } = await Api.get('/api/notifications/unread-count');
    const el = document.getElementById('unreadCount');
    el.textContent = unread;
    el.classList.toggle('hidden', unread === 0);
  } catch { /* sayaç kritik değil */ }
}

init().catch(e => showMsg(msg, e.message, 'error'));
