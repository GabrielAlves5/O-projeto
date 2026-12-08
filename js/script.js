/*
  Página inicial:
   - Hero com destaque
   - Continuar Assistindo  -> histórico real do usuário logado (player grava ao abrir)
   - Minha Lista           -> favoritos do usuário logado
   - Em Alta               -> tendências da semana (TMDB)
*/

let streamflixCatalog = [];   // destaque local + tendências
let trendingItems = [];

const typeMap = {
  serie: 'Série',
  filme: 'Filme',
  doc: 'Documentário',
  anime: 'Anime'
};

document.addEventListener('DOMContentLoaded', async () => {
  setupCarousels();
  setupCardClicks();
  setupModalEvents();

  // Favoritos e histórico já existem localmente: renderiza na hora, sem esperar a API.
  renderContinueWatching();
  renderFavorites();

  await loadCatalog();
  renderHero();
  renderTrending();

  // Mantém os carrosséis atualizados quando o usuário assiste algo ou favorita.
  document.addEventListener('streamflix:history', renderContinueWatching);
});

async function loadCatalog() {
  const local = AppState.getCatalog().filter(item => item.thumb && item.thumb.trim() !== '');
  let trending = [];

  if (typeof StreamFlixAPI !== 'undefined') {
    trending = await StreamFlixAPI.getTrending(20);
    if (!StreamFlixAPI.hasApiKey()) {
      UI.showToast('Adicione sua chave TMDB no arquivo api.js.', 'info');
    }
  }

  trendingItems = trending;
  streamflixCatalog = [...local, ...trending];
  window.streamflixCatalog = streamflixCatalog;
}

// Procura em tudo que pode estar na tela: tendências, favoritos e histórico.
function findContentById(id) {
  const n = Number(id);
  return streamflixCatalog.find(i => Number(i.id) === n)
    ?? AppState.getFavorites().find(i => Number(i.id) === n)
    ?? AppState.getHistory().map(h => h.item).find(i => Number(i.id) === n)
    ?? null;
}

/* ---------- Hero ---------- */
function getFeaturedContent() {
  const localFeatured = streamflixCatalog.find(item => item.featured && item.source !== 'tmdb');
  if (localFeatured) return localFeatured;

  const apiFeatured = streamflixCatalog.find(item => item.source === 'tmdb' && item.thumb);
  return apiFeatured ?? streamflixCatalog[0] ?? null;
}

function renderHero() {
  const featured = getFeaturedContent();
  const heroTitle = document.getElementById('hero-title');
  const heroDesc = document.getElementById('hero-desc');
  const heroBadge = document.getElementById('hero-badge');
  const heroBg = document.getElementById('hero-bg-img');

  if (!featured) {
    document.getElementById('hero-content').innerHTML = `<p class="hero-empty">Nenhum conteúdo disponível ainda.</p>`;
    return;
  }

  heroTitle.textContent = featured.title;
  heroDesc.textContent = featured.desc;
  heroBadge.textContent = featured.source === 'tmdb'
    ? `${typeMap[featured.type] ?? featured.type} · TMDB`
    : typeMap[featured.type] ?? featured.type;

  const bg = featured.backdrop || featured.thumb;
  if (bg) heroBg.style.backgroundImage = `url(${bg})`;

  document.getElementById('hero-play').addEventListener('click', () => {
    StreamPlayer.open(featured);
  });

  const favBtn = document.getElementById('hero-fav');
  favBtn.textContent = AppState.isFavorite(featured.id) ? '♥ Favoritado' : '+ Lista';

  favBtn.addEventListener('click', function () {
    const isFav = AppState.toggleFavorite(featured);
    this.textContent = isFav ? '♥ Favoritado' : '+ Lista';
    UI.showToast(isFav ? 'Adicionado aos favoritos!' : 'Removido dos favoritos.', isFav ? 'success' : 'info');
    renderFavorites();
  });
}

