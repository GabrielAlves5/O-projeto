/*
  StreamFlix + TMDB API (catálogo, busca, temporadas e episódios).
  A reprodução fica em js/player.js (Vidly).
  Use somente a API Key v3 dentro de TMDB_API_KEY.
*/

console.log("api.js carregou!");

const TMDB_API_KEY = "53483ee626fe630e76068bf7c4f31b2e";
const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_IMG_URL = "https://image.tmdb.org/t/p/w500";
const TMDB_STILL_URL = "https://image.tmdb.org/t/p/w300";
const TMDB_BACKDROP_URL = "https://image.tmdb.org/t/p/w1280";

const StreamFlixAPI = (() => {
  const hasApiKey = () =>
    TMDB_API_KEY &&
    TMDB_API_KEY.trim().length > 8 &&
    TMDB_API_KEY !== "SUA_CHAVE_TMDB_AQUI";

  const genreMap = {
    28: "Ação",
    12: "Ação",
    16: "Anime",
    35: "Comédia",
    80: "Drama",
    99: "Documentário",
    18: "Drama",
    10751: "Drama",
    14: "Sci-Fi",
    36: "Documentário",
    27: "Terror",
    10402: "Drama",
    9648: "Terror",
    10749: "Romance",
    878: "Sci-Fi",
    10770: "Drama",
    53: "Terror",
    10752: "Ação",
    37: "Ação",
    10759: "Ação",
    10762: "Anime",
    10763: "Documentário",
    10764: "Documentário",
    10765: "Sci-Fi",
    10766: "Drama",
    10767: "Documentário",
    10768: "Ação"
  };

  const safeFetch = async (url) => {
    if (!hasApiKey()) {
      console.warn("Chave TMDB ausente ou inválida.");
      return { results: [] };
    }

    try {
      console.log("Buscando na TMDB:", url);
      const response = await fetch(url);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("Erro TMDB:", response.status, errorData);
        return { results: [] };
      }

      const data = await response.json();
      console.log("Resposta TMDB:", data);
      return data;
    } catch (error) {
      console.error("Erro ao buscar dados da TMDB:", error);
      return { results: [] };
    }
  };

  const getGenre = (ids = []) => {
    if (!ids.length) return "Drama";
    return genreMap[ids[0]] ?? "Drama";
  };

  const normalizeMovie = (movie, index = 0) => ({
    id: 900000000 + Number(movie.id),
    tmdbId: movie.id,
    mediaType: "movie",
    title: movie.title || movie.original_title || "Sem título",
    type: "filme",
    genre: getGenre(movie.genre_ids),
    year: movie.release_date ? movie.release_date.split("-")[0] : "—",
    rating: movie.vote_average ? Number(movie.vote_average.toFixed(1)) : 0,
    thumb: movie.poster_path ? `${TMDB_IMG_URL}${movie.poster_path}` : "",
    backdrop: movie.backdrop_path ? `${TMDB_BACKDROP_URL}${movie.backdrop_path}` : "",
    desc: movie.overview || "Sinopse não disponível em português.",
    featured: index === 0,
    source: "tmdb"
  });

  const normalizeSerie = (serie, index = 0) => ({
    id: 800000000 + Number(serie.id),
    tmdbId: serie.id,
    mediaType: "tv",
    title: serie.name || serie.original_name || "Sem título",
    type: "serie",
    genre: getGenre(serie.genre_ids),
    year: serie.first_air_date ? serie.first_air_date.split("-")[0] : "—",
    rating: serie.vote_average ? Number(serie.vote_average.toFixed(1)) : 0,
    thumb: serie.poster_path ? `${TMDB_IMG_URL}${serie.poster_path}` : "",
    backdrop: serie.backdrop_path ? `${TMDB_BACKDROP_URL}${serie.backdrop_path}` : "",
    desc: serie.overview || "Sinopse não disponível em português.",
    featured: index === 0,
    source: "tmdb"
  });

  const getPopularMovies = async () => {
    const data = await safeFetch(
      `${TMDB_BASE_URL}/movie/popular?api_key=${TMDB_API_KEY}&language=pt-BR&page=1`
    );

    return (data.results || [])
      .filter(item => item.poster_path)
      .slice(0, 12)
      .map(normalizeMovie);
  };

  const getTrendingMovies = async () => {
    const data = await safeFetch(
      `${TMDB_BASE_URL}/trending/movie/week?api_key=${TMDB_API_KEY}&language=pt-BR`
    );

    return (data.results || [])
      .filter(item => item.poster_path)
      .slice(0, 12)
      .map(normalizeMovie);
  };

  const getPopularSeries = async (pages = 4) => {
    const requests = Array.from({ length: pages }, (_, i) =>
      safeFetch(`${TMDB_BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}&language=pt-BR&page=${i + 1}`)
    );

    const responses = await Promise.all(requests);
    const combined = responses.flatMap(data => data.results || []);

    return combined
      .filter(item => item.poster_path)
      .map(normalizeSerie);
  };

  const searchMovies = async (query) => {
    if (!query || query.trim().length < 2) return [];

    const data = await safeFetch(
      `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&language=pt-BR&query=${encodeURIComponent(query)}&page=1`
    );

    return (data.results || [])
      .filter(item => item.poster_path)
      .slice(0, 12)
      .map(normalizeMovie);
  };

  // Em alta na semana (filmes + séries), na ordem de popularidade da TMDB.
  const getTrending = async (limit = 20) => {
    const data = await safeFetch(
      `${TMDB_BASE_URL}/trending/all/week?api_key=${TMDB_API_KEY}&language=pt-BR`
    );

    return (data.results || [])
      .filter(item => item.poster_path && (item.media_type === "movie" || item.media_type === "tv"))
      .slice(0, limit)
      .map((item, i) => item.media_type === "tv" ? normalizeSerie(item, i) : normalizeMovie(item, i));
  };

  // Busca filmes e séries ao mesmo tempo.
  const searchMulti = async (query) => {
    if (!query || query.trim().length < 2) return [];

    const data = await safeFetch(
      `${TMDB_BASE_URL}/search/multi?api_key=${TMDB_API_KEY}&language=pt-BR&query=${encodeURIComponent(query)}&page=1`
    );

    return (data.results || [])
      .filter(item => item.poster_path && (item.media_type === "movie" || item.media_type === "tv"))
      .slice(0, 20)
      .map(item => item.media_type === "tv" ? normalizeSerie(item) : normalizeMovie(item));
  };

  /* ---------- Temporadas e episódios (com imagens) ---------- */
  const seasonsCache = new Map();
  const episodesCache = new Map();

  const getSeasons = async (tmdbId) => {
    if (seasonsCache.has(tmdbId)) return seasonsCache.get(tmdbId);

    const data = await safeFetch(
      `${TMDB_BASE_URL}/tv/${tmdbId}?api_key=${TMDB_API_KEY}&language=pt-BR`
    );

    let seasons = (data.seasons || []).map(s => ({
      number: s.season_number,
      name: s.name || `Temporada ${s.season_number}`,
      episodeCount: s.episode_count || 0,
      poster: s.poster_path ? `${TMDB_IMG_URL}${s.poster_path}` : "",
      year: s.air_date ? s.air_date.split("-")[0] : ""
    }));

    // Temporada 0 costuma ser "Especiais": só aparece se não houver outra.
    const regular = seasons.filter(s => s.number > 0);
    if (regular.length) seasons = regular;

    // Séries sem poster por temporada usam o poster da série.
    const fallback = data.poster_path ? `${TMDB_IMG_URL}${data.poster_path}` : "";
    seasons = seasons.map(s => ({ ...s, poster: s.poster || fallback }));

    if (seasons.length) seasonsCache.set(tmdbId, seasons);
    return seasons;
  };

  const getEpisodes = async (tmdbId, seasonNumber) => {
    const key = `${tmdbId}:${seasonNumber}`;
    if (episodesCache.has(key)) return episodesCache.get(key);

    const data = await safeFetch(
      `${TMDB_BASE_URL}/tv/${tmdbId}/season/${seasonNumber}?api_key=${TMDB_API_KEY}&language=pt-BR`
    );

    const episodes = (data.episodes || []).map(ep => ({
      number: ep.episode_number,
      name: ep.name || `Episódio ${ep.episode_number}`,
      overview: ep.overview || "",
      runtime: ep.runtime || 0,
      airDate: ep.air_date || "",
      still: ep.still_path ? `${TMDB_STILL_URL}${ep.still_path}` : ""
    }));

    if (episodes.length) episodesCache.set(key, episodes);
    return episodes;
  };

  const getApiCatalog = async () => {
    const [popularMovies, trendingMovies, popularSeries] = await Promise.all([
      getPopularMovies(),
      getTrendingMovies(),
      getPopularSeries()
    ]);

    const joined = [...popularMovies, ...trendingMovies, ...popularSeries];
    const unique = new Map();

    joined.forEach(item => {
      if (!unique.has(item.id)) unique.set(item.id, item);
    });

    return Array.from(unique.values());
  };

  const getFullCatalog = async () => {
    const localCatalog = AppState.getCatalog().map(item => ({
      ...item,
      source: item.source || "admin"
    }));

    const apiCatalog = await getApiCatalog();
    return [...localCatalog, ...apiCatalog];
  };

  return {
    hasApiKey,
    getPopularMovies,
    getTrendingMovies,
    getPopularSeries,
    searchMovies,
    searchMulti,
    getTrending,
    getSeasons,
    getEpisodes,
    getApiCatalog,
    getFullCatalog
  };
})();

// Compatibilidade: caso algum arquivo antigo chame getPopularMovies() direto.
async function getPopularMovies() {
  return StreamFlixAPI.getPopularMovies();
}
