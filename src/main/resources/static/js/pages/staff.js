// Personel / yönetici alanı (staff.html#bölüm) – sadece STAFF ve ADMIN
// Bölümler: dashboard, suggestions, claims, record, mine
// API: /api/staff/stats/*, /api/staff/matches(*), /api/staff/claims(*), /api/found-reports

const view = document.getElementById('view');
let user = null;
let lk = null;

const SECTIONS = [
  ['dashboard', 'Genel durum', 'chart'],
  ['suggestions', 'Eşleşme önerileri', 'match'],
  ['claims', 'Talepler', 'inbox'],
  ['record', 'Bulunan eşya kaydı', 'boxPlus'],
  ['mine', 'Girdiğim eşyalar', 'list'],
];

async function init() {
  user = await requireUser({ staff: true });
  if (!user) return;
  renderChrome(user, 'staff');
  lk = await loadLookups();
  document.getElementById('sidenav').innerHTML = `
    <div style="padding:4px 12px 12px"><span class="staff-tag">${icon('shield', 'sm')} ${esc(roleLabel(user.role))}</span></div>
    <a class="btn cta" href="#record" style="justify-content:flex-start">${icon('plus', 'sm')} Eşya kaydet</a>
    <div class="eyebrow">Operasyon</div>
    ${SECTIONS.map(([id, label, ic]) => `<a href="#${id}" data-sec="${id}">${icon(ic, 'sm')} ${label}
      ${id === 'suggestions' ? '<span class="count hidden" id="cntSug"></span>' : ''}${id === 'claims' ? '<span class="count hidden" id="cntClaims"></span>' : ''}</a>`).join('')}`;
  window.addEventListener('hashchange', route);
  route();
  refreshCounts();
}

