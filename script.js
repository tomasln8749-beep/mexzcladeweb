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
  const discoverStage = document.getElementById('discoverStage');
  const protoSwitcher = document.querySelector('.proto-switcher');
  const protoPanes = [...document.querySelectorAll('[data-proto-pane]')];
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
  let protoVersion = 'v1';
  let discoverAlbums = [];
  const protoInited = new Set();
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
      const key = `${item.album.trim().toLowerCase()}---${item.artista.trim().toLowerCase()}`;
      const track = {
        titulo: item.cancion,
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
      const row = activePreviewButton.closest('.v5-row');
      if (row) {
        const fill = row.querySelector('.v5-progress-fill');
        const time = row.querySelector('.v5-time');
        if (fill) fill.style.width = '0%';
        if (time) time.textContent = '';
        row.querySelectorAll('.discover-play').forEach((btn) => setPreviewButtonState(btn, false));
      }
      setPreviewButtonState(activePreviewButton, false);
      activePreviewButton = null;
    }
  }

  function formatClock(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  function updatePreviewProgress() {
    const row = activePreviewButton && activePreviewButton.closest('.v5-row');
    if (!row || !previewAudio) return;
    const fill = row.querySelector('.v5-progress-fill');
    const time = row.querySelector('.v5-time');
    const duration = previewAudio.duration;
    if (fill && Number.isFinite(duration) && duration > 0) {
      fill.style.width = `${Math.min(100, (previewAudio.currentTime / duration) * 100)}%`;
    }
    if (time && Number.isFinite(duration)) {
      time.textContent = `${formatClock(previewAudio.currentTime)} / ${formatClock(duration)}`;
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
      previewAudio.addEventListener('timeupdate', updatePreviewProgress);
    }

    previewAudio.src = previewUrl;
    previewAudio.play().then(() => {
      activePreviewButton = button;
      setPreviewButtonState(button, true);
      const row = button.closest('.v5-row');
      if (row) {
        row.querySelectorAll('.discover-play').forEach((btn) => {
          if (btn !== button) setPreviewButtonState(btn, true);
        });
      }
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

  // Datos resumidos por álbum para los prototipos
  function protoMeta(album, index) {
    const firstTrack = album.canciones.find((song) => song.previewUrl) || album.canciones[0];
    const albumUrl = getSpotifyUrl(album.uriAlbum, 'album');
    const trackUrl = firstTrack ? getSpotifyUrl(firstTrack.uriCancion, 'track') : null;
    return {
      index,
      cover: coverSrc(album),
      title: firstTrack ? firstTrack.titulo : album.album,
      artist: album.artista,
      albumName: album.album,
      cat: [...album.categorias][0] || '',
      tracks: album.canciones.length,
      duration: firstTrack ? formatDuration(firstTrack.duracionMs) : '',
      previewUrl: firstTrack ? firstTrack.previewUrl : '',
      spotify: albumUrl || trackUrl
    };
  }

  function protoActions(meta, btnClass = '') {
    const play = meta.previewUrl
      ? `<button class="preview-btn discover-play ${btnClass}" type="button" data-preview-url="${escapeHtml(meta.previewUrl)}" aria-label="Previsualizar ${escapeHtml(meta.title)}"><i class="fa-solid fa-play"></i></button>`
      : '';
    const spotify = meta.spotify
      ? `<a class="discover-spotify ${btnClass}" href="${escapeHtml(meta.spotify)}" target="_blank" rel="noopener" aria-label="Abrir ${escapeHtml(meta.albumName)} en Spotify"><i class="fa-brands fa-spotify"></i></a>`
      : '';
    return `<div class="proto-actions">${play}${spotify}</div>`;
  }

  function protoInfoHtml(meta) {
    return `
      <div class="proto-info-main">
        <strong class="proto-info-title">${escapeHtml(meta.title)}</strong>
        <span class="proto-info-sub">${escapeHtml(meta.artist)} — ${escapeHtml(meta.albumName)}</span>
        <span class="proto-info-meta">${escapeHtml(meta.cat)} · ${meta.tracks} temas${meta.duration ? ` · ${escapeHtml(meta.duration)}` : ''}</span>
      </div>
      ${protoActions(meta)}`;
  }

  // Detecta el ítem más cercano al centro del scroll y delega cambios
  function bindCenterTrack(scroller, itemSelector, onActive) {
    const items = [...scroller.querySelectorAll(itemSelector)];
    let activeIndex = -1;
    let frame = null;

    const update = () => {
      frame = null;
      const rect = scroller.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      let bestIndex = -1;
      let bestDist = Infinity;

      items.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const dist = Math.hypot((r.left + r.width / 2) - centerX, (r.top + r.height / 2) - centerY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = i;
        }
      });

      items.forEach((el, i) => el.classList.toggle('is-active', i === bestIndex));
      if (bestIndex !== -1 && bestIndex !== activeIndex) {
        activeIndex = bestIndex;
        onActive(bestIndex, items[bestIndex]);
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    scroller.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return { refresh: update, items };
  }

  // ---------- V1: Cover Flow 3D ----------

  function buildV1(metas) {
    return `
      <div class="v1-viewport">
        <div class="v1-track proto-scroll" data-orient="x">
          ${metas.map((m) => `<figure class="v1-item"><img src="${escapeHtml(m.cover)}" alt="Portada de ${escapeHtml(m.albumName)}" loading="lazy"></figure>`).join('')}
        </div>
        <div class="v1-info proto-detail"></div>
      </div>`;
  }

  function initV1(pane) {
    const track = pane.querySelector('.v1-track');
    const info = pane.querySelector('.v1-info');
    const metas = pane._metas;
    const tracker = bindCenterTrack(track, '.v1-item', (i, el) => {
      info.innerHTML = `<img class="proto-info-cover" src="${escapeHtml(metas[i].cover)}" alt="">${protoInfoHtml(metas[i])}`;
    });

    const paint = () => {
      const rect = track.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      tracker.items.forEach((el) => {
        const r = el.getBoundingClientRect();
        const d = Math.max(-1, Math.min(1, ((r.left + r.width / 2) - centerX) / (rect.width * 0.62)));
        const ad = Math.abs(d);
        el.style.transform = `perspective(1100px) rotateY(${(-d * 32).toFixed(2)}deg) scale(${(1 - ad * 0.16).toFixed(3)})`;
        el.style.opacity = (1 - ad * 0.55).toFixed(2);
        el.style.zIndex = String(100 - Math.round(ad * 40));
        el.style.filter = `brightness(${(1 - ad * 0.45).toFixed(2)}) saturate(${(1 - ad * 0.3).toFixed(2)})`;
      });
    };
    track.addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true });
    paint();

    track.addEventListener('click', (event) => {
      const item = event.target.closest('.v1-item');
      if (item) item.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
  }

  // ---------- V2: Record Crate (pila vertical) ----------

  function buildV2(metas) {
    return `
      <div class="v2-scroll proto-scroll">
        <div class="v2-inner">
          ${metas.map((m, i) => `
            <article class="v2-card" data-i="${i}" style="top:${18 + Math.min(i, 5) * 84}px">
              <img class="v2-cover" src="${escapeHtml(m.cover)}" alt="Portada de ${escapeHtml(m.albumName)}" loading="lazy">
              <div class="v2-details">
                <span class="v2-index">SIDE A · ${String(i + 1).padStart(3, '0')}</span>
                <div class="v2-info">
                  <strong class="v2-title">${escapeHtml(m.title)}</strong>
                  <span class="v2-sub">${escapeHtml(m.artist)} — ${escapeHtml(m.albumName)}</span>
                  <span class="v2-meta">${escapeHtml(m.cat)} · ${m.tracks} temas${m.duration ? ` · ${escapeHtml(m.duration)}` : ''}</span>
                  ${protoActions(m)}
                </div>
              </div>
            </article>`).join('')}
        </div>
      </div>`;
  }

  function initV2(pane) {
    const scroller = pane.querySelector('.v2-scroll');
    const inner = scroller.querySelector('.v2-inner');
    const cards = [...scroller.querySelectorAll('.v2-card')];
    if (!cards.length) return;

    const step = Math.round(scroller.clientHeight * 0.55);
    scroller.style.setProperty('--v2card', `${scroller.clientHeight - 48}px`);
    scroller.style.setProperty('--v2mb', `${step - (scroller.clientHeight - 48)}px`);
    inner.style.height = `${cards.length * step}px`;

    const PILE = 84;
    const BASE = 18;
    let frame = null;
    const update = () => {
      frame = null;
      // La carta visible es la última que ya llegó a su posición "pegajosa"
      let best = 0;
      cards.forEach((card, i) => {
        const stickAt = i * step - (BASE + Math.min(i, 5) * PILE);
        if (scroller.scrollTop >= stickAt - 1) best = i;
      });
      cards.forEach((card, i) => card.classList.toggle('is-active', i === best));
    };

    scroller.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  // ---------- V3: Focal Grid Wall ----------

  function buildV3(metas) {
    return `
      <div class="v3-stage">
        <div class="v3-scroll proto-scroll">
          <div class="v3-grid">
            ${metas.map((m, i) => `<div class="v3-cell" data-i="${i}"><img src="${escapeHtml(m.cover)}" alt="Portada de ${escapeHtml(m.albumName)}" loading="lazy"></div>`).join('')}
          </div>
        </div>
        <div class="v3-detail proto-detail"></div>
      </div>`;
  }

  function initV3(pane) {
    const scroller = pane.querySelector('.v3-scroll');
    const detail = pane.querySelector('.v3-detail');
    const metas = pane._metas;
    bindCenterTrack(scroller, '.v3-cell', (i) => {
      detail.innerHTML = `
        <img class="proto-info-cover" src="${escapeHtml(metas[i].cover)}" alt="">
        ${protoInfoHtml(metas[i])}`;
    });
  }

  // ---------- V4: Ambient Glass / Full Focus ----------

  function buildV4(metas) {
    return `
      <div class="v4-stage">
        <div class="v4-amb a"></div>
        <div class="v4-amb b"></div>
        <div class="v4-main">
          <figure class="v4-cover"><img src="${escapeHtml(metas[0].cover)}" alt="Portada de ${escapeHtml(metas[0].albumName)}"></figure>
          <div class="v4-info proto-detail"></div>
        </div>
        <div class="v4-strip proto-scroll" data-orient="x">
          ${metas.map((m, i) => `<button type="button" class="v4-thumb" data-i="${i}"><img src="${escapeHtml(m.cover)}" alt="Portada de ${escapeHtml(m.albumName)}" loading="lazy"></button>`).join('')}
        </div>
      </div>`;
  }

  function initV4(pane) {
    const strip = pane.querySelector('.v4-strip');
    const thumbs = [...strip.querySelectorAll('.v4-thumb')];
    const coverImg = pane.querySelector('.v4-cover img');
    const info = pane.querySelector('.v4-info');
    const ambA = pane.querySelector('.v4-amb.a');
    const ambB = pane.querySelector('.v4-amb.b');
    const metas = pane._metas;
    let frontIsA = true;

    const paintAmbient = (cover) => {
      const back = frontIsA ? ambB : ambA;
      const front = frontIsA ? ambA : ambB;
      back.style.backgroundImage = `url("${cover.replace(/"/g, '%22')}")`;
      back.classList.add('is-on');
      requestAnimationFrame(() => {
        front.classList.remove('is-on');
        frontIsA = !frontIsA;
      });
    };

    bindCenterTrack(strip, '.v4-thumb', (i) => {
      const meta = metas[i];
      coverImg.src = meta.cover;
      coverImg.alt = `Portada de ${meta.albumName}`;
      info.innerHTML = protoInfoHtml(meta);
      paintAmbient(meta.cover);
    });

    strip.addEventListener('click', (event) => {
      const thumb = event.target.closest('.v4-thumb');
      if (thumb) thumb.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
  }

  // ---------- V5: Brutalist Index / Archive Tape ----------

  function buildV5(metas) {
    const total = String(metas.length).padStart(4, '0');
    return `
      <div class="v5-scroll proto-scroll">
        <div class="v5-counter"><span>ARCHIVE / DESCUBRIR</span><strong id="v5Count">— / ${total}</strong></div>
        <div class="v5-list">
          ${metas.map((m, i) => `
            <article class="v5-row" data-i="${i}">
              <div class="v5-head">
                <span class="v5-num">TRK ${String(i + 1).padStart(4, '0')}</span>
                <img class="v5-thumb" src="${escapeHtml(m.cover)}" alt="" loading="lazy">
                <div class="v5-headmain">
                  <strong class="v5-title">${escapeHtml(m.title)}</strong>
                  <span class="v5-sub">${escapeHtml(m.artist)} — ${escapeHtml(m.albumName)}</span>
                </div>
                <div class="v5-tags">
                  <span class="v5-tag">${escapeHtml(m.cat)}</span>
                  ${m.duration ? `<span class="v5-tag">${escapeHtml(m.duration)}</span>` : ''}
                  <span class="v5-tag">${m.tracks} TRK</span>
                </div>
                <button class="preview-btn discover-play" type="button" data-preview-url="${escapeHtml(m.previewUrl || '')}" ${m.previewUrl ? '' : 'disabled'} aria-label="Previsualizar ${escapeHtml(m.title)}"><i class="fa-solid fa-play"></i></button>
                ${m.spotify ? `<a class="v5-sp" href="${escapeHtml(m.spotify)}" target="_blank" rel="noopener" aria-label="Abrir en Spotify"><i class="fa-brands fa-spotify"></i></a>` : ''}
              </div>
              <div class="v5-expand">
                <div class="v5-expand-inner">
                  <img class="v5-cover" src="${escapeHtml(m.cover)}" alt="Portada de ${escapeHtml(m.albumName)}">
                  <div class="v5-expand-info">
                    <strong class="v5-expand-title">${escapeHtml(m.title)}</strong>
                    <span class="v5-expand-sub">${escapeHtml(m.artist)} — ${escapeHtml(m.albumName)}</span>
                    <span class="v5-expand-meta">CAT: ${escapeHtml(m.cat)} · SIDE: ${m.tracks} TRACKS · LBL: TOMK.RAR</span>
                    <div class="v5-progress"><i class="v5-progress-fill"></i></div>
                    <span class="v5-time"></span>
                    ${protoActions(m)}
                  </div>
                </div>
              </div>
            </article>`).join('')}
        </div>
      </div>`;
  }

  function initV5(pane) {
    const scroller = pane.querySelector('.v5-scroll');
    const count = pane.querySelector('#v5Count');
    const metas = pane._metas;
    const tracker = bindCenterTrack(scroller, '.v5-row', (i) => {
      count.textContent = `TRK ${String(i + 1).padStart(4, '0')} / ${String(metas.length).padStart(4, '0')}`;
    });
    tracker.refresh();

    // Snap magnético: al soltar el scroll, alinea la fila más cercana
    let snapTimer = null;
    scroller.addEventListener('scroll', () => {
      clearTimeout(snapTimer);
      snapTimer = setTimeout(() => {
        const rows = [...scroller.querySelectorAll('.v5-row')];
        const mid = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.5;
        let best = rows[0];
        let bestDist = Infinity;
        rows.forEach((row) => {
          const r = row.getBoundingClientRect();
          const d = Math.abs(r.top + Math.min(r.height, 140) / 2 - mid);
          if (d < bestDist) { bestDist = d; best = row; }
        });
        if (best) {
          const target = best.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
          if (Math.abs(scroller.scrollTop - target) > 12) {
            scroller.scrollTo({ top: target, behavior: 'smooth' });
          }
        }
      }, 140);
    }, { passive: true });
  }

  const PROTO_BUILDERS = { v1: [buildV1, initV1], v2: [buildV2, initV2], v3: [buildV3, initV3], v4: [buildV4, initV4], v5: [buildV5, initV5] };

  function initProto(version) {
    if (protoInited.has(version)) return;
    protoInited.add(version);
    const pane = protoPanes.find((el) => el.dataset.protoPane === version);
    if (!pane) return;
    const metas = discoverAlbums.map(protoMeta);
    pane._metas = metas;
    const [build, init] = PROTO_BUILDERS[version];
    pane.innerHTML = build(metas);
    init(pane);
  }

  function setProto(version) {
    protoVersion = version;
    protoSwitcher.querySelectorAll('.proto-btn').forEach((btn) => {
      const active = btn.dataset.proto === version;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    protoPanes.forEach((pane) => { pane.hidden = pane.dataset.protoPane !== version; });
    initProto(version);
    stopPreview();
  }

  let descubrirWired = false;

  function initDescubrir() {
    if (!discoverAlbums.length) discoverAlbums = shuffle(groupedAlbums);
    setProto(protoVersion);
    if (descubrirWired) return;
    descubrirWired = true;

    // Delegación: preview y links dentro de todos los prototipos
    discoverStage.addEventListener('click', (event) => {
      const playButton = event.target.closest('.discover-play');
      if (playButton && !playButton.disabled) {
        event.preventDefault();
        togglePreview(playButton);
      }
    });

    protoSwitcher.querySelectorAll('.proto-btn').forEach((btn) => {
      btn.addEventListener('click', () => setProto(btn.dataset.proto));
    });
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

  if (typeof cancionesData !== 'undefined') {
    groupedAlbums = processData(cancionesData);
  } else {
    resultsCount.textContent = 'Error: no se encontró la colección musical.';
  }
});
