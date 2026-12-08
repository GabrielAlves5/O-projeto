/*
  Guarda de login: todas as páginas (exceto login.html) exigem uma conta local ativa.
  Roda antes de qualquer renderização, assim que config.js é carregado.
*/
(() => {
  const page = window.location.pathname.split('/').pop() || 'index.html';
  let logged = false;
  try { logged = !!localStorage.getItem('streamflix_user'); } catch {}
  if (!logged && page !== 'login.html') {
    window.location.replace('login.html');
  }
})();

const AppState = (() => {
  const STORAGE_KEYS = {
    CATALOG: 'streamflix_catalog',
    USER: 'streamflix_user',
    ACCOUNTS: 'streamflix_accounts',
    FAVORITES: 'streamflix_favorites',
    HISTORY: 'streamflix_history',
    PROGRESS: 'streamflix_progress',
    ADBLOCK: 'streamflix_shield',
    REDIRECT: 'streamflix_redirect_guard',
    THEME: 'streamflix_theme'
  };

  const HISTORY_LIMIT = 20;

  const defaults = {
    catalog: [
      { id: 1, title: 'Cosmos Infinito', type: 'serie', genre: 'Sci-Fi', year: 2024, rating: 9.1, thumb: '', desc: 'Uma jornada épica pelos confins do universo descobrindo civilizações perdidas.', featured: true },
      { id: 2, title: 'Sombras do Passado', type: 'filme', genre: 'Drama', year: 2023, rating: 8.7, thumb: '', desc: 'Um detetive obcecado reabre um caso misterioso que mudou sua vida para sempre.', featured: false },
      { id: 3, title: 'Rindo até Chorar', type: 'serie', genre: 'Comédia', year: 2024, rating: 8.2, thumb: '', desc: 'Quatro amigos atravessam situações absurdamente engraçadas no cotidiano.', featured: false },
      { id: 4, title: 'Katana no Vento', type: 'anime', genre: 'Ação', year: 2024, rating: 9.4, thumb: '', desc: 'Uma guerreira solitária busca vingança num Japão feudal repleto de magia.', featured: false },
      { id: 5, title: 'Planeta Azul III', type: 'doc', genre: 'Documentário', year: 2024, rating: 9.6, thumb: '', desc: 'Explorando os oceanos mais profundos e criaturas nunca antes documentadas.', featured: false },
      { id: 6, title: 'Noite Eterna', type: 'filme', genre: 'Terror', year: 2023, rating: 7.9, thumb: '', desc: 'Em uma cidade sem sol, os sobreviventes enfrentam criaturas das trevas.', featured: false },
    ]
  };

  /* ---------- storage helpers ---------- */
  const readJSON = (key, fallback = null) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  const writeJSON = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  };

  // Chaves por usuário: favoritos e histórico são separados para cada conta.
  const userKey = (base) => `${base}:${getUser()?.id ?? 'guest'}`;

  /* ---------- catálogo (admin) ---------- */
  const getCatalog = () => readJSON(STORAGE_KEYS.CATALOG) ?? defaults.catalog;
  const saveCatalog = (data) => writeJSON(STORAGE_KEYS.CATALOG, data);

  /* ---------- sessão ---------- */
  const getUser = () => readJSON(STORAGE_KEYS.USER);
  const saveUser = (user) => writeJSON(STORAGE_KEYS.USER, user);
  const logout = () => {
    try { localStorage.removeItem(STORAGE_KEYS.USER); } catch {}
  };

  const isAdmin = () => {
    const u = getUser();
    return !!u && u.role === 'admin';
  };

  /* ---------- contas locais ---------- */
  const getAccounts = () => readJSON(STORAGE_KEYS.ACCOUNTS, []);
  const saveAccounts = (list) => writeJSON(STORAGE_KEYS.ACCOUNTS, list);

  // SHA-256 quando disponível (contexto seguro); fallback simples caso contrário.
  // Atenção: tudo fica no localStorage do navegador — é uma conta local, não um login de servidor.
  const hashPassword = async (text) => {
    if (!text) return '';
    try {
      if (window.crypto?.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`streamflix:${text}`));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch {}
    let h = 5381;
    for (const ch of `streamflix:${text}`) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
    return `x${h.toString(16)}`;
  };

  // Garante a conta administradora de demonstração.
  const ensureSeedAccounts = async () => {
    const accounts = getAccounts();
    if (accounts.some(a => a.role === 'admin')) return accounts;
    accounts.unshift({
      id: 'admin',
      name: 'Admin',
      email: 'admin@streamflix.com',
      passHash: await hashPassword('admin123'),
      role: 'admin',
      createdAt: Date.now()
    });
    saveAccounts(accounts);
    return accounts;
  };

  const sanitizeUser = (acc) => ({ id: acc.id, name: acc.name, email: acc.email || '', role: acc.role || 'user' });

  const findAccount = (identifier) => {
    const q = (identifier || '').trim().toLowerCase();
    if (!q) return null;
    return getAccounts().find(a =>
      a.name.toLowerCase() === q || (a.email && a.email.toLowerCase() === q)
    ) ?? null;
  };

  // E-mail e senha são opcionais. Retorna { ok, error?, user? }.
  const createAccount = async ({ name, email = '', password = '' }) => {
    name = (name || '').trim();
    email = (email || '').trim();

    if (name.length < 2) return { ok: false, error: 'Informe um nome com pelo menos 2 caracteres.' };
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'E-mail inválido.' };
    if (password && password.length < 4) return { ok: false, error: 'A senha deve ter pelo menos 4 caracteres.' };

    const accounts = getAccounts();
    if (accounts.some(a => a.name.toLowerCase() === name.toLowerCase())) {
      return { ok: false, error: 'Já existe uma conta com esse nome neste dispositivo.' };
    }
    if (email && accounts.some(a => a.email && a.email.toLowerCase() === email.toLowerCase())) {
      return { ok: false, error: 'Já existe uma conta com esse e-mail.' };
    }

    const acc = {
      id: `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name,
      email,
      passHash: password ? await hashPassword(password) : '',
      role: 'user',
      createdAt: Date.now()
    };
    accounts.push(acc);
    saveAccounts(accounts);
    return { ok: true, user: sanitizeUser(acc) };
  };

  // Retorna { ok, error?, user?, needsPassword? }.
  const authenticate = async (identifier, password = '') => {
    const acc = findAccount(identifier);
    if (!acc) return { ok: false, error: 'Conta não encontrada. Crie uma conta para continuar.' };

    if (acc.passHash) {
      if (!password) return { ok: false, needsPassword: true, error: 'Esta conta tem senha. Digite-a para entrar.' };
      if ((await hashPassword(password)) !== acc.passHash) return { ok: false, error: 'Senha incorreta.' };
    }
    return { ok: true, user: sanitizeUser(acc) };
  };

  // Altera o nome da conta logada. O id não muda, então favoritos e histórico continuam valendo.
  // Retorna { ok, error?, user? }.
  const updateProfile = ({ name }) => {
    const current = getUser();
    if (!current) return { ok: false, error: 'Sessão expirada. Entre novamente.' };

    name = (name || '').trim();
    if (name.length < 2) return { ok: false, error: 'Informe um nome com pelo menos 2 caracteres.' };

    const accounts = getAccounts();
    if (accounts.some(a => a.id !== current.id && a.name.toLowerCase() === name.toLowerCase())) {
      return { ok: false, error: 'Já existe uma conta com esse nome neste dispositivo.' };
    }

    const acc = accounts.find(a => a.id === current.id);
    if (!acc) return { ok: false, error: 'Conta não encontrada.' };

    acc.name = name;
    saveAccounts(accounts);

    const user = sanitizeUser(acc);
    saveUser(user);
    return { ok: true, user };
  };

  /* ---------- catálogo: operações do admin ---------- */
  const addContent = (item) => {
    const catalog = getCatalog();
    const newItem = { ...item, id: Date.now() };
    catalog.push(newItem);
    saveCatalog(catalog);
    return newItem;
  };

  const updateContent = (id, updates) => {
    const catalog = getCatalog();
    const idx = catalog.findIndex(c => c.id === id);
    if (idx === -1) return false;
    catalog[idx] = { ...catalog[idx], ...updates };
    saveCatalog(catalog);
    return true;
  };

  const removeContent = (id) => {
    const catalog = getCatalog().filter(c => c.id !== id);
    saveCatalog(catalog);
  };

  const getById = (id) => getCatalog().find(c => c.id === id);
  const getByType = (type) => getCatalog().filter(c => c.type === type);

  const getFeatured = () => {
    const cat = getCatalog();
    const feat = cat.find(c => c.featured);
    return feat ?? cat[0] ?? null;
  };

  /* ---------- snapshots de conteúdo ---------- */
  // Guardamos uma cópia enxuta do item para que favoritos/histórico
  // apareçam mesmo quando o item não está no catálogo carregado na página.
  const snapshot = (item) => ({
    id: item.id,
    tmdbId: item.tmdbId ?? null,
    title: item.title,
    type: item.type,
    genre: item.genre,
    year: item.year,
    rating: item.rating,
    thumb: item.thumb || '',
    backdrop: item.backdrop || '',
    desc: item.desc || '',
    source: item.source || 'admin',
    featured: false
  });

  const resolveItem = (itemOrId) => {
    if (itemOrId && typeof itemOrId === 'object') return itemOrId;
    const id = Number(itemOrId);
    const pool = [...(window.streamflixCatalog || []), ...getFavorites(), ...getHistory().map(h => h.item), ...getCatalog()];
    return pool.find(i => Number(i.id) === id) ?? null;
  };

  /* ---------- favoritos (por usuário) ---------- */
  const getFavorites = () => {
    const list = readJSON(userKey(STORAGE_KEYS.FAVORITES), []);
    return list.filter(i => i && typeof i === 'object'); // ignora formatos antigos (apenas ids)
  };
  const saveFavorites = (list) => writeJSON(userKey(STORAGE_KEYS.FAVORITES), list);
  const isFavorite = (id) => getFavorites().some(i => Number(i.id) === Number(id));

  // Aceita o item completo (preferido) ou apenas o id. Retorna true se ficou favoritado.
  const toggleFavorite = (itemOrId) => {
    const item = resolveItem(itemOrId);
    if (!item) return false;
    const favs = getFavorites();
    const idx = favs.findIndex(i => Number(i.id) === Number(item.id));
    if (idx === -1) favs.unshift(snapshot(item));
    else favs.splice(idx, 1);
    saveFavorites(favs);
    return idx === -1;
  };

  /* ---------- histórico / continuar assistindo (por usuário) ---------- */
  const getHistory = () => readJSON(userKey(STORAGE_KEYS.HISTORY), []).filter(h => h && h.item);
  const getHistoryEntry = (id) => getHistory().find(h => Number(h.item.id) === Number(id)) ?? null;

  const addHistory = (item, season = null, episode = null) => {
    if (!item) return;
    const list = getHistory().filter(h => Number(h.item.id) !== Number(item.id));
    list.unshift({ item: snapshot(item), season, episode, ts: Date.now() });
    writeJSON(userKey(STORAGE_KEYS.HISTORY), list.slice(0, HISTORY_LIMIT));
    document.dispatchEvent(new CustomEvent('streamflix:history'));
  };

  const removeHistory = (id) => {
    writeJSON(userKey(STORAGE_KEYS.HISTORY), getHistory().filter(h => Number(h.item.id) !== Number(id)));
    document.dispatchEvent(new CustomEvent('streamflix:history'));
  };

  /* ---------- último episódio assistido (por usuário, sem limite de títulos) ---------- */
  const getProgressMap = () => readJSON(userKey(STORAGE_KEYS.PROGRESS), {});

  const getProgress = (id) => {
    const p = getProgressMap()[String(id)];
    return p && p.season && p.episode ? p : null;
  };

  const setProgress = (id, season, episode) => {
    const map = getProgressMap();
    map[String(id)] = { season, episode, ts: Date.now() };
    writeJSON(userKey(STORAGE_KEYS.PROGRESS), map);
  };

  /* ---------- preferências ---------- */
  const isAdblockOn = () => readJSON(STORAGE_KEYS.ADBLOCK, true) !== false;
  const setAdblock = (on) => writeJSON(STORAGE_KEYS.ADBLOCK, !!on);

  // Anti-redirecionamento (sandbox). Desligado por padrão: o player pode recusar tocar.
  const isRedirectGuardOn = () => readJSON(STORAGE_KEYS.REDIRECT, false) === true;
  const setRedirectGuard = (on) => writeJSON(STORAGE_KEYS.REDIRECT, !!on);

  return {
    getCatalog, saveCatalog, getUser, saveUser, logout, isAdmin,
    getAccounts, ensureSeedAccounts, createAccount, authenticate, updateProfile, hashPassword,
    getFavorites, saveFavorites, toggleFavorite, isFavorite,
    getHistory, getHistoryEntry, addHistory, removeHistory, getProgress, setProgress,
    isAdblockOn, setAdblock, isRedirectGuardOn, setRedirectGuard,
    addContent, updateContent, removeContent, getById, getByType, getFeatured,
    defaults
  };
})();

const UI = (() => {
  const showToast = (msg, type = 'info') => {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    const icons = { success: '✓', error: '✕', info: '●' };
    toast.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
    toast.className = `toast ${type}`;
    requestAnimationFrame(() => {
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 3000);
    });
  };

  const getTypeTag = (type) => {
    const map = { serie: 'Série', filme: 'Filme', doc: 'Doc', anime: 'Anime' };
    return `<span class="tag tag-${type}">${map[type] ?? type}</span>`;
  };

  const renderCard = (item, rank = null, extra = null) => {
    const thumbHTML = item.thumb
      ? `<img class="card-thumb" src="${item.thumb}" alt="${item.title}" loading="lazy">`
      : `<div class="card-thumb-placeholder">
           <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="m8 21 4-4 4 4"/><path d="M12 17v4"/></svg>
           <span>${item.title}</span>
         </div>`;

    const rankBadge = rank !== null ? `<div class="rank-badge">#${rank}</div>` : '';

    return `
      <div class="card" data-id="${item.id}">
        ${rankBadge}
        ${thumbHTML}
        <div class="card-overlay">
          <div class="card-play">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
          </div>
        </div>
        <div class="card-info">
          <div class="card-title">${item.title}</div>
          <div class="card-meta">
            <span class="card-rating">★ ${item.rating}</span>
            <span>${extra ?? item.year}</span>
          </div>
        </div>
      </div>`;
  };

  const renderNavState = () => {
    const user = AppState.getUser();
    const navRight = document.getElementById('nav-right');
    if (!navRight) return;

    if (user) {
      const admin = AppState.isAdmin();
      navRight.innerHTML = `
        ${admin ? `<span class="admin-badge" style="cursor:pointer" title="Painel do administrador" onclick="window.location.href='config.html'"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>Admin</span>` : ''}
        <div class="avatar" title="Meu perfil — ${user.name}" style="cursor:pointer" onclick="window.location.href='perfil.html'">${user.name[0].toUpperCase()}</div>
        <button class="btn btn-ghost btn-sm" onclick="handleLogout()">Sair</button>`;
      const adminBar = document.getElementById('admin-bar');
      if (adminBar && admin) adminBar.classList.add('visible');
    } else {
      navRight.innerHTML = '';
    }
  };

  return { showToast, getTypeTag, renderCard, renderNavState };
})();

function handleLogout() {
  AppState.logout();
  UI.showToast('Até logo!', 'info');
  setTimeout(() => { window.location.href = 'login.html'; }, 800);
}

document.addEventListener('DOMContentLoaded', () => {
  UI.renderNavState();
  const path = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-links a').forEach(a => {
    if (a.getAttribute('href') === path) a.classList.add('active');
  });
});
