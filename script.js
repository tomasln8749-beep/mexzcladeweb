document.addEventListener('DOMContentLoaded', () => {
  const albumsGrid = document.getElementById('albumsGrid');
  const searchInput = document.getElementById('searchInput');
  const clearSearch = document.getElementById('clearSearch');
  const resultsCount = document.getElementById('resultsCount');
  const modal = document.getElementById('imageModal');
  const modalImg = document.getElementById('modalImg');
  const modalTitle = document.getElementById('modalTitle');
  const modalArtist = document.getElementById('modalArtist');
  const downloadBtn = document.getElementById('downloadBtn');
  const closeModal = document.getElementById('closeModal');

  const viewLanding = document.getElementById('viewLanding');
  const viewDescubrir = document.getElementById('viewDescubrir');
  const viewExplorar = document.getElementById('viewExplorar');
  const openDescubrir = document.getElementById('openDescubrir');
  const openExplorar = document.getElementById('openExplorar');
  const backFromDescubrir = document.getElementById('backFromDescubrir');
  const backFromExplorar = document.getElementById('backFromExplorar');
  const discoverWall = document.getElementById('discoverWall');
  const discoverTrivia = document.getElementById('discoverTrivia');
  const triviaTitle = document.getElementById('triviaTitle');
  const triviaText = document.getElementById('triviaText');
  const triviaSource = document.getElementById('triviaSource');
  const categoryTabs = document.getElementById('categoryTabs');

  const CATEGORY_ORDER = [
    'Rock Nacional / Argentino',
    'Indie / Dream Pop / Lo-Fi',
    'Punk / Grunge / Rock Alt',
    'Post-Punk / New Wave / Clásicos',
    'Chill / Ambient / VGM',
    'Otros / Variados'
  ];

  let groupedAlbums = [];
  let activeCategory = 'all';
  let explorarInitialized = false;
  let descubrirInitialized = false;
  let previewAudio = null;
  let activePreviewButton = null;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[character]));
  }

  function getSpotifyUrl(uri, type) {
    const firstUri = String(uri || '').split(',')[0].trim();
    const prefix = `spotify:${type}:`;
    return firstUri.startsWith(prefix)
      ? `https://open.spotify.com/${type}/${firstUri.slice(prefix.length)}`
      : null;
  }

  function formatDuration(durationMs) {
    if (!Number.isFinite(durationMs) || durationMs <= 0) return '';
    const totalSeconds = Math.round(durationMs / 1000);
    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
  }

  function trackPosition(track) {
    if (!track.numeroPista || track.numeroPista < 1) return '';
    return track.numeroDisco > 1 ? `D${track.numeroDisco} · ${track.numeroPista}` : String(track.numeroPista);
  }

  function compareTracks(first, second) {
    const firstDisc = first.numeroDisco || Number.MAX_SAFE_INTEGER;
    const secondDisc = second.numeroDisco || Number.MAX_SAFE_INTEGER;
    const firstTrack = first.numeroPista || Number.MAX_SAFE_INTEGER;
    const secondTrack = second.numeroPista || Number.MAX_SAFE_INTEGER;
    return firstDisc - secondDisc || firstTrack - secondTrack || first.titulo.localeCompare(second.titulo, 'es');
  }

  function processData(data) {
    const albums = new Map();
    data.forEach((item) => {
      const key = `${String(item.album || '').trim().toLowerCase()}---${String(item.artista || '').trim().toLowerCase()}`;
      const track = {
        titulo: item.cancion || '',
        uriCancion: item.uriCancion,
        previewUrl: item.previewUrl,
        duracionMs: item.duracionMs,
        numeroDisco: item.numeroDisco,
        numeroPista: item.numeroPista,
        esExplicita: item.esExplicita,
        popularidad: item.popularidad
      };

      if (!albums.has(key)) {
        albums.set(key, {
          album: item.album,
          artista: item.artista,
          portada: item.portada,
          uriArtista: item.uri,
          uriAlbum: item.uriAlbum,
          fecha: item.fecha,
          agregadoEn: item.agregadoEn,
          categorias: new Set(item.categoria ? [item.categoria] : []),
          canciones: [track]
        });
        return;
      }

      const existing = albums.get(key);
      if (!existing.canciones.some((song) => song.titulo === track.titulo)) existing.canciones.push(track);
      if (item.categoria) existing.categorias.add(item.categoria);
      if ((existing.portada === 'N/A' || !existing.portada) && item.portada !== 'N/A') existing.portada = item.portada;
      if (!existing.uriAlbum && item.uriAlbum) existing.uriAlbum = item.uriAlbum;
      if (item.agregadoEn && (!existing.agregadoEn || item.agregadoEn > existing.agregadoEn)) existing.agregadoEn = item.agregadoEn;
    });
    return Array.from(albums.values()).map((album) => ({ ...album, canciones: album.canciones.sort(compareTracks) }));
  }

  // ---------- Preview de audio ----------

  function setPreviewButtonState(button, isPlaying) {
    button.classList.toggle('is-playing', isPlaying);
    button.setAttribute('aria-label', isPlaying ? 'Pausar vista previa' : 'Reproducir vista previa');
    button.title = isPlaying ? 'Pausar vista previa' : 'Escuchar vista previa';
    button.innerHTML = `<i class="fa-solid fa-${isPlaying ? 'pause' : 'play'}"></i>`;
  }

  function stopPreview() {
    if (previewAudio) previewAudio.pause();
    if (activePreviewButton) {
      setPreviewButtonState(activePreviewButton, false);
      activePreviewButton = null;
    }
  }

  function togglePreview(button) {
    const previewUrl = button.dataset.previewUrl;
    if (!previewUrl) return;
    if (activePreviewButton === button && previewAudio && !previewAudio.paused) {
      stopPreview();
      return;
    }

    stopPreview();
    if (!previewAudio) {
      previewAudio = new Audio();
      previewAudio.addEventListener('ended', stopPreview);
      previewAudio.addEventListener('error', stopPreview);
    }

    previewAudio.src = previewUrl;
    previewAudio.play().then(() => {
      activePreviewButton = button;
      setPreviewButtonState(button, true);
    }).catch(stopPreview);
  }

  // ---------- Modo EXPLORAR ----------

  function previewButtonHtml(track) {
    if (!track.previewUrl) return '';
    return `<button class="preview-btn" type="button" data-preview-url="${escapeHtml(track.previewUrl)}" aria-label="Reproducir vista previa de ${escapeHtml(track.titulo)}" title="Escuchar vista previa"><i class="fa-solid fa-play"></i></button>`;
  }

  function trackHtml(track) {
    const trackUrl = getSpotifyUrl(track.uriCancion, 'track');
    const title = escapeHtml(track.titulo);
    const titleHtml = trackUrl
      ? `<a href="${escapeHtml(trackUrl)}" target="_blank" rel="noopener" class="track-link" title="Abrir en Spotify">${title}</a>`
      : `<span class="track-title">${title}</span>`;
    const popularity = Number.isFinite(track.popularidad)
      ? `<span class="track-popularity" title="Popularidad en Spotify"><i class="fa-solid fa-fire"></i> ${track.popularidad}</span>`
      : '';
    const explicit = track.esExplicita ? '<span class="explicit-tag" title="Contenido explícito">E</span>' : '';
    return `<li class="track-item">
      <span class="track-position">${trackPosition(track)}</span>
      <div class="track-main">${titleHtml}<span class="track-details">${explicit}${popularity}</span></div>
      <span class="track-duration">${formatDuration(track.duracionMs)}</span>
      ${previewButtonHtml(track)}
    </li>`;
  }

  function coverSrc(album) {
    return album.portada && album.portada !== 'N/A'
      ? album.portada
      : 'https://via.placeholder.com/300/180f28/a395c4?text=Sin+Portada';
  }

  function renderAlbums(albums) {
    stopPreview();
    albumsGrid.innerHTML = '';
    resultsCount.textContent = `Mostrando ${albums.length} álbumes`;
    if (albums.length === 0) {
      albumsGrid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-compact-disc"></i><p>No se encontraron resultados para tu búsqueda.</p></div>';
      return;
    }

    albums.forEach((album) => {
      const card = document.createElement('article');
      card.className = 'album-card';
      const artistUrl = getSpotifyUrl(album.uriArtista, 'artist');
      const albumUrl = getSpotifyUrl(album.uriAlbum, 'album');
      const artistLink = artistUrl
        ? `<a href="${escapeHtml(artistUrl)}" target="_blank" rel="noopener" class="spotify-artist-link"><i class="fa-brands fa-spotify"></i> Perfil</a>`
        : '';
      const src = coverSrc(album);
      const albumLink = albumUrl
        ? `<a href="${escapeHtml(albumUrl)}" target="_blank" rel="noopener" class="action-btn spotify-action"><i class="fa-brands fa-spotify"></i> Abrir álbum</a>`
        : '';

      card.innerHTML = `
        <div class="cover-wrapper">
          <img src="${escapeHtml(src)}" alt="Portada de ${escapeHtml(album.album)}" loading="lazy">
          <div class="cover-overlay"><button class="view-btn" type="button"><i class="fa-solid fa-expand"></i> Ver portada</button></div>
        </div>
        <div class="album-content">
          <h3 class="album-title">${escapeHtml(album.album)}</h3>
          <div class="artist-name"><span>${escapeHtml(album.artista)}</span>${artistLink}</div>
          <ul class="track-list">${album.canciones.map(trackHtml).join('')}</ul>
          <div class="album-actions">
            ${albumLink}
            <a href="${escapeHtml(src)}" target="_blank" rel="noopener" download class="action-btn secondary-action"><i class="fa-solid fa-download"></i> Portada</a>
          </div>
        </div>`;

      card.querySelector('.cover-wrapper').addEventListener('click', () => openModal(src, album.album, album.artista));
      card.querySelectorAll('.preview-btn').forEach((button) => button.addEventListener('click', () => togglePreview(button)));
      albumsGrid.appendChild(card);
    });
  }

  function buildCategoryTabs() {
    const counts = new Map();
    groupedAlbums.forEach((album) => {
      album.categorias.forEach((categoria) => {
        counts.set(categoria, (counts.get(categoria) || 0) + 1);
      });
    });

    const ordered = [...CATEGORY_ORDER, ...[...counts.keys()].filter((c) => !CATEGORY_ORDER.includes(c)).sort()];
    const total = groupedAlbums.length;

    const tabs = [{ id: 'all', label: 'Todos', count: total }].concat(
      ordered.filter((c) => counts.has(c)).map((c) => ({ id: c, label: c, count: counts.get(c) }))
    );

    categoryTabs.innerHTML = '';
    tabs.forEach((tab) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cat-tab';
      button.setAttribute('role', 'tab');
      button.dataset.category = tab.id;
      button.innerHTML = `${escapeHtml(tab.label)} <span class="cat-tab-count">${tab.count}</span>`;
      if (tab.id === activeCategory) button.classList.add('is-active');
      button.addEventListener('click', () => {
        activeCategory = tab.id;
        categoryTabs.querySelectorAll('.cat-tab').forEach((el) => el.classList.toggle('is-active', el === button));
        applyFilters();
      });
      categoryTabs.appendChild(button);
    });
  }

  function applyFilters() {
    const term = searchInput.value.toLowerCase().trim();
    clearSearch.style.display = term ? 'block' : 'none';

    const filtered = groupedAlbums.filter((album) => {
      const matchesCategory = activeCategory === 'all' || album.categorias.has(activeCategory);
      if (!matchesCategory) return false;
      if (!term) return true;
      return album.artista.toLowerCase().includes(term)
        || album.album.toLowerCase().includes(term)
        || album.canciones.some((song) => song.titulo.toLowerCase().includes(term));
    });
    renderAlbums(filtered);
  }

  function initExplorar() {
    if (explorarInitialized) return;
    explorarInitialized = true;
    buildCategoryTabs();
    applyFilters();
  }

  // ---------- Modo DESCUBRIR ----------

  function shuffle(array) {
    const copy = [...array];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function discoverTileHtml(album) {
    const firstTrack = album.canciones.find((song) => song.previewUrl) || album.canciones[0];
    const albumUrl = getSpotifyUrl(album.uriAlbum, 'album');
    const trackUrl = firstTrack ? getSpotifyUrl(firstTrack.uriCancion, 'track') : null;
    const spotifyHref = albumUrl || trackUrl;
    const previewBtn = firstTrack && firstTrack.previewUrl
      ? `<button class="preview-btn discover-play" type="button" data-preview-url="${escapeHtml(firstTrack.previewUrl)}" aria-label="Previsualizar ${escapeHtml(firstTrack.titulo)}"><i class="fa-solid fa-play"></i></button>`
      : '';
    const spotifyLink = spotifyHref
      ? `<a class="discover-spotify" href="${escapeHtml(spotifyHref)}" target="_blank" rel="noopener" aria-label="Abrir en Spotify"><i class="fa-brands fa-spotify"></i></a>`
      : '';

    return `
      <img class="discover-cover" src="${escapeHtml(coverSrc(album))}" alt="Portada de ${escapeHtml(album.album)}" loading="lazy">
      <div class="discover-info">
        <strong class="discover-title">${escapeHtml(firstTrack ? firstTrack.titulo : album.album)}</strong>
        <span class="discover-sub">${escapeHtml(album.artista)} · ${escapeHtml(album.album)}</span>
        <span class="discover-cat">${escapeHtml([...album.categorias][0] || '')}</span>
        <div class="discover-actions">
          ${previewBtn}
          ${spotifyLink}
        </div>
      </div>`;
  }

  // ---------- Trivia musical — Last.fm (Descubrir) ----------

  const triviaCache = new Map();
  let triviaToken = 0;
  const LASTFM_API_KEY = '27093a8f646a5cb5eee222957c70e33c';
  const LASTFM_ENDPOINT = 'https://ws.audioscrobbler.com/2.0/';

  function normalizeTriviaText(text) {
    return String(text || '')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Last.fm adjunta "<a href=...>Read more on Last.fm</a>" al final del wiki
  function cleanLastfmSummary(html) {
    return normalizeTriviaText(String(html || '').replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' '));
  }

  // Heurística: el texto debe estar dominado por palabras funcionales en español
  function looksSpanish(text) {
    const value = String(text || '');
    const en = (value.match(/\b(the|is|are|was|were|and|of|in|for|with|his|her|their|from|that|this|an|a|to|on)\b/gi) || []).length;
    const es = (value.match(/\b(el|la|los|las|de|del|en|y|es|son|una|un|que|su|sus|con|por|para|más|como|entre|sobre|también|durante|tras|al|se|lo)\b/gi) || []).length;
    return es >= en;
  }

  function trimToSentences(text, maxSentences = 4) {
    const clean = normalizeTriviaText(text);
    if (!clean) return '';
    const sentences = clean.match(/[^.!?]+[.!?]+["'”)\]]*\s*/g) || [clean];
    let result = '';
    for (const sentence of sentences.slice(0, maxSentences)) {
      if (result && (result + sentence).length > 380) break;
      result += sentence;
    }
    result = result.trim() || clean.slice(0, 380);
    return result.length > 380 ? `${result.slice(0, 377).trimEnd()}…` : result;
  }

  async function lastfmGet(method, params = {}) {
    const query = new URLSearchParams({
      method,
      api_key: LASTFM_API_KEY,
      format: 'json',
      ...params
    });
    // lang por defecto 'es'; pasar lang: null lo omite por completo
    if (params.lang === null) query.delete('lang');
    else if (!params.lang) query.set('lang', 'es');

    try {
      const response = await fetch(`${LASTFM_ENDPOINT}?${query.toString()}`);
      if (!response.ok) {
        console.warn(`Last.fm ${method}: HTTP ${response.status}`);
        return null;
      }
      const data = await response.json().catch(() => null);
      if (!data) {
        console.warn(`Last.fm ${method}: respuesta inválida`);
        return null;
      }
      if (data.error) {
        console.warn(`Last.fm ${method}:`, data.message || `error ${data.error}`);
        return null;
      }
      return data;
    } catch (error) {
      console.warn(`Last.fm ${method}:`, error);
      return null;
    }
  }

  function asArray(value) {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  function formatCount(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return '';
    if (number >= 1e6) return `${(number / 1e6).toFixed(1).replace('.', ',')} M`;
    if (number >= 1e3) return `${(number / 1e3).toFixed(1).replace('.', ',')} mil`;
    return String(number);
  }

  // Jerarquía: 1) wiki del álbum (es) → 2) bio del artista (es) →
  // 3) bio del artista sin idioma → 4) géneros + oyentes de Last.fm
  async function findLastfmInfo(album) {
    // Paso 1: resumen wiki del álbum en español
    const albumData = await lastfmGet('album.getinfo', { artist: album.artista, album: album.album, autocorrect: 1 });
    const albumInfo = albumData && albumData.album ? albumData.album : null;
    const albumWiki = cleanLastfmSummary(albumInfo && albumInfo.wiki && albumInfo.wiki.summary);
    if (albumWiki && looksSpanish(albumWiki)) {
      return {
        title: albumInfo.name || album.album,
        subtitle: albumInfo.artist || album.artista,
        url: albumInfo.url || '',
        text: albumWiki
      };
    }

    // Paso 2: biografía del artista en español
    const artistDataEs = await lastfmGet('artist.getinfo', { artist: album.artista, autocorrect: 1 });
    let artistInfo = artistDataEs && artistDataEs.artist ? artistDataEs.artist : null;
    const bioEs = cleanLastfmSummary(artistInfo && artistInfo.bio && artistInfo.bio.summary);
    if (bioEs && looksSpanish(bioEs)) {
      return {
        title: artistInfo.name || album.artista,
        subtitle: 'Biografía del artista',
        url: artistInfo.url || '',
        text: bioEs
      };
    }

    // Paso 3: biografía principal del artista (sin parametro lang)
    const artistData = await lastfmGet('artist.getinfo', { artist: album.artista, autocorrect: 1, lang: null });
    const artistInfoDefault = artistData && artistData.artist ? artistData.artist : null;
    if (artistInfoDefault) artistInfo = artistInfoDefault;
    const bio = cleanLastfmSummary(artistInfo && artistInfo.bio && artistInfo.bio.summary);
    if (bio) {
      return {
        title: artistInfo.name || album.artista,
        subtitle: 'Biografía del artista',
        url: artistInfo.url || '',
        text: bio
      };
    }

    // Paso 4: géneros (tags) + oyentes — siempre hay datos reales de Last.fm
    if (artistInfo) {
      const genres = asArray(artistInfo.tags && artistInfo.tags.tag)
        .map((tag) => tag && tag.name)
        .filter(Boolean)
        .slice(0, 6);
      const listeners = formatCount(artistInfo.stats && artistInfo.stats.listeners);
      const parts = [];
      if (genres.length) parts.push(`Géneros: ${genres.join(', ')}`);
      if (listeners) parts.push(`Oyentes: ${listeners}`);
      if (parts.length) {
        return {
          title: artistInfo.name || album.artista,
          subtitle: 'Datos del artista en Last.fm',
          url: artistInfo.url || '',
          text: parts.join(' · ')
        };
      }
    }

    return null;
  }

  function renderTrivia(info, album) {
    triviaTitle.textContent = info.subtitle && info.title !== info.subtitle
      ? `${info.title} — ${info.subtitle}`
      : info.title;
    triviaText.textContent = trimToSentences(info.text, 4);
    if (info.url) {
      triviaSource.href = info.url;
      triviaSource.hidden = false;
    } else {
      triviaSource.hidden = true;
    }
  }

  function updateDiscoverTrivia(album) {
    if (!album) return;
    const key = `${album.artista}|${album.album}`.toLowerCase();
    triviaToken += 1;
    const token = triviaToken;

    discoverTrivia.hidden = false;
    triviaTitle.textContent = album.album;
    triviaText.textContent = 'Buscando datos…';
    triviaSource.hidden = true;

    if (triviaCache.has(key)) {
      renderTrivia(triviaCache.get(key), album);
      return;
    }

    findLastfmInfo(album).then((info) => {
      if (token !== triviaToken) return;
      if (info) {
        triviaCache.set(key, info);
        renderTrivia(info, album);
      } else {
        triviaTitle.textContent = `${album.album} — ${album.artista}`;
        triviaText.textContent = 'Sin reseña registrada en el archivo para este lanzamiento.';
        triviaSource.hidden = true;
      }
    });
  }

  function initDescubrir() {
    if (descubrirInitialized) return;
    descubrirInitialized = true;

    const tiles = shuffle(groupedAlbums);
    discoverWall.innerHTML = tiles.map((album) => {
      const tile = document.createElement('article');
      tile.className = 'discover-tile';
      tile.innerHTML = discoverTileHtml(album);
      return tile.outerHTML;
    }).join('');

    const tileElements = [...discoverWall.querySelectorAll('.discover-tile')];
    tileElements.forEach((tile, index) => { tile._album = tiles[index]; });

    // Delegación: preview y links dentro del muro
    discoverWall.addEventListener('click', (event) => {
      const playButton = event.target.closest('.discover-play');
      if (playButton) {
        event.preventDefault();
        togglePreview(playButton);
      }
    });

    // Tile activo = el más centrado en el viewport del muro
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            discoverWall.querySelectorAll('.discover-tile.is-active').forEach((el) => el.classList.remove('is-active'));
            entry.target.classList.add('is-active');
            updateDiscoverTrivia(entry.target._album);
          }
        });
      }, { root: discoverWall, threshold: 0.6 });
      tileElements.forEach((tile) => observer.observe(tile));
    }
  }

  // ---------- Navegación entre vistas ----------

  function showView(view) {
    [viewLanding, viewDescubrir, viewExplorar].forEach((el) => { el.hidden = el !== view; });
    window.scrollTo({ top: 0 });
  }

  openDescubrir.addEventListener('click', () => { initDescubrir(); showView(viewDescubrir); });
  openExplorar.addEventListener('click', () => { initExplorar(); showView(viewExplorar); });
  backFromDescubrir.addEventListener('click', () => showView(viewLanding));
  backFromExplorar.addEventListener('click', () => showView(viewLanding));

  // ---------- Modal / búsqueda ----------

  function openModal(source, title, artist) {
    modalImg.src = source;
    modalTitle.textContent = title;
    modalArtist.textContent = artist;
    downloadBtn.href = source;
    modal.style.display = 'flex';
  }

  closeModal.addEventListener('click', () => { modal.style.display = 'none'; });
  window.addEventListener('click', (event) => { if (event.target === modal) modal.style.display = 'none'; });

  searchInput.addEventListener('input', applyFilters);
  clearSearch.addEventListener('click', () => {
    searchInput.value = '';
    applyFilters();
  });

  function supabaseRowToTrack(row) {
    return {
      artista: row.artista,
      album: row.album,
      cancion: row.cancion,
      fecha: row.fecha || '',
      portada: row.portada || '',
      uri: row.uri || '',
      uriCancion: row.uri_cancion,
      uriAlbum: row.uri_album || '',
      previewUrl: row.preview_url || '',
      duracionMs: row.duracion_ms || 0,
      numeroDisco: row.numero_disco || 1,
      numeroPista: row.numero_pista || 0,
      esExplicita: !!row.es_explicita,
      popularidad: row.popularidad || 0,
      isrc: row.isrc || '',
      agregadoEn: row.agregado_en || '',
      categoria: row.categoria || 'Otros / Variados'
    };
  }

  async function loadTracksFromSupabase() {
    try {
      if (typeof supabaseClient === 'undefined') return null;
      const { data, error } = await supabaseClient
        .from('tracks')
        .select('*')
        .order('agregado_en', { ascending: false })
        .limit(10000);
      if (error || !data || !data.length) return null;
      return data.map(supabaseRowToTrack);
    } catch (error) {
      console.warn('Supabase no disponible, usando data.js:', error);
      return null;
    }
  }

  async function initMusic() {
    const remoteTracks = await loadTracksFromSupabase();
    const source = remoteTracks || (typeof cancionesData !== 'undefined' ? cancionesData : null);
    if (source) {
      groupedAlbums = processData(source);
      if (explorarInitialized) applyFilters();
    } else {
      resultsCount.textContent = 'Error: no se encontró la colección musical.';
    }
  }

  initMusic();
});
