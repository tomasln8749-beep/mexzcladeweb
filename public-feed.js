document.addEventListener('DOMContentLoaded', async () => {
  const feed = document.getElementById('publicEntries');
  const ichFeed = document.getElementById('ichPosts');
  const musicFeed = document.getElementById('musicRecommendations');
  if (!feed && !ichFeed && !musicFeed) return;

  const targets = [feed, ichFeed, musicFeed].filter(Boolean);
  targets.forEach((target) => { target.textContent = 'Cargando publicaciones...'; });

  const formatDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('es-AR', {
      dateStyle: 'medium'
    }).format(date);
  };

  // Reproductor único de snippets de canciones adjuntas a posts
  let snippetAudio = null;
  let activeSnippetButton = null;

  function setSnippetState(button, isPlaying) {
    button.classList.toggle('is-playing', isPlaying);
    button.setAttribute('aria-label', isPlaying ? 'Pausar fragmento' : 'Escuchar fragmento');
    button.innerHTML = `<i class="fa-solid fa-${isPlaying ? 'pause' : 'play'}"></i>`;
  }

  function stopSnippet() {
    if (snippetAudio) snippetAudio.pause();
    if (activeSnippetButton) {
      setSnippetState(activeSnippetButton, false);
      activeSnippetButton = null;
    }
  }

  function toggleSnippet(button) {
    const url = button.dataset.previewUrl;
    if (!url) return;
    if (activeSnippetButton === button && snippetAudio && !snippetAudio.paused) {
      stopSnippet();
      return;
    }
    stopSnippet();
    if (!snippetAudio) {
      snippetAudio = new Audio();
      snippetAudio.addEventListener('ended', stopSnippet);
      snippetAudio.addEventListener('error', stopSnippet);
    }
    snippetAudio.src = url;
    snippetAudio.play().then(() => {
      activeSnippetButton = button;
      setSnippetState(button, true);
    }).catch(stopSnippet);
  }

  const renderPost = (post) => {
    const card = document.createElement('article');
    card.className = `public-entry public-entry-${post.tipo || 'post'}`;

    const title = document.createElement('h2');
    title.textContent = post.titulo || 'Sin título';
    card.appendChild(title);

    const date = document.createElement('time');
    date.dateTime = post.created_at;
    date.textContent = formatDate(post.created_at);
    card.appendChild(date);

    if (post.cancion || post.artista) {
      const song = document.createElement('div');
      song.className = 'post-song';
      const label = [post.cancion, post.artista].filter(Boolean).join(' — ');
      song.innerHTML = `<i class="fa-solid fa-music" aria-hidden="true"></i><span>${escapeText(label)}</span>`;
      if (post.preview_url) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'post-song-play';
        btn.dataset.previewUrl = post.preview_url;
        btn.setAttribute('aria-label', 'Escuchar fragmento');
        btn.innerHTML = '<i class="fa-solid fa-play"></i>';
        btn.addEventListener('click', () => toggleSnippet(btn));
        song.appendChild(btn);
      }
      if (post.spotify_url) {
        const link = document.createElement('a');
        link.className = 'post-song-spotify';
        link.href = post.spotify_url;
        link.target = '_blank';
        link.rel = 'noopener';
        link.setAttribute('aria-label', 'Abrir en Spotify');
        link.innerHTML = '<i class="fa-brands fa-spotify"></i>';
        song.appendChild(link);
      }
      card.appendChild(song);
    }

    if (post.media_type === 'video' && post.video_url) {
      const video = document.createElement('video');
      video.className = 'post-video';
      video.src = post.video_url;
      video.controls = true;
      video.preload = 'metadata';
      video.setAttribute('playsinline', '');
      card.appendChild(video);
    } else if (post.imagen_url) {
      const image = document.createElement('img');
      image.src = post.imagen_url;
      image.alt = post.titulo || 'Imagen de la publicación';
      image.loading = 'lazy';
      card.appendChild(image);
    }

    if (post.contenido) {
      const body = document.createElement('p');
      body.textContent = post.contenido;
      card.appendChild(body);
    }

    return card;
  };

  function escapeText(value) {
    const span = document.createElement('span');
    span.textContent = value;
    return span.innerHTML;
  }

  const renderTarget = (target, targetEntries) => {
    if (!target) return;
    target.replaceChildren();
    if (!targetEntries.length) {
      target.textContent = 'Todavía no hay publicaciones.';
      return;
    }
    targetEntries.forEach((post) => target.appendChild(renderPost(post)));
  };

  async function loadPosts() {
    const fullSelect = 'id, tipo, titulo, contenido, imagen_url, video_url, media_type, cancion, artista, album, preview_url, spotify_url, created_at';
    const baseSelect = 'id, tipo, titulo, contenido, imagen_url, created_at';

    let { data: posts, error } = await supabaseClient
      .from('posts')
      .select(fullSelect)
      .order('created_at', { ascending: false });

    // Si las columnas nuevas aún no existen en Supabase, reintentar con las básicas
    if (error) {
      const retry = await supabaseClient
        .from('posts')
        .select(baseSelect)
        .order('created_at', { ascending: false });
      posts = retry.data;
      error = retry.error;
    }

    if (error) {
      targets.forEach((target) => { if (target) target.textContent = 'No se pudieron cargar las publicaciones.'; });
      return;
    }

    posts = posts || [];
    if (feed) renderTarget(feed, posts.slice(0, 1));
    if (ichFeed) renderTarget(ichFeed, posts);
    if (musicFeed) renderTarget(musicFeed, posts.filter((post) => post.tipo === 'musica'));
  }

  await loadPosts();

  supabaseClient
    .channel('public-post-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, loadPosts)
    .subscribe();
});
