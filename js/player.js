/*
  StreamFlix + Vidly Player
  Reprodução via embed do Vidly (https://vidly.pro), sempre por ID do TMDB, sem chave de API:
    Filme:  https://vidly.pro/movie/{ID_TMDB}
    Série:  https://vidly.pro/tv/{ID_TMDB}/{TEMPORADA}/{EPISODIO}

  Parâmetros usados (documentados pelo Vidly):
    autoplay=1     começa a tocar assim que carrega (o Vidly padrão carrega pausado)
    color=RRGGBB   cor de destaque do player = cor de destaque escolhida no Perfil
    exit=1         mostra a seta "voltar"; o player avisa a página (VIDLY_EXIT) para fechar
    nextEpisode=0  esconde o "próximo episódio" do Vidly: a navegação é feita aqui,
                   assim o último episódio assistido fica sempre gravado corretamente

  Se o Vidly mudar as rotas, ajuste apenas EMBED_BASE_URL e buildUrl().

  TELA CHEIA
  Ao clicar em Assistir (ou em um episódio), o player entra em tela cheia. O elemento que
  vira tela cheia é a moldura do vídeo, então o botão de próximo episódio vai junto.

  ÚLTIMO EPISÓDIO
  Cada episódio reproduzido é gravado por usuário (AppState.setProgress). Ao abrir a
  série de novo, o player retoma exatamente desse episódio.

  ANTI-POP-UP (escudo de cliques e anti-redirecionamento)
  Uma página não consegue interceptar pop-ups de um iframe de outro domínio. Duas
  mitigações opcionais, nos botões do cabeçalho:
   - Escudo: camada invisível que absorve o primeiro clique sobre o vídeo.
   - Anti-redirect: roda o iframe com sandbox SEM allow-top-navigation, o que impede o
     player de redirecionar a aba inteira. Desligado por padrão, pois alguns players
     recusam tocar dentro de iframe com sandbox; se o vídeo não carregar, desligue.
  Para bloqueio completo use um bloqueador no navegador (uBlock Origin) ou o Brave.

  A interface do modal é criada aqui, então qualquer página só precisa carregar
  config.js + api.js + player.js e chamar StreamPlayer.open(item).
*/

console.log("player.js carregou!");

