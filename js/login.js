/*
  Login obrigatório com contas locais (salvas no localStorage deste navegador).
  - Criar conta: só o nome é obrigatório; e-mail e senha são opcionais.
  - Entrar: por nome ou e-mail; a senha só é pedida se a conta tiver uma.
*/
document.addEventListener('DOMContentLoaded', async () => {
  // Já está logado? Vai direto para o início.
  if (AppState.getUser()) {
    window.location.replace('index.html');
    return;
  }

  await AppState.ensureSeedAccounts();

  const $ = (id) => document.getElementById(id);

  const loginForm = $('login-form');
  const signupForm = $('signup-form');
  const idInput = $('login-id');
  const passInput = $('login-pass');
  const loginError = $('login-error');
  const loginBtn = $('login-submit');
  const toggleBtn = $('toggle-pass');

  const nameInput = $('signup-name');
  const emailInput = $('signup-email');
  const signupPass = $('signup-pass');
  const signupError = $('signup-error');
  const signupBtn = $('signup-submit');

  const showError = (el, msg) => { el.textContent = msg; el.classList.remove('hidden'); };
  const hideError = (el) => el.classList.add('hidden');

  /* ----- abas ----- */
  const setTab = (tab) => {
    const isLogin = tab === 'login';
    loginForm.classList.toggle('hidden', !isLogin);
    signupForm.classList.toggle('hidden', isLogin);
    $('tab-login').classList.toggle('active', isLogin);
    $('tab-signup').classList.toggle('active', !isLogin);
    hideError(loginError);
    hideError(signupError);
    (isLogin ? idInput : nameInput).focus();
  };

  document.querySelectorAll('.auth-tab').forEach(btn =>
    btn.addEventListener('click', () => setTab(btn.dataset.tab))
  );

  /* ----- mostrar/ocultar senha ----- */
  toggleBtn.addEventListener('click', () => {
    const hidden = passInput.getAttribute('type') === 'password';
    passInput.setAttribute('type', hidden ? 'text' : 'password');
    toggleBtn.textContent = hidden ? '🙈' : '👁';
  });

  /* ----- perfis existentes ----- */
  const renderProfiles = () => {
    const accounts = AppState.getAccounts();
    const box = $('profiles-box');
    const list = $('profiles-list');

    if (!accounts.length) { box.classList.add('hidden'); return; }

    box.classList.remove('hidden');
    list.innerHTML = '';

    accounts.forEach(acc => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'profile-chip';
      chip.dataset.name = acc.name;
      chip.title = acc.passHash ? 'Protegida por senha' : 'Sem senha — entra com um clique';

      const avatar = document.createElement('span');
      avatar.className = 'profile-avatar';
      avatar.textContent = acc.name[0].toUpperCase();

      const label = document.createElement('span');
      label.textContent = acc.name + (acc.passHash ? ' 🔒' : '');

      chip.append(avatar, label);
      list.appendChild(chip);
    });
  };

  $('profiles-list').addEventListener('click', (e) => {
    const chip = e.target.closest('.profile-chip');
    if (!chip) return;
    idInput.value = chip.dataset.name;
    hideError(loginError);
    submitLogin();
  });

  /* ----- sessão ----- */
  const startSession = (user) => {
    AppState.saveUser(user);
    UI.showToast(`Bem-vindo, ${user.name}!`, 'success');
    setTimeout(() => { window.location.href = user.role === 'admin' ? 'config.html' : 'index.html'; }, 600);
  };

  /* ----- entrar ----- */
  async function submitLogin() {
    hideError(loginError);

    const id = idInput.value.trim();
    if (!id) { showError(loginError, 'Informe seu nome ou e-mail.'); return; }

    loginBtn.disabled = true;
    loginBtn.textContent = 'Entrando...';

    const result = await AppState.authenticate(id, passInput.value);

    if (result.ok) {
      startSession(result.user);
      return;
    }

    showError(loginError, result.error);
    if (result.needsPassword) passInput.focus();
    loginBtn.disabled = false;
    loginBtn.textContent = 'Entrar';
  }

  loginForm.addEventListener('submit', (e) => { e.preventDefault(); submitLogin(); });
  [idInput, passInput].forEach(el => el.addEventListener('input', () => hideError(loginError)));

  /* ----- criar conta ----- */
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError(signupError);

    signupBtn.disabled = true;
    signupBtn.textContent = 'Criando...';

    const result = await AppState.createAccount({
      name: nameInput.value,
      email: emailInput.value,
      password: signupPass.value
    });

    if (result.ok) {
      startSession(result.user);
      return;
    }

    showError(signupError, result.error);
    signupBtn.disabled = false;
    signupBtn.textContent = 'Criar conta e entrar';
  });

  [nameInput, emailInput, signupPass].forEach(el => el.addEventListener('input', () => hideError(signupError)));

  /* ----- atalho da conta admin de demonstração ----- */
  $('fill-admin').addEventListener('click', () => {
    setTab('login');
    idInput.value = 'admin@streamflix.com';
    passInput.value = 'admin123';
    hideError(loginError);
  });

  renderProfiles();
  idInput.focus();
});