function route() {
  const sec = (location.hash || '#dashboard').slice(1);
  const known = SECTIONS.some(([id]) => id === sec) ? sec : 'dashboard';
  document.querySelectorAll('#sidenav a[data-sec]').forEach(a => {
    if (a.dataset.sec === known) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `${SECTIONS.find(([id]) => id === known)[1]} – Personel – İST Kayıp Eşya`;
  ({ dashboard, suggestions, claims, record, mine })[known]();
  scrollTo({ top: 0 });
}

const head = (title, text = '', actions = '') => `
  <div class="page-head"><div><h1>${title}</h1>${text ? `<p>${text}</p>` : ''}</div>${actions}</div>`;

function setCount(id, n) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = n;
  el.classList.toggle('hidden', !n);
}

/** Menüdeki bekleyen iş sayıları */
async function refreshCounts() {
  try {
    const [claimed, suggested, unmatchedClaims] = await Promise.all([
      Api.get('/api/staff/claims?status=PENDING&matched=true'),
      Api.get('/api/staff/matches?minScore=50'),
      Api.get('/api/staff/claims?status=PENDING&matched=false'),
    ]);
    setCount('cntSug', claimed.length + suggested.length);
    setCount('cntClaims', unmatchedClaims.length);
  } catch { /* sayaç kritik değil */ }
}

// ---------------------------------------------------------------- Genel durum
async function dashboard() {
  view.innerHTML = head('Genel durum', 'Kayıp Eşya Ofisi\'nin anlık durumu ve son 12 ayın özeti.') +
    `<div id="dash">${skeletonLines(5)}</div>`;
  await loadInto(document.getElementById('dash'), {
    fetcher: () => Promise.all([
      Api.get('/api/staff/stats/dashboard'), Api.get('/api/staff/stats/categories'),
      Api.get('/api/staff/stats/locations?limit=8'), Api.get('/api/staff/stats/monthly'),
    ]),
    render: ([d, cats, locs, monthly]) => `
      <div class="kpis">
        ${[
          ['Bekleyen talep', d.pendingClaims, '#suggestions'], ['Önerilen eşleşme', d.openMatches, '#suggestions'],
          ['Depodaki eşya', d.inStorage], ['Açık kayıp bildirimi', d.openLost],
          ['Toplam teslim', d.totalHandovers], ['Ort. teslim süresi', d.avgHoursToHandover == null ? '—' : `${d.avgHoursToHandover} sa`],
        ].map(([l, v, href]) => `<${href ? `a href="${href}"` : 'div'} class="kpi"><div class="v">${typeof v === 'number' ? fmtNum(v) : esc(v)}</div><div class="l">${l}</div></${href ? 'a' : 'div'}>`).join('')}
      </div>
      <section class="card" style="margin-top:16px">
        <div class="card-title"><h3>Son 12 ay</h3>
          <div class="legend"><span><i style="background:#ff5c9e"></i>Kayıp</span><span><i style="background:#9b5de5"></i>Bulunan</span><span><i style="background:#2ec4c4"></i>Teslim</span></div></div>
        ${monthlyChart(monthly)}
      </section>
      <div class="two-col" style="margin-top:16px">
        <section class="card"><div class="card-title"><h3>Kategoriler</h3></div>
          <div class="table-wrap"><table><thead><tr><th>Kategori</th><th class="num">Kayıp</th><th class="num">Bulunan</th><th class="num">İade</th></tr></thead>
          <tbody>${cats.map(c => `<tr><td>${icon(categoryIconName(c.category), 'sm')} ${esc(c.category)}</td><td class="num">${fmtNum(c.lostCount)}</td><td class="num">${fmtNum(c.foundCount)}</td><td class="num">%${c.returnRatePct ?? 0}</td></tr>`).join('')}</tbody></table></div></section>
        <section class="card"><div class="card-title"><h3>En yoğun konumlar</h3></div>
          ${locs.map(l => {
            const max = Math.max(...locs.map(x => x.lostCount), 1);
            return `<div style="margin-bottom:12px"><div class="row" style="justify-content:space-between;font-size:14px"><span><b class="mono">${l.lostRank}.</b> ${esc(l.location)}</span><span class="muted">${fmtNum(l.lostCount)}</span></div>
              <div class="bar" style="margin-top:6px"><i style="width:${(l.lostCount / max) * 100}%;background:var(--c-accent)"></i></div></div>`;
          }).join('')}</section>
      </div>`,
  });
}

/** Aylık kayıp / bulunan / teslim çubuk grafiği (SVG, kütüphane yok) */
function monthlyChart(rows) {
  const W = 760, H = 240, pl = 36, pb = 28, pt = 10;
  const max = Math.max(1, ...rows.flatMap(r => [r.lostCount, r.foundCount, r.handoverCount]));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const gw = (W - pl) / rows.length, bw = Math.min(14, gw / 4);
  const y = (v) => pt + (H - pt - pb) * (1 - v / top);
  const grid = [0, .25, .5, .75, 1].map(f => {
    const v = Math.round(top * f);
    return `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#333" stroke-dasharray="${f ? '3 4' : ''}"/>
      <text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`;
  }).join('');
  const bars = rows.map((r, i) => {
    const x = pl + i * gw + gw / 2 - bw * 1.5 - 2;
    const b = (v, dx, color) => `<rect x="${x + dx}" y="${y(v)}" width="${bw}" height="${H - pb - y(v)}" rx="2" fill="${color}"><title>${r.month}: ${v}</title></rect>`;
    const [yy, mm] = r.month.split('-');
    return b(r.lostCount, 0, '#ff5c9e') + b(r.foundCount, bw + 2, '#9b5de5') + b(r.handoverCount, 2 * bw + 4, '#2ec4c4') +
      `<text x="${pl + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle">${mm}.${yy.slice(2)}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Son 12 ayın kayıp, bulunan ve teslim sayıları">${grid}${bars}</svg>`;
}

// ---------------------------------------------------------------- Kart parçaları
const describe = (...parts) => parts.filter(Boolean).map(esc).join(' · ');

function claimCard(c) {
  let actions = '';
  if (c.status === 'PENDING') {
    actions = `<button class="btn danger sm" data-reject="${c.id}">${icon('ban', 'sm')} Reddet</button>
               <button class="btn primary sm" data-approve="${c.id}">${icon('check', 'sm')} Onayla</button>`;
  } else if (c.status === 'APPROVED' && c.foundStatus !== 'HANDED_OVER') {
    actions = `<button class="btn sm" data-handover="${c.id}" data-title="${esc(c.foundTitle)}">${icon('handover', 'sm')} Teslim et</button>`;
  }
  const matchInfo = c.matchId
    ? `<span class="badge ok">Eşleşme #${c.matchId} · ${Math.round(c.matchScore)}/100</span>`
    : `<span class="badge accent">Eşleşme yok</span>`;
  return `<article class="card">
    <div class="claim-head">
      <div><span class="muted mono">Talep #${c.id} · ${fmtRelative(c.createdAt)}</span>
        <h3 style="margin-top:4px">${esc(c.foundTitle)}</h3>
        <div class="muted" style="font-size:13px;margin-top:2px">${icon('user', 'sm')} ${describe(c.claimantName, c.claimantEmail, c.claimantPhone)}</div></div>
      <div class="row">${badge(c.status)} ${badge(c.foundStatus)} ${matchInfo}</div>
    </div>
    <div class="compare">
      <div class="pane"><span class="eyebrow">Yolcunun açıklaması</span><span>${esc(c.proofText)}</span>
        ${c.lostTitle ? `<span class="muted" style="margin-top:6px">${icon('file', 'sm')} Kayıp bildirimi: ${esc(c.lostTitle)}${c.lostDescription ? ' – ' + esc(c.lostDescription) : ''}</span>` : ''}
        ${c.lostSecretDetails ? `<span class="muted">${icon('lock', 'sm')} Yolcunun gizli ayrıntısı: <b style="color:var(--c-ink)">${esc(c.lostSecretDetails)}</b></span>` : ''}
        ${c.lostReportId ? photoStrip('lost', c.lostReportId, { label: c.lostTitle }) : ''}</div>
      <div class="pane secret"><span class="eyebrow">${icon('lock', 'sm')} Eşyanın gizli ayrıntısı</span><span>${esc(c.foundSecretDetails || '(girilmemiş)')}</span>
        <span class="muted" style="margin-top:6px">${icon('pin', 'sm')} ${esc(c.foundLocation)}</span>
        ${c.storageLocation ? `<span class="muted">${icon('box', 'sm')} Saklama: ${esc(c.storageLocation)}</span>` : ''}
        ${photoStrip('found', c.foundReportId, { label: c.foundTitle })}</div>
    </div>
    ${c.rejectReason ? `<div class="alert bad" style="margin-top:12px">${icon('ban')}<div>Red gerekçesi: ${esc(c.rejectReason)}</div></div>` : ''}
    ${actions ? `<div class="form-actions" style="justify-content:flex-end;margin-top:16px">${actions}</div>` : ''}
  </article>`;
}

function suggestionCard(m) {
  return `<article class="card">
    <div class="match-card">
      <div class="score-col">${scoreRing(m.score)}${badge(m.level)}<span class="muted mono" style="font-size:12px">#${m.matchId}</span></div>
      <div>
        <div class="compare">
          <div class="pane"><span class="eyebrow">Yolcunun kayıp bildirimi</span><b>${esc(m.lostTitle)}</b>
            <span class="muted">${m.lostColor ? colorSwatch(m.lostColor) + ' ' : ''}${describe(m.lostCategory, m.lostColor, m.lostBrand)}</span>
            ${m.lostDescription ? `<span>${esc(m.lostDescription)}</span>` : ''}
            <span class="muted">${icon('pin', 'sm')} ${esc(m.lostLocation)}</span>
            <span class="muted">${icon('clock', 'sm')} ${fmtDateTime(m.lostFrom)} – ${fmtDateTime(m.lostTo)}</span>
            <span class="muted">${icon('user', 'sm')} ${describe(m.ownerName, m.ownerEmail, m.ownerPhone)}</span>
            ${photoStrip('lost', m.lostReportId, { label: m.lostTitle })}</div>
          <div class="pane"><span class="eyebrow">Depodaki eşya</span><b>${esc(m.foundTitle)}</b>
            <span class="muted">${m.foundColor ? colorSwatch(m.foundColor) + ' ' : ''}${describe(m.foundCategory, m.foundColor, m.foundBrand)}</span>
            ${m.foundDescription ? `<span>${esc(m.foundDescription)}</span>` : ''}
            <span class="muted">${icon('pin', 'sm')} ${esc(m.foundLocation)}</span>
            <span class="muted">${icon('clock', 'sm')} ${fmtDateTime(m.foundAt)}</span>
            ${m.storageLocation ? `<span class="muted">${icon('box', 'sm')} Saklama: ${esc(m.storageLocation)}</span>` : ''}
            ${photoStrip('found', m.foundReportId, { label: m.foundTitle })}</div>
        </div>
        <div class="compare" style="margin-top:12px">
          <div class="pane secret"><span class="eyebrow">${icon('lock', 'sm')} Yolcunun gizli ayrıntısı</span><span>${esc(m.lostSecretDetails || '(girilmemiş)')}</span></div>
          <div class="pane secret"><span class="eyebrow">${icon('lock', 'sm')} Eşyanın gizli ayrıntısı</span><span>${esc(m.foundSecretDetails || '(girilmemiş)')}</span></div>
        </div>
        <div style="margin-top:16px">${scoreBars(m.breakdown)}</div>
        <div class="form-actions" style="justify-content:flex-end;margin-top:16px">
          <button class="btn secondary sm" data-mdismiss="${m.matchId}">${icon('ban', 'sm')} Eşleşmiyor</button>
          <button class="btn primary sm" data-mconfirm="${m.matchId}">${icon('check', 'sm')} Eşleşme doğru, onayla</button>
        </div>
      </div>
    </div></article>`;
}

const block = (title, hint, body) => `<section class="section" style="margin-top:32px">
  <div class="section-head"><div><h2 style="font-size:var(--fs-20)">${title}</h2>${hint ? `<p style="font-size:14px;margin-top:4px">${hint}</p>` : ''}</div></div>${body}</section>`;

/** Kartlardaki düğmeler */
function bindActions(root, reload) {
  hydratePhotoStrips(root);
  const run = async (btn, fn, ok) => {
    await busy(btn, async () => {
      try { const r = await fn(); toast(typeof r === 'string' ? r : ok); await reload(); refreshCounts(); }
      catch (e) { toast(e.message, 'bad'); }
    });
  };
  root.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmBox({ title: `Talep #${b.dataset.approve} onaylansın mı?`, text: 'Yolcuya "eşyanızı teslim alabilirsiniz" bildirimi gidecek.', confirmText: 'Onayla' })) return;
    run(b, () => Api.post(`/api/staff/claims/${b.dataset.approve}/approve`), 'Talep onaylandı; yolcuya bildirim gitti.');
  }));
  root.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', async () => {
    const v = await askForm({
      title: `Talep #${b.dataset.reject} reddediliyor`, danger: true, submitText: 'Reddet',
      body: `<div class="field"><label for="reason">Red gerekçesi <span class="req">*</span></label>
        <textarea id="reason" name="reason" required maxlength="1000" placeholder="ör. Açıklama, eşyanın ayırt edici özellikleriyle uyuşmuyor."></textarea>
        <span class="hint">Gerekçe yolcuya gösterilir.</span></div>`,
      validate: (x) => !(x.reason || '').trim() ? 'Gerekçe zorunlu.' : null,
    });
    if (v) run(b, () => Api.post(`/api/staff/claims/${b.dataset.reject}/reject`, { reason: v.reason.trim() }), 'Talep reddedildi.');
  }));
  root.querySelectorAll('[data-handover]').forEach(b => b.addEventListener('click', async () => {
    const v = await askForm({
      title: 'Teslim', intro: `<b>${esc(b.dataset.title)}</b> sahibine teslim ediliyor.`, submitText: 'Teslim edildi',
      body: `<div class="field"><label for="method">Kimlik doğrulama yöntemi <span class="req">*</span></label>
          <select id="method" name="method" required>
            <option value="ID_CARD">Kimlik kartı / pasaport</option><option value="PROOF_OF_PURCHASE">Satın alma belgesi</option>
            <option value="SECRET_DETAILS">Gizli ayrıntıların doğrulanması</option><option value="OTHER">Diğer</option></select></div>
        <div class="field"><label for="notes">Not</label><textarea id="notes" name="notes" maxlength="1000" placeholder="İsteğe bağlı"></textarea></div>`,
    });
    if (v) run(b, () => Api.post(`/api/staff/claims/${b.dataset.handover}/handover`, { method: v.method, notes: v.notes.trim() || null }), 'Teslim kaydedildi.');
  }));
  root.querySelectorAll('[data-mconfirm]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmBox({ title: `Eşleşme #${b.dataset.mconfirm} onaylansın mı?`, text: 'Yolcu adına talep açılıp onaylanacak ve yolcuya teslim bildirimi gidecek.', confirmText: 'Onayla' })) return;
    run(b, async () => {
      const r = await Api.post(`/api/staff/matches/${b.dataset.mconfirm}/confirm`);
      return `Talep #${r.claimId} açıldı ve onaylandı. Yolcu gelince "Talepler › Onaylanan"dan teslim edin.`;
    });
  }));
  root.querySelectorAll('[data-mdismiss]').forEach(b => b.addEventListener('click', () =>
    run(b, () => Api.post(`/api/staff/matches/${b.dataset.mdismiss}/dismiss`), 'Öneri kaldırıldı.')));
}

