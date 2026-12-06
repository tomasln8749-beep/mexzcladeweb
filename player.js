(function () {
  const STORE_KEY = 'tomkPlayerState';
  const TRACK_TITLE = 'Mojam';
  const AUDIO_SRC = 'Mojam.mp3';

  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  })();
  const state = {
    playing: saved ? !!saved.playing : false,
    muted: saved ? !!saved.muted : false
  };

  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* noop */ }
  }

  // --- Motor de audio: MP3 local con fallback sintetizado (WebAudio) ---
  const fileAudio = new Audio(AUDIO_SRC);
  fileAudio.loop = true;
  fileAudio.preload = 'auto';
  fileAudio.muted = state.muted;
  let fileBroken = false;
  fileAudio.addEventListener('error', () => { fileBroken = true; });

  let synth = null;
  let mode = 'file';

  function createSynth() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain();
    master.gain.value = state.muted ? 0 : 0.05;
    master.connect(ctx.destination);

    [110, 164.81, 220].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = i === 2 ? 0.25 : 0.5;
      osc.connect(gain);
      gain.connect(master);
      osc.start();
    });

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.02;
    lfo.connect(lfoGain);
    lfoGain.connect(master.gain);
    lfo.start();

    return {
      play() { if (ctx.state === 'suspended') ctx.resume(); },
      pause() { if (ctx.state === 'running') ctx.suspend(); },
      setMuted(muted) { master.gain.value = muted ? 0 : 0.05; }
    };
  }

  async function play() {
    if (mode === 'file' && !fileBroken) {
      try {
        await fileAudio.play();
        return true;
      } catch (e) {
        // NotAllowedError = autoplay bloqueado por el navegador, no un archivo roto
        if (e && e.name === 'NotAllowedError') return false;
        fileBroken = true;
      }
    }
    if (!synth) synth = createSynth();
    synth.setMuted(state.muted);
    synth.play();
    mode = 'synth';
    return true;
  }

  function pause() {
    if (mode === 'file') fileAudio.pause();
    else if (synth) synth.pause();
  }

  function setMuted(muted) {
    state.muted = muted;
    fileAudio.muted = muted;
    if (synth) synth.setMuted(muted);
  }

  // --- UI ---
  function buildWidget() {
    const widget = document.createElement('div');
    widget.className = 'tomk-player';
    widget.setAttribute('role', 'group');
    widget.setAttribute('aria-label', 'Reproductor de música');
    widget.innerHTML = `
      <div class="tp-eq" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      <div class="tp-info">
        <strong>${TRACK_TITLE}</strong>
        <small class="tp-source"></small>
      </div>
      <button type="button" class="tp-btn tp-play" aria-label="Reproducir">
        <i class="fa-solid fa-play"></i>
      </button>
      <button type="button" class="tp-btn tp-mute" aria-label="Silenciar">
        <i class="fa-solid fa-volume-high"></i>
      </button>`;
    document.body.appendChild(widget);
    return widget;
  }

  let widget;
  let playBtn;
  let muteBtn;
  let sourceEl;

  function syncUI() {
    widget.classList.toggle('is-playing', state.playing);
    widget.classList.toggle('is-muted', state.muted);
    playBtn.innerHTML = `<i class="fa-solid ${state.playing ? 'fa-pause' : 'fa-play'}"></i>`;
    playBtn.setAttribute('aria-label', state.playing ? 'Pausar' : 'Reproducir');
    muteBtn.innerHTML = `<i class="fa-solid ${state.muted ? 'fa-volume-xmark' : 'fa-volume-high'}"></i>`;
    muteBtn.setAttribute('aria-label', state.muted ? 'Activar sonido' : 'Silenciar');
    sourceEl.textContent = mode === 'file' ? AUDIO_SRC : 'synth loop';
  }

  async function togglePlay() {
    if (state.playing) {
      pause();
      state.playing = false;
    } else {
      const ok = await play();
      state.playing = ok;
    }
    persist();
    syncUI();
  }

  function toggleMute() {
    setMuted(!state.muted);
    persist();
    syncUI();
  }

  document.addEventListener('DOMContentLoaded', () => {
    widget = buildWidget();
    playBtn = widget.querySelector('.tp-play');
    muteBtn = widget.querySelector('.tp-mute');
    sourceEl = widget.querySelector('.tp-source');

    playBtn.addEventListener('click', togglePlay);
    muteBtn.addEventListener('click', toggleMute);

    // Reanudar la reproducción al navegar entre páginas (si el navegador lo permite)
    if (state.playing) {
      play().then((ok) => {
        state.playing = ok;
        persist();
        syncUI();
      });
    }
    syncUI();
  });
})();