const StreamPlayer = (() => {
  const EMBED_BASE_URL = "https://vidly.pro";

  // Origem das mensagens (postMessage) que o Vidly envia para esta página.
  const EMBED_ORIGIN = "https://vidly.pro";

  // Sem "allow-top-navigation": o player não consegue redirecionar a aba do StreamFlix.
  const SANDBOX_FLAGS = "allow-scripts allow-same-origin allow-popups allow-forms";

  let currentItem = null;
  let currentSeason = 1;
  let currentEpisode = 1;
  let seasons = [];
  let episodes = [];
  let loadToken = 0; // evita que respostas antigas sobrescrevam a temporada atual

  const $ = (id) => document.getElementById(id);

  const escapeHTML = (text) =>
    String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const isSerie = (item) => item?.type === "serie" || item?.mediaType === "tv";

  const buildUrl = (item, season, episode) => {
    const params = new URLSearchParams({ autoplay: "1", exit: "1", nextEpisode: "0" });

    // Cor de destaque do player = cor escolhida no Perfil (se o tema estiver carregado).
    if (typeof StreamTheme !== "undefined") params.set("color", StreamTheme.accentHex());

    const path = isSerie(item)
      ? `/tv/${item.tmdbId}/${season}/${episode}`
      : `/movie/${item.tmdbId}`;

    return `${EMBED_BASE_URL}${path}?${params.toString()}`;
  };

  /* ---------- Tela cheia ---------- */
  const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;

  // Precisa ser chamada dentro de um clique do usuário (o navegador exige).
  const enterFullscreen = () => {
    const el = $("player-frame-wrap");
    if (!el || fullscreenElement() === el) return;

    const request = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!request) return; // ex.: iPhone não permite tela cheia de elementos

    try {
      const result = request.call(el);
      if (result && result.catch) result.catch(() => {});
    } catch {}
  };

  const exitFullscreen = () => {
    if (!fullscreenElement()) return;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    try {
      const result = exit?.call(document);
      if (result && result.catch) result.catch(() => {});
    } catch {}
  };

  /* ---------- DOM ---------- */
  const ensureDom = () => {
    if ($("player-modal")) return;

    const overlay = document.createElement("div");
    overlay.className = "player-overlay";
    overlay.id = "player-modal";
    overlay.innerHTML = `
      <div class="player-box">
        <div class="player-header">
          <div class="player-heading">
            <div class="player-title" id="player-title">Reproduzindo</div>
            <div class="player-subtitle" id="player-subtitle"></div>
          </div>
          <div class="player-actions">
            <button class="btn btn-ghost btn-sm" id="player-fullscreen" type="button" title="Tela cheia">⛶ Tela cheia</button>
            <button class="btn btn-ghost btn-sm adblock-toggle" id="player-redirect" type="button"></button>
            <button class="btn btn-ghost btn-sm adblock-toggle" id="player-adblock" type="button"></button>
            <button class="modal-close" id="player-close" type="button" aria-label="Fechar">✕</button>
          </div>
        </div>

        <div class="player-frame-wrap" id="player-frame-wrap">
          <button class="player-next hidden" id="player-next" type="button">Próximo episódio ▶</button>
        </div>
        <p class="player-error hidden" id="player-error"></p>

        <div class="episode-picker hidden" id="episode-picker">
          <div class="picker-label">Temporadas</div>
          <div class="season-strip" id="season-strip"></div>
          <div class="picker-label" id="episode-label">Episódios</div>
          <div class="episode-list" id="episode-list"></div>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    $("player-close").addEventListener("click", close);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && overlay.classList.contains("open") && !fullscreenElement()) close();
    });

    $("player-fullscreen").addEventListener("click", enterFullscreen);
    $("player-next").addEventListener("click", playNext);

    $("player-adblock").addEventListener("click", () => {
      AppState.setAdblock(!AppState.isAdblockOn());
      renderAdblockButton();
      // Liga/desliga o escudo sem recarregar o vídeo.
      if (AppState.isAdblockOn()) addShield(); else removeShield();
      UI.showToast(
        AppState.isAdblockOn() ? "Escudo de cliques ativado." : "Escudo de cliques desativado.",
        "info"
      );
    });

    $("player-redirect").addEventListener("click", () => {
      AppState.setRedirectGuard(!AppState.isRedirectGuardOn());
      renderAdblockButton();
      // O sandbox só vale na criação do iframe, então precisa recarregar o vídeo.
      if (currentItem) injectFrame(buildUrl(currentItem, currentSeason, currentEpisode));
      UI.showToast(
        AppState.isRedirectGuardOn()
          ? "Anti-redirecionamento ligado. Se o vídeo não carregar, desligue."
          : "Anti-redirecionamento desligado.",
        "info"
      );
    });

    $("season-strip").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-season]");
      if (btn) selectSeason(Number(btn.dataset.season));
    });

    // Clicar em um episódio = assistir: toca e entra em tela cheia.
    $("episode-list").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-episode]");
      if (!btn) return;
      playEpisode(currentSeason, Number(btn.dataset.episode));
      enterFullscreen();
    });

    // O Vidly avisa (VIDLY_EXIT) quando o usuário toca na seta "voltar" do player.
    window.addEventListener("message", (e) => {
      if (e.origin !== EMBED_ORIGIN || !currentItem) return;
      let text = "";
      try { text = typeof e.data === "string" ? e.data : JSON.stringify(e.data); } catch {}
      if (text.includes("VIDLY_EXIT")) close();
    });
  };

  // Se o player tentar redirecionar a aba inteira para um anúncio, o navegador pergunta
  // antes de sair. Só fica ativo enquanto o player está aberto.
  const leaveGuard = (e) => { e.preventDefault(); e.returnValue = ""; };

  const renderRedirectButton = () => {
    const btn = $("player-redirect");
    if (!btn) return;
    const on = AppState.isRedirectGuardOn();
    btn.textContent = on ? "🔒 Anti-redirect ligado" : "🔒 Anti-redirect desligado";
    btn.classList.toggle("is-on", on);
    btn.title = on
      ? "O player não pode redirecionar esta aba. Desligue se o vídeo não carregar."
      : "Impede que o player redirecione esta aba para anúncios (pode não funcionar em todos os players).";
  };

  const renderAdblockButton = () => {
    renderRedirectButton();
    const btn = $("player-adblock");
    if (!btn) return;
    const on = AppState.isAdblockOn();
    btn.textContent = on ? "🛡 Escudo ligado" : "🛡 Escudo desligado";
    btn.classList.toggle("is-on", on);
    btn.title = on
      ? "Um clique extra no vídeo é absorvido para evitar pop-ups de anúncio. Clique para desligar."
      : "Clique para ligar o escudo contra pop-ups.";
  };

  const removeShield = () => $("player-shield")?.remove();

  const addShield = () => {
    const wrap = $("player-frame-wrap");
    if (!wrap || !wrap.querySelector("iframe") || $("player-shield")) return;

    const shield = document.createElement("div");
    shield.id = "player-shield";
    shield.className = "player-shield";
    shield.innerHTML = "<span>🛡 Clique para liberar o player</span>";
    // Absorve só o primeiro clique e some; o clique seguinte chega ao player.
    shield.addEventListener("pointerdown", (e) => { e.preventDefault(); removeShield(); });
    wrap.appendChild(shield);
  };

  // Recria o iframe a cada carregamento (garante que nenhum áudio fique tocando em segundo plano).
  // Só o iframe e o escudo são removidos: o botão "próximo" e a tela cheia permanecem.
  const injectFrame = (url) => {
    const wrap = $("player-frame-wrap");
    if (!wrap) return;

    $("player-error")?.classList.add("hidden");
    wrap.querySelectorAll("iframe, .player-shield").forEach((n) => n.remove());

    if (!url) return;

    const frame = document.createElement("iframe");
    frame.id = "player-frame";
    frame.title = "Player Vidly";
    frame.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
    frame.setAttribute("allowfullscreen", "");
    if (AppState.isRedirectGuardOn()) frame.setAttribute("sandbox", SANDBOX_FLAGS);
    frame.src = url;
    wrap.appendChild(frame);

    if (AppState.isAdblockOn()) addShield();
  };

  const showError = (message) => {
    const box = $("player-error");
    if (!box) return;
    box.textContent = message;
    box.classList.remove("hidden");
  };

  /* ---------- Seletor de temporada / episódio ---------- */
  const imgOrPlaceholder = (src, alt, cls) =>
    src
      ? `<img class="${cls}" src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" loading="lazy">`
      : `<div class="${cls} ${cls}-empty">▶</div>`;

  const renderSeasons = () => {
    const strip = $("season-strip");
    if (!strip) return;

    strip.innerHTML = seasons.map((s) => `
      <button type="button" class="season-chip ${s.number === currentSeason ? "active" : ""}" data-season="${s.number}">
        ${imgOrPlaceholder(s.poster, s.name, "season-thumb")}
        <span class="season-name">${s.number === 0 ? "Especiais" : `Temporada ${s.number}`}</span>
        <span class="season-count">${s.episodeCount} ep.</span>
      </button>`).join("");

    strip.querySelector(".season-chip.active")?.scrollIntoView({ block: "nearest", inline: "center" });
  };

  const renderEpisodes = () => {
    const list = $("episode-list");
    if (!list) return;

    if (!episodes.length) {
      list.innerHTML = `<p class="episode-empty">Não foi possível carregar a lista de episódios desta temporada.</p>`;
      return;
    }

    const fallbackStill = seasons.find((s) => s.number === currentSeason)?.poster || currentItem?.thumb || "";

    list.innerHTML = episodes.map((ep) => {
      const active = ep.number === currentEpisode;
      const meta = [ep.runtime ? `${ep.runtime} min` : "", ep.airDate ? ep.airDate.split("-").reverse().join("/") : ""]
        .filter(Boolean).join(" · ");

      return `
        <button type="button" class="episode-card ${active ? "active" : ""}" data-episode="${ep.number}">
          <div class="episode-thumb-wrap">
            ${imgOrPlaceholder(ep.still || fallbackStill, ep.name, "episode-thumb")}
            <span class="episode-num">${ep.number}</span>
            <span class="episode-play">${active ? "Reproduzindo" : "▶"}</span>
          </div>
          <div class="episode-info">
            <div class="episode-name">${escapeHTML(ep.name)}</div>
            ${meta ? `<div class="episode-meta">${escapeHTML(meta)}</div>` : ""}
            ${ep.overview ? `<div class="episode-overview">${escapeHTML(ep.overview)}</div>` : ""}
          </div>
        </button>`;
    }).join("");

    list.querySelector(".episode-card.active")?.scrollIntoView({ block: "nearest" });
  };

  // O botão de próximo aparece só quando existe um episódio seguinte.
  const updateNextButton = () => {
    const btn = $("player-next");
    if (!btn) return;

    const hasNextInSeason = episodes.some((e) => e.number > currentEpisode);
    const idx = seasons.findIndex((s) => s.number === currentSeason);
    const hasNextSeason = idx >= 0 && idx < seasons.length - 1;

    btn.classList.toggle("hidden", !(currentItem && isSerie(currentItem) && (hasNextInSeason || hasNextSeason)));
  };

  const loadSeasonEpisodes = async (seasonNumber) => {
    const token = ++loadToken;
    $("episode-label").textContent = `Episódios · Temporada ${seasonNumber}`;
    $("episode-list").innerHTML = `<p class="episode-empty">Carregando episódios...</p>`;

    const eps = await StreamFlixAPI.getEpisodes(currentItem.tmdbId, seasonNumber);
    if (token !== loadToken) return; // o usuário já trocou de temporada ou fechou o player

    episodes = eps;
    renderEpisodes();
    updateNextButton();
  };

  const selectSeason = (seasonNumber) => {
    if (!currentItem || (seasonNumber === currentSeason && episodes.length)) return;
    currentSeason = seasonNumber;
    renderSeasons();
    loadSeasonEpisodes(seasonNumber);
  };

  // Grava o último episódio assistido e carrega o vídeo.
  const playEpisode = (season, episode) => {
    if (!currentItem) return;
    currentSeason = season;
    currentEpisode = episode;

    const ep = episodes.find((e) => e.number === episode);
    $("player-subtitle").textContent =
      `Série · T${season} E${episode}${ep ? ` · ${ep.name}` : ""}`;

    AppState.setProgress(currentItem.id, season, episode);
    AppState.addHistory(currentItem, season, episode);
    injectFrame(buildUrl(currentItem, season, episode));
    renderEpisodes();
    updateNextButton();
  };

  // Próximo episódio; ao fim da temporada, segue para o primeiro da próxima.
  const playNext = async () => {
    if (!currentItem) return;

    const next = episodes.find((e) => e.number > currentEpisode);
    if (next) { playEpisode(currentSeason, next.number); return; }

    const idx = seasons.findIndex((s) => s.number === currentSeason);
    const nextSeason = seasons[idx + 1];
    if (!nextSeason) return;

    currentSeason = nextSeason.number;
    renderSeasons();
    await loadSeasonEpisodes(nextSeason.number);
    if (currentItem) playEpisode(nextSeason.number, episodes[0]?.number ?? 1);
  };

  const setupEpisodePicker = async () => {
    const picker = $("episode-picker");
    picker.classList.remove("hidden");
    $("season-strip").innerHTML = `<p class="episode-empty">Carregando temporadas...</p>`;
    $("episode-list").innerHTML = "";

    const item = currentItem;
    seasons = StreamFlixAPI.hasApiKey() ? await StreamFlixAPI.getSeasons(item.tmdbId) : [];
    if (item !== currentItem) return; // fechou ou abriu outro título enquanto carregava

    if (!seasons.length) {
      // Sem dados da TMDB: ainda dá para assistir; mostra apenas um aviso.
      picker.classList.add("hidden");
      showError("Não foi possível carregar a lista de temporadas. O vídeo continua disponível no player.");
      return;
    }

    // Se a temporada gravada não existir mais, volta ao começo.
    if (!seasons.some((s) => s.number === currentSeason)) {
      currentSeason = seasons[0].number;
      currentEpisode = 1;
    }

    renderSeasons();
    await loadSeasonEpisodes(currentSeason);
  };

  /* ---------- API pública ---------- */

  // Último episódio gravado para o título (ou, em contas antigas, o do histórico).
  const getResume = (item) => {
    if (!item || !isSerie(item)) return null;
    const saved = AppState.getProgress(item.id) ?? AppState.getHistoryEntry(item.id);
    return saved?.season && saved?.episode ? { season: saved.season, episode: saved.episode } : null;
  };

  // Texto do botão "Assistir" dos modais.
  const watchLabel = (item) => {
    const r = getResume(item);
    return r ? `▶ Continuar T${r.season} · E${r.episode}` : "▶ Assistir";
  };

  // Deve ser chamado direto de um clique (a tela cheia exige gesto do usuário).
  const open = (item) => {
    if (!item) return;
    ensureDom();

    if (!item.tmdbId) {
      UI.showToast(
        "Esse conteúdo não tem um ID do TMDB cadastrado, então não pode ser reproduzido. O admin pode adicioná-lo em Configurações.",
        "error"
      );
      return;
    }

    currentItem = item;
    currentSeason = 1;
    currentEpisode = 1;
    seasons = [];
    episodes = [];

    // Retoma do último episódio assistido.
    const resume = getResume(item);
    if (resume) {
      currentSeason = resume.season;
      currentEpisode = resume.episode;
    }

    $("player-title").textContent = item.title || "Reproduzindo";
    $("player-subtitle").textContent = isSerie(item)
      ? `Série · T${currentSeason} E${currentEpisode}`
      : "Filme";
    $("episode-picker").classList.add("hidden");
    $("player-next").classList.add("hidden");
    renderAdblockButton();

    if (isSerie(item)) AppState.setProgress(item.id, currentSeason, currentEpisode);
    AppState.addHistory(item, isSerie(item) ? currentSeason : null, isSerie(item) ? currentEpisode : null);
    injectFrame(buildUrl(item, currentSeason, currentEpisode));

    $("player-modal").classList.add("open");
    document.body.style.overflow = "hidden";
    window.addEventListener("beforeunload", leaveGuard);

    enterFullscreen();

    if (isSerie(item)) setupEpisodePicker();
  };

  const close = () => {
    const overlay = $("player-modal");
    if (!overlay) return;

    exitFullscreen();
    overlay.classList.remove("open");
    document.body.style.overflow = "";

    loadToken++;
    window.removeEventListener("beforeunload", leaveGuard);
    injectFrame(""); // remove o iframe e para a reprodução
    $("player-next")?.classList.add("hidden");
    currentItem = null;
  };

  document.addEventListener("DOMContentLoaded", ensureDom);

  return { open, close, watchLabel, getResume };
})();