// ---------------------------------------------------------------- Eşleşme önerileri
async function suggestions() {
  view.innerHTML = head('Eşleşme önerileri', 'İki tarafın gizli ayrıntılarını karşılaştırıp eşleşmenin doğru olup olmadığına karar verin.',
    `<label class="row" style="font-size:14px;gap:8px">En düşük puan
      <select id="minScore" style="width:auto"><option value="80">80+</option><option value="60">60+</option><option value="50" selected>50+ (tümü)</option></select></label>`) +
    '<div id="list"></div>';
  const list = document.getElementById('list');
  const load = async () => {
    await loadInto(list, {
      fetcher: () => Promise.all([
        Api.get('/api/staff/claims?status=PENDING&matched=true'),
        Api.get(`/api/staff/matches?minScore=${document.getElementById('minScore').value}`),
      ]),
      render: ([claimed, suggested]) =>
        block(`Yolcunun talep ettiği eşleşmeler <span class="count">${claimed.length}</span>`,
          'Yolcu, sistemin önerdiği eşleşmeyi görüp "bu benim" dedi.',
          claimed.length ? claimed.map(claimCard).join('') : emptyState({ iconName: 'inbox', title: 'Bekleyen talep yok' })) +
        block(`Sistemin önerdiği eşleşmeler <span class="count">${suggested.length}</span>`,
          'Henüz kimse talep etmedi. Doğruysa onaylayın; yolcuya teslim bildirimi gider.',
          suggested.length ? suggested.map(suggestionCard).join('') : emptyState({ iconName: 'match', title: 'İncelenecek öneri yok' })),
    });
    bindActions(list, load);
  };
  document.getElementById('minScore').addEventListener('change', load);
  await load();
}

