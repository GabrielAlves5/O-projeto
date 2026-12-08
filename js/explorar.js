document.addEventListener('DOMContentLoaded', async () => {
  const resultsGrid = document.getElementById('explorar-results');
  const resultsTitle = document.getElementById('explorar-results-title');
  const searchInput = document.getElementById('explorar-search');

  const typeMap = { serie: 'Série', filme: 'Filme', doc: 'Documentário', anime: 'Anime' };

  let activeGenre = null;
  let catalog = [];          // catálogo base (local + TMDB)
  let searchPool = null;     // resultados da busca na API (null = sem busca ativa)
  let searchQuery = '';

  await loadCatalog();
  refresh();
  setupGenreCards();
  setupSearch();
  setupFavList();
  setupModalEvents();

  async function loadCatalog() {
    if (typeof StreamFlixAPI !== 'undefined') {
      catalog = await StreamFlixAPI.getFullCatalog();
    } else {
      catalog = AppState.getCatalog();
    }

    // Remove conteúdos sem imagem
    catalog = catalog.filter(item => item.thumb && item.thumb.trim() !== '');
    window.streamflixCatalog = catalog;
  }

  function findContentById(id) {
    const n = Number(id);
    return (searchPool ?? []).find(i => Number(i.id) === n)
      ?? catalog.find(i => Number(i.id) === n)
      ?? AppState.getFavorites().find(i => Number(i.id) === n)
      ?? null;
  }

  /* ---------- Gêneros ---------- */
  function setupGenreCards() {
    document.querySelectorAll('.genre-card').forEach(card => {
      card.addEventListener('click', () => {
        const genre = card.dataset.genre;
        activeGenre = genre === activeGenre ? null : genre;

        document.querySelectorAll('.genre-card').forEach(c =>
          c.style.outline = c.dataset.genre === activeGenre ? '2px solid var(--accent)' : ''
        );

        refresh();
      });
    });
  }

  /* ---------- Busca (mesma lógica da antiga página Em Alta) ---------- */
  function setupSearch() {
    if (!searchInput) return;
    let debounceTimer;

    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);

      debounceTimer = setTimeout(async () => {
        searchQuery = searchInput.value.trim();

        // A partir de 3 letras, também consulta a TMDB (filmes e séries).
        if (searchQuery.length >= 3 && typeof StreamFlixAPI !== 'undefined' && StreamFlixAPI.hasApiKey()) {
          const apiResults = await StreamFlixAPI.searchMulti(searchQuery);

          // O usuário pode ter continuado digitando durante a requisição.
          if (searchInput.value.trim() !== searchQuery) return;

          searchPool = apiResults;
        } else {
          searchPool = null;
        }

        refresh();
      }, 350);
    });
  }

  // Une catálogo + resultados da API, aplica busca por texto e filtro de gênero.
  function getVisibleItems() {
    let items = catalog;

    if (searchQuery) {
      const unique = new Map();
      [...catalog, ...(searchPool ?? [])].forEach(item => unique.set(item.id, item));
      items = Array.from(unique.values());

      const q = searchQuery.toLowerCase();
      items = items.filter(c =>
        c.title.toLowerCase().includes(q) ||
        (c.genre || '').toLowerCase().includes(q)
      );
    }

    if (activeGenre) {
      const g = activeGenre.toLowerCase();
      items = items.filter(c =>
        (c.genre || '').toLowerCase() === g || (c.type || '').toLowerCase() === g
      );
    }

    return items;
  }

  function refresh() {
    const parts = [];
    if (searchQuery) parts.push(`Busca: “${searchQuery}”`);
    if (activeGenre) parts.push(`Gênero: ${activeGenre}`);
    resultsTitle.textContent = parts.length ? parts.join(' · ') : 'Todo o Catálogo';

    renderResults(getVisibleItems());
  }

  function renderResults(items) {
    if (!items.length) {
      resultsGrid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <p>Nenhum conteúdo encontrado.</p>
        </div>
      `;
      return;
    }

    resultsGrid.innerHTML = items.map(item => UI.renderCard(item)).join('');
  }

  // Um único listener cobre os cards do catálogo e da Minha Lista.
  document.querySelector('.explorar-page')?.addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;
    const item = findContentById(card.dataset.id);
    if (item) openContentModal(item);
  });

  /* ---------- Modal ---------- */
  function openContentModal(item) {
    const overlay = document.getElementById('content-modal');
    const isFav = AppState.isFavorite(item.id);

    overlay.querySelector('#modal-title').textContent = item.title;
    overlay.querySelector('#modal-type').textContent =
      item.source === 'tmdb'
        ? `${typeMap[item.type] ?? item.type} · TMDB`
        : typeMap[item.type] ?? item.type;

    overlay.querySelector('#modal-year').textContent = item.year;
    overlay.querySelector('#modal-rating').textContent = `★ ${item.rating}`;
    overlay.querySelector('#modal-genre').textContent = item.genre;
    overlay.querySelector('#modal-desc').textContent = item.desc;

    const watchBtn = overlay.querySelector('#modal-watch-btn');
    watchBtn.textContent = StreamPlayer.watchLabel(item);
    watchBtn.onclick = () => {
      overlay.classList.remove('open');
      StreamPlayer.open(item);
    };

    const favBtn = overlay.querySelector('#modal-fav-btn');
    favBtn.textContent = isFav ? '♥ Nos Favoritos' : '+ Adicionar';

    favBtn.onclick = () => {
      const now = AppState.toggleFavorite(item);
      favBtn.textContent = now ? '♥ Nos Favoritos' : '+ Adicionar';

      UI.showToast(
        now ? 'Adicionado aos favoritos!' : 'Removido dos favoritos.',
        now ? 'success' : 'info'
      );

      setupFavList();
    };

    overlay.classList.add('open');
  }

  function setupModalEvents() {
    const overlay = document.getElementById('content-modal');
    const close = () => overlay.classList.remove('open');

    document.getElementById('modal-close')?.addEventListener('click', close);
    overlay?.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay.classList.contains('open')) close();
    });
  }

  /* ---------- Minha Lista ---------- */
  function setupFavList() {
    const favSection = document.getElementById('fav-section');
    const favGrid = document.getElementById('fav-grid');
    if (!favSection || !favGrid) return;

    // Favoritos guardam o item completo, então aparecem mesmo fora do catálogo carregado.
    const favItems = AppState.getFavorites();

    if (!favItems.length) {
      favSection.classList.add('hidden');
      return;
    }

    favSection.classList.remove('hidden');
    favGrid.innerHTML = favItems.map(item => UI.renderCard(item)).join('');
  }
});
