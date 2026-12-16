// Giriş ve kayıt (login.html?mode=register&next=...)
// API: POST /api/auth/login, POST /api/auth/register

const params = new URLSearchParams(location.search);
const next = params.get('next');
const msg = document.getElementById('msg');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');

setupNameInput(document.getElementById('regFirst'));
setupNameInput(document.getElementById('regLast'), 'Lütfen soyadınızı girin. Sadece harf kullanılabilir.');
setupEmailInput(document.getElementById('regEmail'));
const phone = setupPhoneInput(document.getElementById('phoneField'));

function goHome(user) {
  // Sadece aynı sitedeki göreli adreslere dön (açık yönlendirme olmasın)
  if (next && /^[a-z]+\.html/i.test(next) && !next.startsWith('login.html')) { location.href = next; return; }
  location.href = isStaff(user) ? 'staff.html' : 'app.html';
}

function setMode(mode) {
  const reg = mode === 'register';
  document.getElementById('tabLogin').setAttribute('aria-selected', String(!reg));
  document.getElementById('tabRegister').setAttribute('aria-selected', String(reg));
  loginForm.classList.toggle('hidden', reg);
  registerForm.classList.toggle('hidden', !reg);
  hideMsg(msg);
  document.title = (reg ? 'Hesap oluştur' : 'Giriş yap') + ' – İST Kayıp Eşya';
  (reg ? registerForm : loginForm).querySelector('input').focus();
}

async function init() {
  const user = await getCurrentUser();
  if (user) { goHome(user); return; }
  renderChrome(null, 'login');
  document.getElementById('perks').innerHTML = [
    ['spark', 'Kayıp bildiriminiz bulunan eşyalarla otomatik karşılaştırılır.'],
    ['bell', 'Eşleşme çıktığında ve talebiniz onaylandığında bildirim alırsınız.'],
    ['lock', 'Sadece sizin bildiğiniz ayrıntılar gizli kalır; eşyanız güvende.'],
  ].map(([ic, t]) => `<li><span class="item-icon">${icon(ic)}</span><span>${t}</span></li>`).join('');
  document.getElementById('tabLogin').addEventListener('click', () => setMode('login'));
  document.getElementById('tabRegister').addEventListener('click', () => setMode('register'));
  if (params.get('mode') === 'register') setMode('register');
  if (next) showMsg(msg, 'Devam etmek için giriş yapın.', 'info');
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg(msg);
  const body = Object.fromEntries(new FormData(loginForm));
  if (!body.email || !body.password) { showMsg(msg, 'E-posta ve şifrenizi girin.', 'bad'); return; }
  await busy(loginForm.querySelector('button[type=submit]'), async () => {
    try {
      const user = await Api.post('/api/auth/login', body, { redirectOn401: false });
      goHome(user);
    } catch (err) {
      showMsg(msg, err.message, 'bad');
    }
  });
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg(msg);
  const f = Object.fromEntries(new FormData(registerForm));
  const errors = {};
  if (!f.firstName.trim()) errors.firstName = 'Adınızı girin.';
  if (!f.lastName.trim()) errors.lastName = 'Soyadınızı girin.';
  if (!EMAIL_REGEX.test(f.email)) errors.email = 'E-posta tamamlanmamış: ad@gmail.com gibi bir adres girin.';
  if ((f.password || '').length < 8) errors.password = 'Şifre en az 8 karakter olmalı.';
  if (!phone.isEmpty() && !phone.isComplete()) errors.phone = 'Telefon numarası eksik.';
  showFieldErrors(registerForm, errors);
  if (Object.keys(errors).length) { showMsg(msg, 'Lütfen işaretli alanları düzeltin.', 'bad'); return; }

  const body = { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email, password: f.password, phone: f.phone || null };
  await busy(registerForm.querySelector('button[type=submit]'), async () => {
    try {
      await Api.post('/api/auth/register', body, { redirectOn401: false });
      const user = await Api.post('/api/auth/login', { email: body.email, password: body.password }, { redirectOn401: false });
      goHome(user);
    } catch (err) {
      showMsg(msg, err.message, 'bad');
      showFieldErrors(registerForm, err.fieldErrors);
    }
  });
});

init().catch(fatal);
