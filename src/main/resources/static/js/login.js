// Giriş ve kayıt sayfası (login.html)
// API: POST /api/auth/login, POST /api/auth/register

const msg = document.getElementById('msg');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');

// Kayıt formu alan kuralları (common.js)
setupNameInput(document.getElementById('regFirst'));
setupNameInput(document.getElementById('regLast'), 'Lütfen soyadınızı girin. Sadece harf kullanılabilir.');
setupEmailInput(document.getElementById('regEmail'));
const phone = setupPhoneInput(document.getElementById('phoneField'));

function goHome(user) {
  location.href = isStaff(user) ? 'staff.html' : 'app.html';
}

async function init() {
  const user = await getCurrentUser();
  if (user) {
    goHome(user);
    return;
  }
  renderTopbar(null, 'login');
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg(msg);
  const body = Object.fromEntries(new FormData(loginForm));
  try {
    const user = await Api.post('/api/auth/login', body);
    goHome(user);
  } catch (err) {
    showMsg(msg, err.message, 'error');
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideMsg(msg);
  showFieldErrors(registerForm, null);
  const f = Object.fromEntries(new FormData(registerForm));

  // Gönderilmeden önce son kontrol (backend de aynı kuralları uygular)
  const errors = {};
  if (!EMAIL_REGEX.test(f.email)) {
    errors.email = 'E-posta tamamlanmamış: ad@gmail.com gibi bir adres girin.';
  }
  if (!phone.isEmpty() && !phone.isComplete()) {
    errors.phone = 'Telefon numarası eksik.';
  }
  if (Object.keys(errors).length) {
    showMsg(msg, 'Gönderilen bilgilerde hata var', 'error');
    showFieldErrors(registerForm, errors);
    return;
  }

  const body = {
    firstName: f.firstName.trim(),
    lastName: f.lastName.trim(),
    email: f.email,
    password: f.password,
    phone: f.phone || null,
  };
  try {
    await Api.post('/api/auth/register', body);
    // Kayıttan sonra doğrudan giriş yap
    const user = await Api.post('/api/auth/login', { email: body.email, password: body.password });
    goHome(user);
  } catch (err) {
    showMsg(msg, err.message, 'error');
    showFieldErrors(registerForm, err.fieldErrors);
  }
});

init().catch(e => showMsg(msg, e.message, 'error'));
