// Yolcu alanı (app.html#bölüm)
// Bölümler: overview, report, found, lost, matches, claims, notifications, profile
// API: /api/lost-reports, /api/found-reports, /api/matches/mine, /api/claims, /api/notifications

const view = document.getElementById('view');
const query = new URLSearchParams(location.search);
let user = null;
let lk = null;

const SECTIONS = [
  ['overview', 'Özet', 'grid'],
  ['report', 'Kayıp bildir', 'file'],
  ['found', 'Eşya buldum', 'boxPlus'],
  ['lost', 'Bildirimlerim', 'list'],
  ['matches', 'Eşleşmeler', 'match'],
  ['claims', 'Taleplerim', 'inbox'],
  ['notifications', 'Bildirimler', 'bell'],
  ['profile', 'Profil', 'user'],
];

async function init() {
  user = await requireUser();
  if (!user) return;
  renderChrome(user, 'app');
  lk = await loadLookups();
  if (query.get('yetki') === 'yok') toast('Personel paneli için yetkiniz yok.', 'info');

  document.getElementById('sidenav').innerHTML = `
    <a class="btn cta" href="#report" style="justify-content:flex-start">${icon('plus', 'sm')} Kayıp bildir</a>
    <div class="eyebrow">Panelim</div>
    ${SECTIONS.map(([id, label, ic]) =>
      `<a href="#${id}" data-sec="${id}">${icon(ic, 'sm')} ${label}${id === 'notifications' ? '<span class="count hidden" id="navUnread"></span>' : ''}</a>`).join('')}`;
  document.addEventListener('unread-changed', (e) => {
    const el = document.getElementById('navUnread');
    el.textContent = e.detail;
    el.classList.toggle('hidden', !e.detail);
  });
  window.addEventListener('hashchange', route);
  route();
}

