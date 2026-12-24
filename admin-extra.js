// Panel admin: pestañas, selector de canciones y listado de publicaciones
(function () {
  'use strict';

  const TABS = {
    nuevo: document.getElementById('admin-panel'),
    csv: document.getElementById('import-panel'),
    posts: document.getElementById('posts-panel')
  };

  function initTabs() {
    const buttons = document.querySelectorAll('.admin-tab');
    if (!buttons.length || !Object.values(TABS).some(Boolean)) return;
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.tab;
        buttons.forEach((b) => b.classList.toggle('is-active', b === btn));
        Object.entries(TABS).forEach(([name, panel]) => {
          if (panel) panel.classList.toggle('hidden', name !== key);
        });
        if (key === 'posts') loadPostsList();
      });
    });
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[c]));
  }

  // ---------- Selector de canciones ----------

  let tracksCache = null;

  async function loadTracks() {
    if (tracksCache) return tracksCache;
    try {
      const { data, error } = await supabaseClient
        .from('tracks')
        .select('cancion, artista, album, preview_url, uri_cancion, uri_album, categoria')
        .limit(10000);
      if (!error && data && data.length) {
        tracksCache = data.map((row) => ({
          cancion: row.cancion,
          artista: row.artista,
          album: row.album,
          preview_url: row.preview_url || '',
          categoria: row.categoria || '',
          spotify_url: row.uri_cancion
            ? `https://open.spotify.com/track/${String(row.uri_cancion).replace('spotify:track:', '')}`
            : ''
        }));
        return tracksCache;
      }
    } catch (e) {
      console.warn('No se pudo cargar tracks desde Supabase, probando data.js:', e);
    }
    try {
      const res = await fetch('data.js', { cache: 'no-store' });
      if (res.ok) {
        const text = await res.text();
        const rows = new Function(`${text}; return cancionesData;`)();
        if (Array.isArray(rows)) {
          tracksCache = rows.map((t) => ({
            cancion: t.cancion,
            artista: t.artista,
            album: t.album,
            preview_url: t.previewUrl || '',
            categoria: t.categoria || '',
            spotify_url: t.uriCancion
              ? `https://open.spotify.com/track/${String(t.uriCancion).replace('spotify:track:', '')}`
              : ''
          }));
        }
      }
    } catch (e) {
      console.warn('Tampoco se pudo leer data.js:', e);
    }
    tracksCache = tracksCache || [];
    return tracksCache;
  }

  function initSongPicker() {
    const input = document.getElementById('song-search');
    const results = document.getElementById('song-results');
    const selected = document.getElementById('song-selected');
    const hidden = document.getElementById('song-data');
    if (!input || !results || !selected || !hidden) return;

    let previewAudio = null;
    let activeBtn = null;

    function stopPreview() {
      if (previewAudio) previewAudio.pause();
      if (activeBtn) {
        activeBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
        activeBtn.classList.remove('is-playing');
        activeBtn = null;
      }
    }

    function renderResults(term) {
      results.innerHTML = '';
      const t = term.toLowerCase().trim();
      if (t.length < 2) return;
      const matches = tracksCache
        .filter((song) => (song.cancion || '').toLowerCase().includes(t)
          || (song.artista || '').toLowerCase().includes(t)
          || (song.album || '').toLowerCase().includes(t))
        .slice(0, 8);
      if (!matches.length) {
        results.innerHTML = '<div class="song-result-empty">Sin resultados en la biblioteca.</div>';
        return;
      }
      matches.forEach((song) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'song-result';
        item.innerHTML = `
          <span class="song-result-main">
            <strong>${escapeHtml(song.cancion)}</strong>
            <small>${escapeHtml(song.artista)} · ${escapeHtml(song.album)}${song.categoria ? ' · ' + escapeHtml(song.categoria) : ''}</small>
          </span>
          ${song.preview_url ? '<i class="fa-solid fa-play song-result-play" data-preview="' + escapeHtml(song.preview_url) + '" title="Escuchar fragmento"></i>' : ''}`;
        item.addEventListener('click', (e) => {
          if (e.target.closest('.song-result-play')) return;
          hidden.value = JSON.stringify(song);
          selected.innerHTML = `
            <i class="fa-solid fa-music"></i>
            <span><strong>${escapeHtml(song.cancion)}</strong> — ${escapeHtml(song.artista)}</span>
            <button type="button" id="song-clear" class="song-clear" aria-label="Quitar canción">&times;</button>`;
          selected.classList.remove('hidden');
          results.innerHTML = '';
          input.value = '';
          document.getElementById('song-clear').addEventListener('click', () => {
            hidden.value = '';
            selected.classList.add('hidden');
            selected.innerHTML = '';
          });
        });
        item.querySelector('.song-result-play')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const btn = e.currentTarget;
          const url = btn.dataset.preview;
          if (!url) return;
          if (activeBtn === btn && previewAudio && !previewAudio.paused) { stopPreview(); return; }
          stopPreview();
          if (!previewAudio) {
            previewAudio = new Audio();
            previewAudio.addEventListener('ended', stopPreview);
            previewAudio.addEventListener('error', stopPreview);
          }
          previewAudio.src = url;
          previewAudio.play().then(() => {
            activeBtn = btn;
            btn.innerHTML = '<i class="fa-solid fa-pause"></i>';
            btn.classList.add('is-playing');
          }).catch(stopPreview);
        });
        results.appendChild(item);
      });
    }

    input.addEventListener('input', () => renderResults(input.value));
    document.addEventListener('click', (e) => {
      if (!results.contains(e.target) && e.target !== input) results.innerHTML = '';
    });

    loadTracks().then((tracks) => {
      if (!tracks.length) {
        results.innerHTML = '<div class="song-result-empty">No se pudo cargar la biblioteca de canciones.</div>';
      }
    });
  }

  // ---------- Listado de publicaciones ----------

  function formatAdminDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium' }).format(date);
  }

  async function loadPostsList() {
    const list = document.getElementById('posts-list');
    if (!list) return;
    list.innerHTML = '<p class="posts-list-empty">Cargando…</p>';
    const fullSelect = 'id, tipo, titulo, contenido, imagen_url, video_url, media_type, cancion, artista, created_at';
    let { data: posts, error } = await supabaseClient
      .from('posts')
      .select(fullSelect)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      const retry = await supabaseClient
        .from('posts')
        .select('id, tipo, titulo, contenido, imagen_url, created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      posts = retry.data;
      error = retry.error;
    }

    if (error) {
      list.innerHTML = `<p class="posts-list-empty">Error al cargar: ${escapeHtml(error.message)}</p>`;
      return;
    }
    if (!posts || !posts.length) {
      list.innerHTML = '<p class="posts-list-empty">Todavía no hay publicaciones.</p>';
      return;
    }

    list.innerHTML = '';
    posts.forEach((post) => {
      const item = document.createElement('article');
      item.className = 'admin-post-item';
      const songInfo = post.cancion ? `<span class="admin-post-song"><i class="fa-solid fa-music"></i> ${escapeHtml(post.cancion)} — ${escapeHtml(post.artista || '')}</span>` : '';
      const mediaInfo = post.media_type === 'video' ? '<span class="admin-post-media">video</span>'
        : post.imagen_url ? '<span class="admin-post-media">imagen</span>' : '';
      item.innerHTML = `
        <div class="admin-post-main">
          <span class="admin-post-tipo">${escapeHtml(post.tipo || 'post')}</span>
          <strong>${escapeHtml(post.titulo || 'Sin título')}</strong>
          <small>${escapeHtml(formatAdminDate(post.created_at))}</small>
          ${songInfo}
        </div>
        <div class="admin-post-side">
          ${mediaInfo}
          <button type="button" class="admin-post-delete" data-id="${post.id}" aria-label="Eliminar publicación">&times;</button>
        </div>`;
      item.querySelector('.admin-post-delete').addEventListener('click', async () => {
        if (!confirm(`¿Eliminar "${post.titulo || 'Sin título'}"?`)) return;
        const { error: delError } = await supabaseClient.from('posts').delete().eq('id', post.id);
        if (delError) {
          alert('Error al eliminar: ' + delError.message);
        } else {
          item.remove();
          if (!list.children.length) list.innerHTML = '<p class="posts-list-empty">Todavía no hay publicaciones.</p>';
        }
      });
      list.appendChild(item);
    });
  }

  function init() {
    initTabs();
    initSongPicker();
    const refreshBtn = document.getElementById('refresh-posts');
    if (refreshBtn) refreshBtn.addEventListener('click', loadPostsList);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