// ---------------------------------------------------------------- Talepler
async function claims() {
  view.innerHTML = head('Talepler', 'Eşleşmesi olmayan talepler, teslim bekleyenler ve geçmiş.',
    `<select id="claimFilter" style="width:auto" aria-label="Durum">
      <option value="PENDING">Bekleyen (eşleşmesi olmayan)</option><option value="APPROVED">Onaylanan (teslim bekleyen)</option>
      <option value="REJECTED">Reddedilen</option><option value="">Tümü</option></select>`) + '<div id="list"></div>';
  const list = document.getElementById('list');
  const filter = document.getElementById('claimFilter');
  const load = async () => {
    const status = filter.value;
    if (status === 'PENDING') {
      await loadInto(list, {
        fetcher: () => Promise.all([
          Api.get('/api/staff/claims?status=PENDING&matched=false'),
          Api.get('/api/staff/matches/unmatched-lost?limit=30'),
        ]),
        render: ([cl, un]) =>
          block(`Sahiplik talepleri – eşleşme yok <span class="count">${cl.length}</span>`,
            'Yolcu aramadan doğrudan bir eşyayı talep etti; sistemde buna ait bir eşleşme yok. Açıklamayı dikkatle kontrol edin.',
            cl.length ? cl.map(claimCard).join('') : emptyState({ iconName: 'inbox', title: 'Bekleyen talep yok' })) +
          block(`Kayıp bildirimleri – eşleşen eşya yok <span class="muted" style="font-weight:500;font-size:14px">(${fmtNum(un.total)})</span>`,
            'Depoda henüz benzeri yok. Yeni bir eşya girildiğinde sistem otomatik karşılaştırır; eşleşme çıkarsa "Eşleşme önerileri"ne düşer.' +
              (un.total > un.items.length ? ` En yeni ${un.items.length} tanesi gösteriliyor.` : ''),
            un.items.length ? `<div class="table-wrap stackable"><table><thead><tr><th>Eşya</th><th>Konum</th><th>Zaman</th><th>Yolcu</th><th></th></tr></thead><tbody>
              ${un.items.map(l => `<tr><td data-label="Eşya"><b>${esc(l.title)}</b><div class="muted" style="font-size:13px">${l.color ? colorSwatch(l.color) + ' ' : ''}${describe(l.category, l.color, l.brand)}</div>${photoStrip('lost', l.id, { label: l.title })}</td>
                <td data-label="Konum">${esc(l.location)}</td><td data-label="Zaman">${fmtDateTime(l.lostFrom)}<br><span class="muted">${fmtDateTime(l.lostTo)}</span></td>
                <td data-label="Yolcu">${describe(l.ownerName, l.ownerEmail)}</td><td><span class="badge accent">Eşleşen eşya yok</span></td></tr>`).join('')}
              </tbody></table></div>` : emptyState({ iconName: 'file', title: 'Eşleşmesi olmayan kayıp bildirimi yok' })),
      });
    } else {
      await loadInto(list, {
        fetcher: () => Api.get('/api/staff/claims' + (status ? `?status=${status}` : '')),
        render: (cl) => cl.length ? cl.map(claimCard).join('') : emptyState({ iconName: 'inbox', title: 'Bu durumda talep yok' }),
      });
    }
    bindActions(list, load);
  };
  filter.addEventListener('change', load);
  await load();
}