function route() {
  const sec = (location.hash || '#overview').slice(1).split('?')[0];
  const known = SECTIONS.some(([id]) => id === sec) ? sec : 'overview';
  document.querySelectorAll('#sidenav a[data-sec]').forEach(a => {
    if (a.dataset.sec === known) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const label = SECTIONS.find(([id]) => id === known)[1];
  document.title = `${label} – İST Kayıp Eşya`;
  ({ overview, report, found, lost, matches, claims, notifications, profile })[known]();
  view.focus({ preventScroll: true });
  scrollTo({ top: 0 });
}

const head = (title, text = '', actions = '') => `
  <div class="page-head"><div><h1>${title}</h1>${text ? `<p>${text}</p>` : ''}</div>${actions}</div>`;

// ---------------------------------------------------------------- Özet
async function overview() {
  view.innerHTML = head(`Merhaba ${esc(user.firstName)}`, 'Bildirimlerinizin, eşleşmelerinizin ve taleplerinizin özeti.') +
    `<div class="kpis" id="kpis">${skeletonCards(4).replace(/sk-card/g, 'sk-card" style="height:96px')}</div>
     <section class="section"><div class="section-head"><h2 style="font-size:var(--fs-20)">Son bildirimler</h2><a href="#notifications">Tümü</a></div>
     <div id="recent"></div></section>
     <section class="section"><div class="section-head"><h2 style="font-size:var(--fs-20)">Hızlı işlemler</h2></div>
       <div class="row"><a class="btn" href="#report">${icon('file', 'sm')} Kayıp bildir</a>
       <a class="btn secondary" href="#found">${icon('boxPlus', 'sm')} Eşya buldum</a>
       <a class="btn secondary" href="index.html">${icon('search', 'sm')} Bulunan eşyalarda ara</a></div></section>`;
  try {
    const [lostList, matchList, claimList, notifs] = await Promise.all([
      Api.get('/api/lost-reports/mine'), Api.get('/api/matches/mine'), Api.get('/api/claims/mine'), Api.get('/api/notifications'),
    ]);
    const k = [
      ['Açık kayıp bildirimi', lostList.filter(r => r.status === 'OPEN').length, '#lost'],
      ['İncelenecek eşleşme', matchList.filter(m => m.status === 'SUGGESTED' && m.lostStatus === 'OPEN').length, '#matches'],
      ['İncelenen talep', claimList.filter(c => c.status === 'PENDING').length, '#claims'],
      ['Teslime hazır', claimList.filter(c => c.status === 'APPROVED' && !c.handedOverAt).length, '#claims'],
    ];
    document.getElementById('kpis').innerHTML = k.map(([l, v, href]) =>
      `<a class="kpi" href="${href}"><div class="v">${fmtNum(v)}</div><div class="l">${l}</div></a>`).join('');
    const recent = notifs.slice(0, 4);
    document.getElementById('recent').innerHTML = recent.length
      ? `<div class="card" style="padding:0">${recent.map(notifRow).join('')}</div>`
      : emptyState({ iconName: 'bell', title: 'Henüz bildirim yok', text: 'Eşleşme bulunduğunda ve talepleriniz incelendiğinde burada görürsünüz.' });
  } catch (e) {
    document.getElementById('kpis').innerHTML = alertBox(e.message, 'bad');
  }
}

// ---------------------------------------------------------------- Kayıp bildir (sihirbaz)
const WZ = ['Eşya', 'Konum', 'Zaman', 'Ayrıntılar', 'Özet'];

function report() {
  view.innerHTML = head('Kayıp bildirimi', 'Birkaç adımda bildirin. Sistem bildiriminizi bulunan eşyalarla hemen karşılaştırır.') + `
    <form class="card" id="wz" novalidate>
      <ol class="stepper" id="stepper" style="padding:0;margin-top:0">${WZ.map(s => `<li>${s}</li>`).join('')}</ol>

      <div class="wizard-step" data-step="0">
        <div class="form-grid">
          <div class="field full"><label for="title">Kısaca ne kaybettiniz? <span class="req">*</span></label>
            <input id="title" name="title" maxlength="120" required placeholder="ör. Kahverengi deri cüzdan"></div>
          <div class="field"><label>Kategori <span class="req">*</span></label><div id="catPicker"></div></div>
          <div class="field"><label for="colorId">Renk</label><select id="colorId" name="colorId"></select></div>
          <div class="field full"><label for="brand">Marka</label><input id="brand" name="brand" maxlength="60" placeholder="Biliyorsanız (ör. Apple, Samsonite)"></div>
        </div>
      </div>

      <div class="wizard-step" data-step="1">
        <div class="field"><label for="locationId">Nerede kaybettiniz? <span class="req">*</span></label>
          <select id="locationId" name="locationId" required></select>
          <span class="hint">Emin değilseniz terminalin genelini seçin. Konum, eşleştirme puanının 20'sini oluşturur.</span></div>
      </div>

      <div class="wizard-step" data-step="2">
        <p class="muted" style="margin-bottom:16px;font-size:var(--fs-14)">Eşyanın en son yanınızda olduğu an ile fark ettiğiniz an arasını girin (en fazla 30 gün).</p>
        <div class="row" style="margin-bottom:16px" id="presets">
          <button type="button" class="chip" data-h="3">Son 3 saat</button>
          <button type="button" class="chip" data-h="12">Son 12 saat</button>
          <button type="button" class="chip" data-h="24">Son 24 saat</button>
          <button type="button" class="chip" data-h="72">Son 3 gün</button>
        </div>
        <div class="form-grid">
          <div class="field"><label for="lostFrom">En erken <span class="req">*</span></label><input id="lostFrom" name="lostFrom" type="datetime-local" required></div>
          <div class="field"><label for="lostTo">En geç <span class="req">*</span></label><input id="lostTo" name="lostTo" type="datetime-local" required></div>
        </div>
      </div>

      <div class="wizard-step" data-step="3">
        <div class="form-grid">
          <div class="field full"><label for="description">Açıklama</label>
            <textarea id="description" name="description" maxlength="2000" placeholder="Görünüşü, içindekiler, üzerindeki yazılar…"></textarea>
            <span class="hint">Açıklama eşleştirmede kullanılır (puanın 10'u).</span></div>
          <div class="field full"><label for="secretDetails">${icon('lock', 'sm')} Sadece sizin bildiğiniz bir ayrıntı</label>
            <textarea id="secretDetails" name="secretDetails" maxlength="1000" placeholder="ör. Cüzdanın iç cebinde 2019 tarihli bir sinema bileti var."></textarea>
            <span class="hint">Bu bilgi hiçbir zaman herkese gösterilmez; sadece personel, eşyanın size ait olduğunu doğrularken görür.</span></div>
          <div class="field full"><label>${icon('camera', 'sm')} Fotoğraf (isteğe bağlı)</label><div id="lostPhotos"></div>
            <span class="hint">Eşyanın daha önce çekilmiş bir fotoğrafı varsa ekleyin; sadece siz ve personel görür.</span></div>
        </div>
      </div>

      <div class="wizard-step" data-step="4"><dl class="summary" id="summary" style="margin:0"></dl></div>

      <div id="wzMsg" class="hidden" style="margin-top:16px"></div>
      <div class="form-actions" style="justify-content:space-between">
        <button type="button" class="btn secondary" id="prevBtn">${icon('back', 'sm')} Geri</button>
        <button type="button" class="btn primary" id="nextBtn">İleri ${icon('arrow', 'sm')}</button>
      </div>
    </form>`;

  const form = document.getElementById('wz');
  const picker = createCategoryPicker(document.getElementById('catPicker'), lk, { name: 'categoryId' });
  const photos = createPhotoPicker(document.getElementById('lostPhotos'));
  form.colorId.innerHTML = colorOptions(lk);
  form.locationId.innerHTML = locationOptions(lk);
  const now = new Date();
  form.lostTo.value = toLocalInput(now);
  form.lostFrom.value = toLocalInput(new Date(now - 6 * 3600e3));
  form.lostFrom.max = form.lostTo.max = toLocalInput(now);
  if (query.get('category')) picker.set(query.get('category'));
  if (query.get('location')) form.locationId.value = query.get('location');
  document.getElementById('presets').addEventListener('click', (e) => {
    const h = e.target.dataset && e.target.dataset.h;
    if (!h) return;
    const n = new Date();
    form.lostTo.value = toLocalInput(n);
    form.lostFrom.value = toLocalInput(new Date(n - h * 3600e3));
  });

  let step = 0;
  const msg = document.getElementById('wzMsg');
  const show = () => {
    form.querySelectorAll('.wizard-step').forEach(s => s.classList.toggle('active', Number(s.dataset.step) === step));
    document.querySelectorAll('#stepper li').forEach((li, i) => { li.dataset.state = i < step ? 'done' : i === step ? 'now' : ''; });
    document.getElementById('prevBtn').style.visibility = step === 0 ? 'hidden' : 'visible';
    document.getElementById('nextBtn').innerHTML = step === WZ.length - 1 ? `${icon('check', 'sm')} Bildirimi gönder` : `İleri ${icon('arrow', 'sm')}`;
    if (step === 4) renderSummary();
    hideMsg(msg);
  };

  const validateStep = () => {
    const f = Object.fromEntries(new FormData(form));
    const errors = {};
    if (step === 0) {
      if (!f.title.trim()) errors.title = 'Kısa bir başlık yazın.';
      if (!f.categoryId) errors.categoryId = 'Bir kategori seçin.';
    }
    if (step === 1 && !f.locationId) errors.locationId = 'Kaybettiğiniz yeri seçin.';
    if (step === 2) {
      const a = new Date(f.lostFrom), b = new Date(f.lostTo), n = new Date();
      if (!f.lostFrom) errors.lostFrom = 'Başlangıç zamanını girin.';
      if (!f.lostTo) errors.lostTo = 'Bitiş zamanını girin.';
      if (f.lostFrom && a > n) errors.lostFrom = 'Gelecekte bir zaman seçilemez.';
      if (f.lostTo && b > n) errors.lostTo = 'Gelecekte bir zaman seçilemez.';
      if (f.lostFrom && f.lostTo && a > b) errors.lostTo = '"En geç", "en erken"den önce olamaz.';
      if (f.lostFrom && f.lostTo && b - a > 30 * 86400e3) errors.lostTo = 'Aralık en fazla 30 gün olabilir.';
    }
    showFieldErrors(form, errors);
    return Object.keys(errors).length === 0;
  };

  function renderSummary() {
    const f = Object.fromEntries(new FormData(form));
    const cat = lk.catById.get(Number(f.categoryId));
    const color = lk.colors.find(c => String(c.id) === f.colorId);
    const loc = lk.locById.get(Number(f.locationId));
    const row = (k, v) => `<dt>${k}</dt><dd>${v || '<span class="muted">—</span>'}</dd>`;
    document.getElementById('summary').innerHTML =
      row('Eşya', esc(f.title)) +
      row('Kategori', cat ? esc(`${lk.parentOf(cat).name} › ${cat.name}`) : '') +
      row('Renk', color ? colorSwatch(color.name) + ' ' + esc(color.name) : '') +
      row('Marka', esc(f.brand)) +
      row('Konum', loc ? esc(lk.pathOf(loc.id)) : '') +
      row('Zaman', `${fmtDateTime(localToIso(f.lostFrom))} – ${fmtDateTime(localToIso(f.lostTo))}`) +
      row('Açıklama', esc(f.description)) +
      row('Gizli ayrıntı', f.secretDetails ? `${icon('lock', 'sm')} Girildi (sadece personel görür)` : '') +
      row('Fotoğraf', photos.files().length ? `${icon('camera', 'sm')} ${photos.files().length} fotoğraf` : '');
  }

  document.getElementById('prevBtn').addEventListener('click', () => { if (step > 0) { step--; show(); } });
  document.getElementById('nextBtn').addEventListener('click', async (e) => {
    if (step < WZ.length - 1) { if (validateStep()) { step++; show(); } return; }
    const f = Object.fromEntries(new FormData(form));
    const body = {
      title: f.title.trim(), categoryId: Number(f.categoryId), colorId: f.colorId ? Number(f.colorId) : null,
      brand: f.brand.trim() || null, description: f.description.trim() || null, secretDetails: f.secretDetails.trim() || null,
      locationId: Number(f.locationId), lostFrom: localToIso(f.lostFrom), lostTo: localToIso(f.lostTo),
    };
    await busy(e.currentTarget, async () => {
      try {
        const res = await Api.post('/api/lost-reports', body);
        await uploadPhotos('lost', res.reportId, photos.files());
        reportResult(res, body.title);
        refreshBell();
      } catch (err) {
        showMsg(msg, err.message, 'bad');
        if (err.fieldErrors) { step = 0; show(); showFieldErrors(form, err.fieldErrors); }
      }
    });
  });
  show();
}

function reportResult(res, title) {
  const matched = res.matchCount > 0;
  view.innerHTML = `<div class="card result">
    <div class="big-icon" style="${matched ? '' : 'background:var(--c-info-soft);color:var(--c-info)'}">${icon(matched ? 'spark' : 'checkCircle')}</div>
    <h1 style="font-size:var(--fs-24)">${matched ? `${res.matchCount} olası eşleşme bulundu` : 'Bildiriminiz kaydedildi'}</h1>
    <p class="muted" style="max-width:52ch;margin:12px auto 0">
      ${matched ? `"${esc(title)}" için depoda benzer eşyalar var. İnceleyin; sizinkiyse "Bu benim" diyerek talep açın.`
                : `"${esc(title)}" için şu an eşleşen bir eşya yok. Benzer bir eşya bulunduğu anda size bildirim göndereceğiz.`}</p>
    <div class="row" style="justify-content:center;margin-top:24px">
      ${matched ? `<a class="btn" href="#matches">Eşleşmeleri incele ${icon('arrow', 'sm')}</a>` : `<a class="btn" href="#lost">Bildirimlerime git</a>`}
      <a class="btn secondary" href="index.html">Bulunan eşyalarda ara</a>
    </div></div>`;
}

// ---------------------------------------------------------------- Eşya buldum
function found() {
  view.innerHTML = head('Eşya buldum', 'Bulduğunuz eşyayı kaydedin; sistem onu kayıp bildirimleriyle hemen karşılaştırır.') + `
    <div class="alert info" style="margin-bottom:16px">${icon('info')}<div>Eşyayı lütfen en yakın danışma noktasına ya da Kayıp Eşya Ofisi'ne teslim edin. Sahibi kimliğiyle ofisten teslim alacak.</div></div>
    <form class="card" id="foundForm" novalidate>
      <div class="form-grid">
        <div class="field full"><label for="fTitle">Ne buldunuz? <span class="req">*</span></label>
          <input id="fTitle" name="title" maxlength="120" required placeholder="ör. Siyah kablosuz kulaklık kutusu"></div>
        <div class="field"><label>Kategori <span class="req">*</span></label><div id="fCat"></div></div>
        <div class="field"><label for="fColor">Renk</label><select id="fColor" name="colorId"></select></div>
        <div class="field"><label for="fBrand">Marka</label><input id="fBrand" name="brand" maxlength="60"></div>
        <div class="field"><label for="fAt">Ne zaman buldunuz? <span class="req">*</span></label><input id="fAt" name="foundAt" type="datetime-local" required></div>
        <div class="field full"><label for="fLoc">Nerede buldunuz? <span class="req">*</span></label><select id="fLoc" name="locationId" required></select></div>
        <div class="field full"><label for="fDesc">Açıklama (herkese açık)</label><textarea id="fDesc" name="description" maxlength="2000"></textarea></div>
        <div class="field full"><label for="fSecret">${icon('lock', 'sm')} Gizli ayrıntı</label>
          <textarea id="fSecret" name="secretDetails" maxlength="1000" placeholder="ör. İçindeki kartın üzerindeki isim"></textarea>
          <span class="hint">Herkese gösterilmez; personel sahibini doğrularken kullanır.</span></div>
        <div class="field full"><label>${icon('camera', 'sm')} Fotoğraf</label><div id="fPhotos"></div>
          <span class="hint">Fotoğraflar arama sonuçlarında herkese gösterilir. Kart, kimlik içeriği gibi gizli ayrıntıları göstermeyin.</span></div>
      </div>
      <div id="fMsg" class="hidden" style="margin-top:16px"></div>
      <div class="form-actions"><button class="btn primary" type="submit">Kaydet</button></div>
    </form>`;
  const form = document.getElementById('foundForm');
  createCategoryPicker(document.getElementById('fCat'), lk, { name: 'categoryId' });
  form.colorId.innerHTML = colorOptions(lk);
  form.locationId.innerHTML = locationOptions(lk);
  form.foundAt.value = form.foundAt.max = toLocalInput(new Date());
  const photos = createPhotoPicker(document.getElementById('fPhotos'));
  form.addEventListener('submit', (e) => submitFound(e, form, document.getElementById('fMsg'), photos));
}

async function submitFound(e, form, msg, photos) {
  e.preventDefault();
  hideMsg(msg);
  const f = Object.fromEntries(new FormData(form));
  const errors = {};
  if (!f.title.trim()) errors.title = 'Ne bulduğunuzu yazın.';
  if (!f.categoryId) errors.categoryId = 'Bir kategori seçin.';
  if (!f.locationId) errors.locationId = 'Bulduğunuz yeri seçin.';
  if (!f.foundAt) errors.foundAt = 'Zamanı girin.';
  else if (new Date(f.foundAt) > new Date()) errors.foundAt = 'Gelecekte bir zaman seçilemez.';
  showFieldErrors(form, errors);
  if (Object.keys(errors).length) return;
  const body = {
    title: f.title.trim(), categoryId: Number(f.categoryId), colorId: f.colorId ? Number(f.colorId) : null,
    brand: f.brand.trim() || null, description: f.description.trim() || null, secretDetails: f.secretDetails.trim() || null,
    locationId: Number(f.locationId), storageLocationId: f.storageLocationId ? Number(f.storageLocationId) : null,
    foundAt: localToIso(f.foundAt),
  };
  await busy(form.querySelector('button[type=submit]'), async () => {
    try {
      const res = await Api.post('/api/found-reports', body);
      const up = await uploadPhotos('found', res.reportId, photos ? photos.files() : []);
      if (photos) photos.clear();
      form.reset();
      form.foundAt.value = toLocalInput(new Date());
      showMsg(msg, `Teşekkürler! Eşya #${res.reportId} kaydedildi${up.length ? ` (${up.length} fotoğrafla)` : ''}. ` +
        (res.matchCount ? `${res.matchCount} kayıp bildirimiyle eşleşti; sahiplerine haber verildi.` : 'Şimdilik eşleşen bir kayıp bildirimi yok.'), 'ok');
    } catch (err) {
      showMsg(msg, err.message, 'bad');
      showFieldErrors(form, err.fieldErrors);
    }
  });
}

// ---------------------------------------------------------------- Bildirimlerim (kayıp)
async function lost() {
  view.innerHTML = head('Kayıp bildirimlerim', 'Açtığınız bildirimler ve her biri için bulunan eşleşme sayısı.',
    `<a class="btn" href="#report">${icon('plus', 'sm')} Yeni bildirim</a>`) + '<div id="list"></div>';
  const list = document.getElementById('list');
  await loadInto(list, {
    fetcher: () => Api.get('/api/lost-reports/mine'),
    render: (rows) => rows.length ? `<div class="table-wrap stackable"><table>
      <thead><tr><th>Eşya</th><th>Konum</th><th>Zaman aralığı</th><th>Durum</th><th class="num">Eşleşme</th><th></th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td data-label="Eşya"><b>${esc(r.title)}</b><div class="muted" style="font-size:13px">${r.color ? colorSwatch(r.color) + ' ' : ''}${esc([r.category, r.color].filter(Boolean).join(' · '))}</div>${photoStrip('lost', r.id, { label: r.title })}</td>
        <td data-label="Konum">${esc(r.location)}</td>
        <td data-label="Zaman aralığı">${fmtDateTime(r.lostFrom)}<br><span class="muted">${fmtDateTime(r.lostTo)}</span></td>
        <td data-label="Durum">${badge(r.status)}</td>
        <td data-label="Eşleşme" class="num">${r.matchCount ? `<a href="#matches">${r.matchCount}</a>` : '0'}</td>
        <td><div class="row" style="gap:4px;flex-wrap:nowrap">${r.status === 'OPEN' ? `<button class="btn ghost sm" data-photos="${r.id}" data-title="${esc(r.title)}">${icon('camera', 'sm')} Fotoğraflar</button>
          <button class="btn ghost sm" data-cancel="${r.id}" data-title="${esc(r.title)}">İptal et</button>` : ''}</div></td>
      </tr>`).join('')}</tbody></table></div>`
      : emptyState({ iconName: 'file', title: 'Henüz kayıp bildiriminiz yok', text: 'Bir eşya kaybettiyseniz bildirin; bulunduğunda haber verelim.',
          action: `<a class="btn" href="#report">Kayıp bildir</a>` }),
  });
  hydratePhotoStrips(list);
  list.querySelectorAll('[data-photos]').forEach(b => b.addEventListener('click', () =>
    managePhotos('lost', b.dataset.photos, b.dataset.title, { onChange: () => setTimeout(lost, 0) })));
  list.querySelectorAll('[data-cancel]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmBox({ title: 'Bildirimi iptal et', text: `"${b.dataset.title}" bildirimi iptal edilecek. Bu işlem geri alınamaz.`, confirmText: 'İptal et', danger: true })) return;
    try {
      await Api.post(`/api/lost-reports/${b.dataset.cancel}/cancel`);
      toast('Bildirim iptal edildi.');
      lost();
    } catch (e) { toast(e.message, 'bad'); }
  }));
}

// ---------------------------------------------------------------- Eşleşmeler
async function matches() {
  view.innerHTML = head('Eşleşmeler', 'Sistem, kayıp bildirimlerinizi bulunan eşyalarla otomatik karşılaştırır. Puan ne kadar yüksekse benzerlik o kadar fazladır.') + '<div id="list"></div>';
  const list = document.getElementById('list');
  await loadInto(list, {
    fetcher: () => Api.get('/api/matches/mine'),
    render: (items) => items.length ? items.map(matchCard).join('')
      : emptyState({ iconName: 'match', title: 'Henüz eşleşme yok', text: 'Bildiriminize benzeyen bir eşya bulunduğu anda burada görünür ve size bildirim gelir.',
          action: `<a class="btn secondary" href="index.html">Bulunan eşyalarda ara</a>` }),
  });
  hydratePhotoStrips(list);
  list.querySelectorAll('[data-claim]').forEach(b => b.addEventListener('click', () => claimMatch(b)));
  list.querySelectorAll('[data-dismiss]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmBox({ title: 'Bu eşya sizin değil mi?', text: 'Eşleşme listenizden kaldırılacak.', confirmText: 'Listeden kaldır' })) return;
    try { await Api.post(`/api/matches/${b.dataset.dismiss}/dismiss`); toast('Eşleşme kaldırıldı.'); matches(); }
    catch (e) { toast(e.message, 'bad'); }
  }));
}

function matchCard(m) {
  const canAct = m.status === 'SUGGESTED' && m.lostStatus === 'OPEN';
  return `<article class="card">
    <div class="match-card">
      <div class="score-col">${scoreRing(m.score)}${badge(m.level)}<span class="muted" style="font-size:12px">${m.rank}. aday</span></div>
      <div>
        <div class="compare">
          <div class="pane"><span class="eyebrow">Sizin bildiriminiz</span><b>${esc(m.lostTitle)}</b><span>${badge(m.lostStatus)}</span>${photoStrip('lost', m.lostReportId, { label: m.lostTitle })}</div>
          <div class="pane"><span class="eyebrow">Bulunan eşya</span>
            <b>${esc(m.foundTitle || 'Artık listede değil')}</b>
            ${m.foundCategory ? `<span class="muted">${m.foundColor ? colorSwatch(m.foundColor) + ' ' : ''}${esc([m.foundCategory, m.foundColor, m.foundBrand].filter(Boolean).join(' · '))}</span>` : ''}
            ${m.foundLocation ? `<span class="muted">${icon('pin', 'sm')} ${esc(m.foundLocation)}</span>` : ''}
            ${m.foundDate ? `<span class="muted">${icon('calendar', 'sm')} ${fmtDate(m.foundDate)}</span>` : ''}
            ${photoStrip('found', m.foundReportId, { label: m.foundTitle })}
          </div>
        </div>
        <div style="margin-top:16px">${scoreBars(m.breakdown)}</div>
        <div class="row" style="margin-top:16px">
          ${badge(m.status)}<span class="spacer"></span>
          ${canAct ? `<button class="btn ghost sm" data-dismiss="${m.matchId}">Benim değil</button>
                      <button class="btn sm" data-claim="${m.matchId}" data-title="${esc(m.foundTitle)}">Bu benim, talep et</button>`
                   : m.status === 'CONFIRMED' ? `<a class="btn secondary sm" href="#claims">Talebimi gör</a>` : ''}
        </div>
      </div>
    </div></article>`;
}

async function claimMatch(btn) {
  const values = await askForm({
    title: 'Sahiplik talebi',
    intro: `<b>${esc(btn.dataset.title)}</b> için talep açıyorsunuz. Personel açıklamanızı eşyanın gizli ayrıntılarıyla karşılaştıracak.`,
    body: `<div class="field"><label for="proofText">Eşyanın size ait olduğunu nasıl gösterirsiniz? <span class="req">*</span></label>
      <textarea id="proofText" name="proofText" required minlength="10" maxlength="2000"></textarea>
      <span class="hint">İçindekiler, iz, çizik, üzerindeki yazı gibi sadece sahibinin bilebileceği ayrıntılar (en az 10 karakter).</span></div>`,
    submitText: 'Talebi gönder',
    validate: (v) => (v.proofText || '').trim().length < 10 ? 'Açıklama en az 10 karakter olmalı.' : null,
  });
  if (!values) return;
  await busy(btn, async () => {
    try {
      await Api.post('/api/claims', { matchId: Number(btn.dataset.claim), proofText: values.proofText.trim() });
      toast('Talebiniz alındı. Personel inceledikten sonra bildirim alacaksınız.');
      location.hash = '#claims';
    } catch (e) { toast(e.message, 'bad'); }
  });
}

// ---------------------------------------------------------------- Taleplerim
async function claims() {
  view.innerHTML = head('Taleplerim', 'Sahiplik taleplerinizin durumu.') + '<div id="list"></div>';
  const list = document.getElementById('list');
  await loadInto(list, {
    fetcher: () => Api.get('/api/claims/mine'),
    render: (items) => items.length ? items.map(claimCard).join('')
      : emptyState({ iconName: 'inbox', title: 'Henüz talebiniz yok', text: 'Bir eşleşmeden ya da aramadan "Bu benim" dediğinizde talebiniz burada görünür.' }),
  });
  hydratePhotoStrips(list);
}

function claimCard(c) {
  const steps = [`<li class="done"><div class="t-title">Talep açıldı</div><div class="t-sub">${fmtDateTime(c.createdAt)}</div></li>`];
  if (c.status === 'PENDING') steps.push(`<li class="now"><div class="t-title">Personel inceliyor</div><div class="t-sub">Açıklamanız eşyanın gizli ayrıntılarıyla karşılaştırılıyor.</div></li>`);
  if (c.status === 'APPROVED') steps.push(`<li class="done"><div class="t-title">Onaylandı</div><div class="t-sub">${fmtDateTime(c.reviewedAt)}</div></li>`);
  if (c.status === 'REJECTED') steps.push(`<li class="bad"><div class="t-title">Reddedildi</div><div class="t-sub">${fmtDateTime(c.reviewedAt)}${c.rejectReason ? ' · ' + esc(c.rejectReason) : ''}</div></li>`);
  if (c.status === 'CANCELLED') steps.push(`<li><div class="t-title">İptal edildi</div></li>`);
  if (c.status === 'APPROVED') steps.push(c.handedOverAt
    ? `<li class="done"><div class="t-title">Teslim edildi</div><div class="t-sub">${fmtDateTime(c.handedOverAt)}</div></li>`
    : `<li class="now"><div class="t-title">Teslim almaya hazır</div><div class="t-sub">Kimliğinizle İstanbul Havalimanı Kayıp Eşya Ofisi'ne başvurun.</div></li>`);
  const status = c.handedOverAt ? badge('HANDED_OVER') : badge(c.status);
  return `<article class="card">
    <div class="claim-head"><div><span class="muted mono">Talep #${c.id}</span><h3 style="margin-top:4px">${esc(c.foundTitle)}</h3>${photoStrip('found', c.foundReportId, { label: c.foundTitle })}</div><div>${status}</div></div>
    <div class="compare">
      <ol class="timeline">${steps.join('')}</ol>
      <div class="pane"><span class="eyebrow">Açıklamanız</span><span>${esc(c.proofText)}</span>
        ${c.matchId ? `<span class="muted" style="font-size:12px">${icon('match', 'sm')} Eşleşmeden açıldı</span>` : ''}</div>
    </div></article>`;
}

// ---------------------------------------------------------------- Bildirimler
function notifRow(n) {
  return `<a class="notif ${n.read ? '' : 'unread'}" href="${notifLink(n)}" data-id="${n.id}" data-read="${n.read}">
    <span class="n-icon">${icon(notifIcon(n.type), 'sm')}</span>
    <span class="n-body">${esc(n.message)}<span class="n-time" style="display:block">${fmtDateTime(n.createdAt)}</span></span>
    ${n.read ? '' : `<button class="btn ghost sm" data-mark="${n.id}" aria-label="Okundu işaretle">Okundu</button>`}</a>`;
}

async function notifications() {
  view.innerHTML = head('Bildirimler', '', `<button class="btn secondary sm" id="readAll">${icon('check', 'sm')} Tümünü okundu yap</button>`) + '<div id="list"></div>';
  const list = document.getElementById('list');
  await loadInto(list, {
    fetcher: () => Api.get('/api/notifications'),
    render: (items) => items.length ? `<div class="card" style="padding:0">${items.map(notifRow).join('')}</div>`
      : emptyState({ iconName: 'bell', title: 'Bildiriminiz yok', text: 'Eşleşme bulunduğunda ve talepleriniz incelendiğinde burada görünür.' }),
  });
  list.querySelectorAll('[data-mark]').forEach(b => b.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    await Api.post(`/api/notifications/${b.dataset.mark}/read`);
    notifications(); refreshBell();
  }));
  list.querySelectorAll('.notif[data-read="false"]').forEach(a => a.addEventListener('click', () => {
    Api.post(`/api/notifications/${a.dataset.id}/read`).then(refreshBell).catch(() => {});
  }));
  document.getElementById('readAll').addEventListener('click', async (e) => {
    await busy(e.currentTarget, async () => {
      const r = await Api.post('/api/notifications/read-all');
      toast(r.updated ? `${r.updated} bildirim okundu işaretlendi.` : 'Okunmamış bildirim yok.', 'info');
      notifications(); refreshBell();
    });
  });
}

// ---------------------------------------------------------------- Profil (salt okunur)
function profile() {
  const row = (k, v) => `<dt>${k}</dt><dd>${v || '<span class="muted">—</span>'}</dd>`;
  view.innerHTML = head('Profil') + `<div class="card"><dl class="summary" style="margin:0">
    ${row('Ad soyad', esc(`${user.firstName} ${user.lastName}`))}
    ${row('E-posta', esc(user.email))}
    ${row('Telefon', esc(user.phone))}
    ${row('Hesap türü', esc(roleLabel(user.role)))}
  </dl>
  <p class="hint" style="margin-top:20px">Bilgilerinizde bir değişiklik gerekiyorsa Kayıp Eşya Ofisi ile iletişime geçin.</p></div>`;
}

init().catch(fatal);
