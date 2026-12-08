/*
  Perfil: troca de nome e cores do site (salvas localmente, por conta).
  As cores usam o StreamTheme (js/theme.js), que grava cada hexadecimal em uma
  variável CSS própria (--user-accent, --user-bg, --user-text).
*/
document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const FIELDS = ['accent', 'bg', 'text'];

  let saved = StreamTheme.load();   // o que está gravado
  let draft = { ...saved };         // o que está na tela (prévia)

  const showError = (el, msg) => { el.textContent = msg; el.classList.remove('hidden'); };
  const hideError = (el) => el.classList.add('hidden');

  /* ---------- Nome ---------- */
  const renderIdentity = () => {
    const user = AppState.getUser();
    if (!user) return;

    $('perfil-avatar').textContent = user.name[0].toUpperCase();
    $('perfil-name').value = user.name;
    $('perfil-meta').innerHTML = `
      <strong></strong><br>
      ${user.email ? '' : ''}<span></span>`;
    $('perfil-meta').querySelector('strong').textContent = user.name;
    $('perfil-meta').querySelector('span').textContent =
      `${user.role === 'admin' ? 'Administrador' : 'Conta local'}${user.email ? ' · ' + user.email : ''}`;
  };

  $('name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    hideError($('name-error'));

    const result = AppState.updateProfile({ name: $('perfil-name').value });
    if (!result.ok) { showError($('name-error'), result.error); return; }

    renderIdentity();
    UI.renderNavState();
    UI.showToast('Nome atualizado!', 'success');
  });

  $('perfil-name').addEventListener('input', () => hideError($('name-error')));

  /* ---------- Cores ---------- */
  const syncInputs = () => {
    FIELDS.forEach(k => {
      $(`pick-${k}`).value = draft[k];
      $(`hex-${k}`).value = draft[k];
      $(`hex-${k}`).classList.remove('invalid');
    });
  };

  const preview = () => StreamTheme.apply(draft);

  FIELDS.forEach(k => {
    // Seletor visual -> campo de texto
    $(`pick-${k}`).addEventListener('input', (e) => {
      draft[k] = e.target.value;
      $(`hex-${k}`).value = draft[k];
      $(`hex-${k}`).classList.remove('invalid');
      hideError($('color-error'));
      preview();
    });

    // Campo de texto (hexadecimal) -> seletor; só aplica quando o código é válido
    $(`hex-${k}`).addEventListener('input', (e) => {
      const hex = StreamTheme.normalizeHex(e.target.value);
      e.target.classList.toggle('invalid', !hex && e.target.value.trim() !== '');
      if (!hex) return;
      draft[k] = hex;
      $(`pick-${k}`).value = hex;
      hideError($('color-error'));
      preview();
    });

    // Ao sair do campo, normaliza (ex.: "f00" -> "#ff0000") ou volta ao último valor válido.
    $(`hex-${k}`).addEventListener('blur', (e) => {
      const typed = e.target.value.trim();
      if (typed && !StreamTheme.normalizeHex(typed)) {
        showError($('color-error'), `"${typed}" não é um hexadecimal válido (use o formato #rrggbb). Mantive ${draft[k]}.`);
      }
      e.target.value = draft[k];
      e.target.classList.remove('invalid');
    });
  });

  $('preset-list').innerHTML = StreamTheme.PRESETS.map((p, i) => `
    <button type="button" class="preset-chip" data-i="${i}">
      <span class="preset-dot" style="background:${p.accent};box-shadow:inset 0 0 0 6px ${p.bg}"></span>${p.name}
    </button>`).join('');

  $('preset-list').addEventListener('click', (e) => {
    const chip = e.target.closest('.preset-chip');
    if (!chip) return;
    const { accent, bg, text } = StreamTheme.PRESETS[Number(chip.dataset.i)];
    draft = { accent, bg, text };
    hideError($('color-error'));
    syncInputs();
    preview();
  });

  $('save-colors').addEventListener('click', () => {
    const invalid = FIELDS.find(k => !StreamTheme.normalizeHex($(`hex-${k}`).value));
    if (invalid) {
      $(`hex-${invalid}`).classList.add('invalid');
      showError($('color-error'), 'Há um código hexadecimal inválido. Use o formato #rrggbb (ex.: #e50914).');
      return;
    }

    if (StreamTheme.save(draft)) {
      saved = { ...draft };
      UI.showToast('Cores salvas!', 'success');
    } else {
      showError($('color-error'), 'Não foi possível salvar as cores neste navegador.');
    }
  });

  $('reset-colors').addEventListener('click', () => {
    StreamTheme.reset();
    saved = { ...StreamTheme.DEFAULTS };
    draft = { ...saved };
    syncInputs();
    hideError($('color-error'));
    UI.showToast('Cores padrão restauradas.', 'info');
  });

  // Se sair sem salvar, a prévia some na próxima página (apenas o salvo é aplicado).
  renderIdentity();
  syncInputs();
});