// ---------------------------------------------------------------- Bulunan eşya kaydı
function record() {
  view.innerHTML = head('Bulunan eşya kaydı', 'Kayıt anında sistem eşyayı açık kayıp bildirimleriyle karşılaştırır; eşleşme çıkarsa sahibine bildirim gider.') + `
    <form class="card" id="recForm" novalidate>
      <div class="form-grid">
        <div class="field full"><label for="rTitle">Başlık <span class="req">*</span></label><input id="rTitle" name="title" maxlength="120" required placeholder="ör. Kahverengi deri cüzdan"></div>
        <div class="field"><label>Kategori <span class="req">*</span></label><div id="rCat"></div></div>
        <div class="field"><label for="rColor">Renk</label><select id="rColor" name="colorId"></select></div>
        <div class="field"><label for="rBrand">Marka</label><input id="rBrand" name="brand" maxlength="60"></div>
        <div class="field"><label for="rAt">Bulunma zamanı <span class="req">*</span></label><input id="rAt" name="foundAt" type="datetime-local" required></div>
        <div class="field"><label for="rLoc">Bulunduğu yer <span class="req">*</span></label><select id="rLoc" name="locationId" required></select></div>
        <div class="field"><label for="rStore">Saklandığı yer</label><select id="rStore" name="storageLocationId"></select></div>
        <div class="field full"><label for="rDesc">Açıklama (herkese açık)</label><textarea id="rDesc" name="description" maxlength="2000"></textarea></div>
        <div class="field full"><label for="rSecret">${icon('lock', 'sm')} Gizli ayrıntı (sadece personel görür)</label>
          <textarea id="rSecret" name="secretDetails" maxlength="1000" placeholder="ör. İçindeki kimlikteki isim, seri numarası"></textarea>
          <span class="hint">Talepte bulunanın anlattıklarını bununla karşılaştıracaksınız.</span></div>
        <div class="field full"><label>${icon('camera', 'sm')} Fotoğraf</label><div id="rPhotos"></div>
          <span class="hint">Arama sonuçlarında herkese gösterilir: eşyanın dışını çekin; kart, kimlik, ekran içeriği gibi gizli ayrıntıları göstermeyin.</span></div>
      </div>
      <div id="rMsg" class="hidden" style="margin-top:16px"></div>
      <div class="form-actions"><button class="btn primary" type="submit">Kaydet</button></div>
    </form>`;
  const form = document.getElementById('recForm');
  createCategoryPicker(document.getElementById('rCat'), lk, { name: 'categoryId' });
  form.colorId.innerHTML = colorOptions(lk);
  form.locationId.innerHTML = locationOptions(lk);
  form.storageLocationId.innerHTML = locationOptions(lk, 'Saklama yeri (isteğe bağlı)');
  form.foundAt.value = form.foundAt.max = toLocalInput(new Date());
  const photos = createPhotoPicker(document.getElementById('rPhotos'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('rMsg');
    hideMsg(msg);
    const f = Object.fromEntries(new FormData(form));
    const errors = {};
    if (!f.title.trim()) errors.title = 'Başlık zorunlu.';
    if (!f.categoryId) errors.categoryId = 'Bir kategori seçin.';
    if (!f.locationId) errors.locationId = 'Bulunduğu yeri seçin.';
    if (!f.foundAt) errors.foundAt = 'Zamanı girin.';
    else if (new Date(f.foundAt) > new Date()) errors.foundAt = 'Gelecekte bir zaman seçilemez.';
    showFieldErrors(form, errors);
    if (Object.keys(errors).length) return;
    const body = {
      title: f.title.trim(), categoryId: Number(f.categoryId), colorId: f.colorId ? Number(f.colorId) : null,
      brand: f.brand.trim() || null, description: f.description.trim() || null, secretDetails: f.secretDetails.trim() || null,
      locationId: Number(f.locationId), storageLocationId: f.storageLocationId ? Number(f.storageLocationId) : null, foundAt: localToIso(f.foundAt),
    };
    await busy(form.querySelector('button[type=submit]'), async () => {
      try {
        const r = await Api.post('/api/found-reports', body);
        const up = await uploadPhotos('found', r.reportId, photos.files());
        photos.clear();
        form.reset();
        form.foundAt.value = toLocalInput(new Date());
        showMsg(msg, `Eşya #${r.reportId} kaydedildi${up.length ? ` (${up.length} fotoğrafla)` : ''}. ` + (r.matchCount
          ? `${r.matchCount} kayıp bildirimiyle eşleşti; sahiplerine bildirim gitti ve "Eşleşme önerileri"nde görünüyor.`
          : 'Şimdilik eşleşen kayıp bildirimi yok.'), 'ok');
        refreshCounts();
      } catch (err) { showMsg(msg, err.message, 'bad'); showFieldErrors(form, err.fieldErrors); }
    });
  });
}

