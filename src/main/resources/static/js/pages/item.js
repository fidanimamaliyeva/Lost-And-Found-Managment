// Bulunan eşya ayrıntısı (item.html?id=)
// API: GET /api/found-items/{id} (sadece v_public_found_items alanları; gizli ayrıntı yok)
//      GET /api/found-reports/{id}/photos (depodaki eşyanın fotoğrafları herkese açık)
//      POST /api/claims {foundReportId, proofText}

const content = document.getElementById('content');
const params = new URLSearchParams(location.search);
const id = Number(params.get('id'));
const back = params.get('back') || 'index.html';
let user = null;

async function init() {
  user = await getCurrentUser();
  renderChrome(user, 'home');
  if (!id) {
    content.innerHTML = emptyState({ iconName: 'search', title: 'Eşya bulunamadı', text: 'Bağlantı eksik ya da hatalı.',
      action: '<a class="btn" href="index.html">Aramaya dön</a>' });
    return;
  }
  content.innerHTML = skeletonLines(6);
  let item, lk, photos;
  try {
    [item, lk, photos] = await Promise.all([
      Api.get(`/api/found-items/${id}`), loadLookups(),
      Api.get(`/api/found-reports/${id}/photos`, { redirectOn401: false }).catch(() => []),
    ]);
  } catch (e) {
    content.innerHTML = e.status === 404
      ? emptyState({ iconName: 'box', title: 'Bu eşya artık listede değil',
          text: 'Eşya sahibine teslim edilmiş ya da kayıttan kaldırılmış olabilir.',
          action: `<a class="btn" href="${esc(back)}">Aramaya dön</a>` })
      : errorState(e.message);
    return;
  }
  document.title = `${item.title} – İST Kayıp Eşya`;
  render(item, lk, photos);
}

function render(it, lk, photos = []) {
  const claimable = it.status === 'IN_STORAGE' || it.status === 'CLAIM_PENDING';
  const cat = lk.categoryByName(it.category, it.parentCategory);
  const loc = lk.locations.find(l => l.path === it.foundLocation.replace(/ > /g, ' › '));
  const reportLink = `app.html?category=${cat ? cat.id : ''}${loc ? `&location=${loc.id}` : ''}#report`;

  content.innerHTML = `
    <nav class="crumbs" aria-label="Konum">
      <a href="${esc(back)}">${icon('back', 'sm')} Sonuçlara dön</a>
      <span>/</span><span>${esc(it.parentCategory)}</span><span>/</span><span>${esc(it.category)}</span>
    </nav>
    <div class="detail">
      <article class="card">
        <div class="detail-hero">
          ${photos.length
            ? `<button type="button" class="item-icon has-photo cover-btn" data-i="0" aria-label="Fotoğrafı büyüt"><img src="${photos[0].url}" alt="${esc(it.title)}"></button>`
            : `<span class="item-icon">${icon(categoryIconName(it.parentCategory))}</span>`}
          <div>
            <div class="row" style="gap:8px;margin-bottom:8px">${badge(it.status)}<span class="muted mono">#${it.id}</span></div>
            <h1>${esc(it.title)}</h1>
            <p class="muted" style="margin-top:6px">${esc(it.parentCategory)} › ${esc(it.category)}</p>
          </div>
        </div>
        ${photos.length > 1 ? `<div class="gallery">${photos.map((p, i) => `<button type="button" class="pstrip-thumb" data-i="${i}" aria-label="Fotoğraf ${i + 1}">
            <img src="${p.url}" alt="${esc(it.title)} ${i + 1}" loading="lazy"></button>`).join('')}</div>` : ''}
        ${it.description ? `<p style="margin-top:24px;font-size:var(--fs-18);color:var(--c-ink-2)">${esc(it.description)}</p>` : ''}
        <div class="facts">
          <div class="fact"><div class="eyebrow">Renk</div><b>${it.color ? colorSwatch(it.color) + esc(it.color) : '—'}</b></div>
          <div class="fact"><div class="eyebrow">Marka</div><b>${esc(it.brand || '—')}</b></div>
          <div class="fact"><div class="eyebrow">Bulunduğu yer</div><b>${icon('pin', 'sm')}${esc(it.foundLocation)}</b></div>
          <div class="fact"><div class="eyebrow">Bulunma tarihi</div><b>${icon('calendar', 'sm')}${fmtDate(it.foundDate)}</b></div>
        </div>
        <div class="alert info" style="margin-top:24px">${icon('lock')}<div>Eşyanın ayırt edici ayrıntıları güvenlik için gizli tutulur. Sahiplik talebinizi personel bu ayrıntılarla karşılaştırarak değerlendirir.</div></div>
      </article>

      <aside class="aside-sticky">
        <div class="card">
          <h3>Bu eşya sizin mi?</h3>
          <p class="muted" style="font-size:var(--fs-14);margin-top:8px">
            ${claimable ? 'Sahiplik talebi açın. Personel onaylarsa eşyanızı kimliğinizle Kayıp Eşya Ofisi\'nden teslim alırsınız.'
                        : 'Bu eşya için şu anda talep açılamıyor.'}</p>
          <div id="claimMsg" class="hidden" style="margin-top:16px"></div>
          ${claimable ? `<button class="btn block" id="claimBtn" style="margin-top:16px">${icon('handover', 'sm')} Bu eşya benim</button>` : ''}
          <div style="border-top:1px solid var(--c-line);margin:20px 0 16px"></div>
          <p class="muted" style="font-size:var(--fs-13)">Tam olarak sizin eşyanız değil mi? Kayıp bildirimi oluşturun; benzeri bulunduğunda haber verelim.</p>
          <a class="btn secondary block" style="margin-top:12px" href="${reportLink}">Kayıp bildirimi oluştur</a>
        </div>
      </aside>
    </div>`;

  content.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () =>
    openLightbox(photos.map(p => p.url), Number(b.dataset.i))));
  const btn = document.getElementById('claimBtn');
  if (btn) btn.addEventListener('click', () => claim(it, btn));
}

async function claim(it, btn) {
  if (!user) { goToLogin(); return; }
  const values = await askForm({
    title: 'Sahiplik talebi',
    intro: `<b>${esc(it.title)}</b> için talep açıyorsunuz. Personel açıklamanızı eşyanın gizli ayrıntılarıyla karşılaştıracak.`,
    body: `<div class="field">
        <label for="proofText">Eşyanın size ait olduğunu nasıl gösterirsiniz? <span class="req">*</span></label>
        <textarea id="proofText" name="proofText" required minlength="10" maxlength="2000"
          placeholder="ör. İçinde adıma kayıtlı bir kimlik ve iki banka kartı var; ön yüzünde küçük bir çizik var."></textarea>
        <span class="hint">İçindekiler, iz, çizik, üzerindeki yazı veya seri numarası gibi sadece sahibinin bilebileceği ayrıntılar yazın (en az 10 karakter).</span>
      </div>`,
    submitText: 'Talebi gönder',
    validate: (v) => (v.proofText || '').trim().length < 10 ? 'Açıklama en az 10 karakter olmalı.' : null,
  });
  if (!values) return;
  const box = document.getElementById('claimMsg');
  await busy(btn, async () => {
    try {
      const c = await Api.post('/api/claims', { foundReportId: it.id, proofText: values.proofText.trim() });
      showMsg(box, `Talebiniz alındı (#${c.id}). Durumunu "Panelim › Taleplerim" bölümünden takip edebilirsiniz.`, 'ok');
      btn.remove();
      toast('Talebiniz alındı.');
    } catch (e) {
      showMsg(box, e.message, 'bad');
    }
  });
}

init().catch(fatal);
