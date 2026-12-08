/*
  Tema do site (cores personalizadas por conta, salvas localmente).

  Carregado no <head> de todas as páginas, antes da renderização, para que as cores
  salvas já apareçam no primeiro frame (sem "piscar" a cor padrão).

  O usuário escolhe códigos hexadecimais; cada um é gravado em uma variável CSS nova:
    accent -> --user-accent   (destaque: botões, links, ranking...)
    bg     -> --user-bg       (fundo do site)
    text   -> --user-text     (texto)
  e --user-on-accent (cor do texto sobre o destaque) é calculada automaticamente.
  Todas as outras cores do css/styles.css derivam dessas variáveis.
*/
const StreamTheme = (() => {
  const DEFAULTS = { accent: '#e50914', bg: '#0a0a0f', text: '#f0f0f5' };

  const VARS = { accent: '--user-accent', bg: '--user-bg', text: '--user-text' };

  const PRESETS = [
    { name: 'Padrão',  accent: '#e50914', bg: '#0a0a0f', text: '#f0f0f5' },
    { name: 'Oceano',  accent: '#2563eb', bg: '#080d17', text: '#eaf0fb' },
    { name: 'Floresta', accent: '#16a34a', bg: '#08100b', text: '#eaf5ee' },
    { name: 'Violeta', accent: '#9333ea', bg: '#0d0a14', text: '#f1ecf8' },
    { name: 'Âmbar',   accent: '#f59e0b', bg: '#100c05', text: '#f8f1e3' },
    { name: 'Rosa',    accent: '#ec4899', bg: '#140a10', text: '#f9ecf3' },
    { name: 'Claro',   accent: '#e50914', bg: '#f4f4f8', text: '#14141c' }
  ];

  // Aceita "#abc", "abc", "#aabbcc" ou "aabbcc". Retorna "#aabbcc" (minúsculo) ou null.
  const normalizeHex = (value) => {
    let v = String(value ?? '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(v)) v = v.split('').map(ch => ch + ch).join('');
    return /^[0-9a-fA-F]{6}$/.test(v) ? `#${v.toLowerCase()}` : null;
  };

  // Branco ou preto, conforme o que fica legível sobre a cor de destaque.
  const readableOn = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#0a0a0f' : '#ffffff';
  };

  const currentUserId = () => {
    try { return JSON.parse(localStorage.getItem('streamflix_user'))?.id ?? null; } catch { return null; }
  };

  const storageKey = () => {
    const id = currentUserId();
    return id ? `streamflix_theme:${id}` : null;
  };

  const load = () => {
    try {
      const key = storageKey();
      const raw = key ? JSON.parse(localStorage.getItem(key)) : null;
      return {
        accent: normalizeHex(raw?.accent) ?? DEFAULTS.accent,
        bg: normalizeHex(raw?.bg) ?? DEFAULTS.bg,
        text: normalizeHex(raw?.text) ?? DEFAULTS.text
      };
    } catch {
      return { ...DEFAULTS };
    }
  };

  // Aplica na página (sem salvar) — usado também para a prévia ao vivo.
  const apply = (theme) => {
    const root = document.documentElement.style;
    const t = { ...DEFAULTS, ...theme };

    Object.entries(VARS).forEach(([k, cssVar]) => {
      const hex = normalizeHex(t[k]);
      if (hex) root.setProperty(cssVar, hex);
    });
    root.setProperty('--user-on-accent', readableOn(normalizeHex(t.accent) ?? DEFAULTS.accent));
  };

  const save = (theme) => {
    const key = storageKey();
    if (!key) return false;
    const clean = {
      accent: normalizeHex(theme.accent) ?? DEFAULTS.accent,
      bg: normalizeHex(theme.bg) ?? DEFAULTS.bg,
      text: normalizeHex(theme.text) ?? DEFAULTS.text
    };
    try { localStorage.setItem(key, JSON.stringify(clean)); } catch { return false; }
    apply(clean);
    return true;
  };

  const reset = () => {
    const key = storageKey();
    try { if (key) localStorage.removeItem(key); } catch {}
    apply(DEFAULTS);
  };

  // Hex do destaque atual (sem "#"), para repassar ao player.
  const accentHex = () => (getComputedStyle(document.documentElement).getPropertyValue('--user-accent').trim() || DEFAULTS.accent).replace('#', '');

  apply(load());

  return { DEFAULTS, PRESETS, normalizeHex, load, apply, save, reset, accentHex };
})();