// ---------------------------------------------------------------- Girdiğim eşyalar
async function mine() {
  view.innerHTML = head('Girdiğim eşyalar', '', `<a class="btn" href="#record">${icon('plus', 'sm')} Eşya kaydet</a>`) + '<div id="list"></div>';
  const list = document.getElementById('list');
  await loadInto(list, {
    fetcher: () => Api.get('/api/found-reports/mine'),
    render: (rows) => rows.length ? `<div class="table-wrap stackable"><table>
      <thead><tr><th>Eşya</th><th>Bulunduğu yer</th><th>Saklama</th><th>Zaman</th><th>Durum</th><th class="num">Eşleşme</th><th></th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td data-label="Eşya"><b>${esc(r.title)}</b><div class="muted" style="font-size:13px">${r.color ? colorSwatch(r.color) + ' ' : ''}${describe(r.category, r.color)}</div>${photoStrip('found', r.id, { label: r.title })}</td>
        <td data-label="Bulunduğu yer">${esc(r.location)}</td><td data-label="Saklama">${esc(r.storageLocation || '—')}</td>
        <td data-label="Zaman">${fmtDateTime(r.foundAt)}</td><td data-label="Durum">${badge(r.status)}</td><td data-label="Eşleşme" class="num">${r.matchCount}</td>
        <td>${['IN_STORAGE', 'CLAIM_PENDING'].includes(r.status) ? `<button class="btn ghost sm" data-photos="${r.id}" data-title="${esc(r.title)}">${icon('camera', 'sm')} Fotoğraflar</button>` : ''}</td>
      </tr>`).join('')}</tbody></table></div>`
      : emptyState({ iconName: 'box', title: 'Henüz eşya girmediniz', action: `<a class="btn" href="#record">Eşya kaydet</a>` }),
  });
  hydratePhotoStrips(list);
  list.querySelectorAll('[data-photos]').forEach(b => b.addEventListener('click', () =>
    managePhotos('found', b.dataset.photos, b.dataset.title, { onChange: () => setTimeout(mine, 0) })));
}

init().catch(fatal);