/* ---------- Carrosséis ---------- */
function renderContinueWatching() {
  const row = document.getElementById('continue-row');
  if (!row) return;

  const history = AppState.getHistory();

  if (!history.length) {
    row.innerHTML = `<p class="row-empty">Você ainda não começou a assistir nada. Escolha algo em <strong>Em Alta</strong> ou em <a href="explorar.html">Explorar</a>.</p>`;
    return;
  }

  row.innerHTML = history.map(({ item, season, episode }) => {
    const extra = item.type === 'serie' && season && episode ? `T${season} · E${episode}` : null;
    return UI.renderCard(item, null, extra);
  }).join('');
}

function renderFavorites() {
  const row = document.getElementById('favorites-row');
  if (!row) return;

  const favs = AppState.getFavorites();

  if (!favs.length) {
    row.innerHTML = `<p class="row-empty">Sua lista está vazia. Abra um título e toque em <strong>+ Adicionar</strong> para guardá-lo aqui.</p>`;
    return;
  }

  row.innerHTML = favs.map(item => UI.renderCard(item)).join('');
}

function renderTrending() {
  const row = document.getElementById('trending-row');
  if (!row) return;

  if (!trendingItems.length) {
    row.innerHTML = `<p class="row-empty">Não foi possível carregar os conteúdos em alta agora. Verifique sua chave TMDB e a conexão.</p>`;
    return;
  }

  row.innerHTML = trendingItems.map((item, i) => UI.renderCard(item, i + 1)).join('');
}

// Botões ‹ › de cada carrossel rolam a fileira de cards.
function setupCarousels() {
  document.querySelectorAll('.carousel').forEach(carousel => {
    const row = carousel.querySelector('.cards-row');
    const scrollBy = (dir) => row.scrollBy({ left: dir * Math.max(240, row.clientWidth * 0.8), behavior: 'smooth' });

    carousel.querySelector('.carousel-btn.prev')?.addEventListener('click', () => scrollBy(-1));
    carousel.querySelector('.carousel-btn.next')?.addEventListener('click', () => scrollBy(1));
  });
}

/* ---------- Modal de detalhes ---------- */
function setupCardClicks() {
  document.addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;

    const item = findContentById(card.dataset.id);
    if (item) openContentModal(item);
  });
}

function openContentModal(item) {
  const overlay = document.getElementById('content-modal');
  if (!overlay) return;

  const modalTitle = overlay.querySelector('#modal-title');
  const modalType = overlay.querySelector('#modal-type');
  const modalYear = overlay.querySelector('#modal-year');
  const modalRating = overlay.querySelector('#modal-rating');
  const modalGenre = overlay.querySelector('#modal-genre');
  const modalDesc = overlay.querySelector('#modal-desc');
  const watchBtn = overlay.querySelector('#modal-watch-btn');
  const favBtn = overlay.querySelector('#modal-fav-btn');

  if (modalTitle) modalTitle.textContent = item.title || 'Sem título';
  if (modalType) {
    modalType.textContent = item.source === 'tmdb'
      ? `${typeMap[item.type] ?? item.type} · TMDB`
      : typeMap[item.type] ?? item.type;
  }
  if (modalYear) modalYear.textContent = item.year || '—';
  if (modalRating) modalRating.textContent = `★ ${item.rating ?? '—'}`;
  if (modalGenre) modalGenre.textContent = item.genre || 'Sem gênero';
  if (modalDesc) modalDesc.textContent = item.desc || 'Sem descrição disponível.';

  if (watchBtn) {
    watchBtn.textContent = StreamPlayer.watchLabel(item);
    watchBtn.onclick = () => {
      overlay.classList.remove('open');
      StreamPlayer.open(item);
    };
  }

  if (favBtn) {
    favBtn.textContent = AppState.isFavorite(item.id) ? '♥ Nos Favoritos' : '+ Adicionar';

    favBtn.onclick = () => {
      const now = AppState.toggleFavorite(item);
      favBtn.textContent = now ? '♥ Nos Favoritos' : '+ Adicionar';
      UI.showToast(now ? 'Adicionado aos favoritos!' : 'Removido dos favoritos.', now ? 'success' : 'info');
      renderFavorites();
    };
  }

  overlay.classList.add('open');
}

function setupModalEvents() {
  const overlay = document.getElementById('content-modal');
  const closeBtn = document.getElementById('modal-close');

  if (!overlay) return;

  const closeModal = () => overlay.classList.remove('open');

  closeBtn?.addEventListener('click', closeModal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal();
  });
}
