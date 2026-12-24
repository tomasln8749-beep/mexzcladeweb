// Importador CSV de Spotify → Supabase `tracks` / data.js
// Requiere: PapaParse (CDN), supabase-js, supabaseClient global, music-categories.js
(function () {
  'use strict';

  const DROPZONE_ID = 'csv-dropzone';
  const FILE_INPUT_ID = 'csv-file';
  const PROCESS_BTN_ID = 'process-csv';
  const DOWNLOAD_BTN_ID = 'download-datajs';
  const PROGRESS_ID = 'import-progress';
  const STATUS_ID = 'import-status';
  const FILE_NAME_ID = 'csv-file-name';

  const normHeader = (h) => String(h || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();

  function buildHeaderMap(fields) {
    const map = {};
    (fields || []).forEach((field, index) => {
      map[normHeader(field)] = index;
    });
    return map;
  }

  function pick(row, headerMap, names) {
    for (const name of names) {
      const idx = headerMap[normHeader(name)];
      if (idx !== undefined && row[idx] !== undefined && row[idx] !== '') return row[idx];
    }
    return '';
  }

  function toInt(value, fallback = 0) {
    const n = parseInt(String(value || '').replace(/[^\d-]/g, ''), 10);
    return Number.isFinite(n) ? n : fallback;
  }

  function csvRowsToTracks(results) {
    const matrix = (results && results.data) || [];
    if (matrix.length < 2) return [];
    const headerMap = buildHeaderMap(matrix[0]);
    const tracks = [];
    const seen = new Set();

    matrix.slice(1).forEach((row) => {
      const uriCancion = String(pick(row, headerMap, ['URI de la canción'])).trim();
      if (!uriCancion || seen.has(uriCancion)) return;
      seen.add(uriCancion);

      const artista = String(pick(row, headerMap, ['Nombre(s) del artista'])).trim();
      const album = String(pick(row, headerMap, ['Nombre del álbum'])).trim();
      const cancion = String(pick(row, headerMap, ['Nombre de la canción'])).trim();
      if (!artista || !album || !cancion) return;

      const artistUris = String(pick(row, headerMap, ['URI(s) del artista'])).split(',')[0].trim();
      const esExplicitaRaw = String(pick(row, headerMap, ['Explícito'])).trim().toLowerCase();
      let categoria = String(pick(row, headerMap, ['Categoria', 'Categoría'])).trim();
      if (!categoria && typeof window.classifyMusic === 'function') {
        categoria = window.classifyMusic(artista, album, cancion);
      }
      if (!categoria) categoria = 'Otros / Variados';

      tracks.push({
        artista,
        album,
        cancion,
        fecha: String(pick(row, headerMap, ['Fecha de lanzamiento del álbum'])).trim(),
        portada: String(pick(row, headerMap, ['URL de la imagen del álbum'])).trim(),
        uri: artistUris,
        uriCancion,
        uriAlbum: String(pick(row, headerMap, ['URI del álbum'])).trim(),
        previewUrl: String(pick(row, headerMap, ['URL de la vista previa de la canción'])).trim(),
        duracionMs: toInt(pick(row, headerMap, ['Duración de la canción (ms)'])),
        numeroDisco: toInt(pick(row, headerMap, ['Número de disco']), 1),
        numeroPista: toInt(pick(row, headerMap, ['Número de la canción'])),
        esExplicita: esExplicitaRaw === 'true' || esExplicitaRaw === '1',
        popularidad: toInt(pick(row, headerMap, ['Popularidad'])),
        isrc: String(pick(row, headerMap, ['ISRC'])).trim(),
        agregadoEn: String(pick(row, headerMap, ['Añadido en'])).trim(),
        categoria
      });
    });

    return tracks;
  }

  function trackToSupabaseRow(track) {
    return {
      uri_cancion: track.uriCancion,
      artista: track.artista,
      album: track.album,
      cancion: track.cancion,
      fecha: track.fecha || null,
      portada: track.portada || null,
      uri: track.uri || null,
      uri_album: track.uriAlbum || null,
      preview_url: track.previewUrl || null,
      duracion_ms: track.duracionMs || null,
      numero_disco: track.numeroDisco || null,
      numero_pista: track.numeroPista || null,
      es_explicita: !!track.esExplicita,
      popularidad: track.popularidad || null,
      isrc: track.isrc || null,
      agregado_en: track.agregadoEn || null,
      categoria: track.categoria || 'Otros / Variados'
    };
  }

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

  function setStatus(message, isError) {
    const el = document.getElementById(STATUS_ID);
    if (!el) return;
    el.textContent = message;
    el.style.color = isError ? '#ff6b5e' : '#9be29b';
  }

  function describeSupabaseError(error) {
    const raw = error && (error.message || String(error));
    const code = error && (error.code || (error.details ? '' : ''));
    const haystack = `${raw} ${code} ${error && error.details ? error.details : ''}`.toLowerCase();

    // TypeError: Failed to fetch = fallo de red/CORS, no un error de Supabase
    if (error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(raw || '')) {
      return 'No se pudo conectar con Supabase (error de red). Posibles causas: bloqueador de anuncios/privacidad, firewall, o el proyecto Supabase en pausa. '
        + 'Se generó data.js de respaldo: usá el botón "Descargar data.js".';
    }
    if (/does not exist|pgrst205|42p01|schema cache|could not find the table/i.test(haystack)) {
      return 'La tabla "tracks" no existe en Supabase. Ejecutá el archivo tracks-schema.sql en el SQL Editor de Supabase y volvé a intentar.';
    }
    if (/row-level security|permission denied|42501/i.test(haystack)) {
      return 'Supabase rechazó la operación por permisos (RLS). Revisá las políticas de la tabla "tracks" en tracks-schema.sql.';
    }
    if (/jwt|401|403|invalid api key|apikey/i.test(haystack)) {
      return 'La API key de Supabase fue rechazada. Verificá SUPABASE_URL y SUPABASE_KEY en admin.html.';
    }
    return 'Error de Supabase: ' + (raw || 'desconocido');
  }

  // Preflight: verifica que la tabla exista y sea accesible antes de subir lotes
  async function checkSupabaseConnection() {
    const { error } = await supabaseClient
      .from('tracks')
      .select('uri_cancion')
      .limit(1);
    if (error) throw error;
  }

  function setProgress(percent) {
    const el = document.getElementById(PROGRESS_ID);
    if (el) el.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  }

  function escapeJson(value) {
    return JSON.stringify(value).replace(/</g, '\\u003c');
  }

  async function fetchExistingUris() {
    const uris = new Set();
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabaseClient
        .from('tracks')
        .select('uri_cancion')
        .range(from, from + pageSize - 1);
      if (error) throw error;
      if (!data || !data.length) break;
      data.forEach((row) => uris.add(row.uri_cancion));
      if (data.length < pageSize) break;
    }
    return uris;
  }

  async function upsertTracks(tracks, onProgress) {
    const batchSize = 150;
    let done = 0;
    for (let i = 0; i < tracks.length; i += batchSize) {
      const batch = tracks.slice(i, i + batchSize).map(trackToSupabaseRow);
      const { error } = await supabaseClient
        .from('tracks')
        .upsert(batch, { onConflict: 'uri_cancion' });
      if (error) throw error;
      done += batch.length;
      onProgress(done, tracks.length);
    }
  }

  async function exportDataJs(tracks) {
    let merged = [...tracks];
    try {
      const response = await fetch('data.js', { cache: 'no-store' });
      if (response.ok) {
        const text = await response.text();
        const existing = new Function(`${text}; return cancionesData;`)();
        if (Array.isArray(existing)) {
          const byUri = new Map();
          merged.forEach((t) => byUri.set(t.uriCancion, t));
          existing.forEach((t) => {
            if (t && t.uriCancion && !byUri.has(t.uriCancion)) {
              if (!t.categoria && typeof window.classifyMusic === 'function') {
                t.categoria = window.classifyMusic(t.artista, t.album, t.cancion);
              }
              byUri.set(t.uriCancion, t);
            }
          });
          merged = Array.from(byUri.values());
        }
      }
    } catch (e) {
      console.warn('No se pudo leer data.js actual, se exporta solo lo nuevo:', e);
    }

    const body = 'const cancionesData = [\n'
      + merged.map((t) => '  ' + escapeJson(t)).join(',\n')
      + '\n];\n';
    const blob = new Blob([body], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.js';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return merged.length;
  }

  function readFileWithPapa(file) {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: false,
        skipEmptyLines: true,
        complete: (results) => resolve(results),
        error: (error) => reject(error)
      });
    });
  }

  function init() {
    const dropzone = document.getElementById(DROPZONE_ID);
    const fileInput = document.getElementById(FILE_INPUT_ID);
    const processBtn = document.getElementById(PROCESS_BTN_ID);
    const downloadBtn = document.getElementById(DOWNLOAD_BTN_ID);
    const fileNameEl = document.getElementById(FILE_NAME_ID);
    if (!dropzone || !fileInput || !processBtn) return;

    let parsedTracks = [];

    function setFile(file) {
      parsedTracks = [];
      setProgress(0);
      if (!file) {
        if (fileNameEl) fileNameEl.textContent = 'Ningún archivo seleccionado';
        return;
      }
      if (fileNameEl) fileNameEl.textContent = file.name;
      setStatus('Leyendo ' + file.name + '…');
      readFileWithPapa(file)
        .then((results) => {
          parsedTracks = csvRowsToTracks(results);
          setStatus(`Listo: ${parsedTracks.length} canciones únicas encontradas.`);
        })
        .catch((error) => {
          parsedTracks = [];
          setStatus('Error al leer el CSV: ' + (error && error.message ? error.message : error), true);
        });
    }

    fileInput.addEventListener('change', () => setFile(fileInput.files[0]));

    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) {
        fileInput.files = e.dataTransfer.files;
        setFile(file);
      }
    });
    dropzone.addEventListener('click', () => fileInput.click());

    processBtn.addEventListener('click', async () => {
      if (!parsedTracks.length) {
        setStatus('Primero seleccioná o arrastrá un archivo CSV.', true);
        return;
      }
      processBtn.disabled = true;
      downloadBtn.disabled = true;
      setProgress(2);
      try {
        setStatus('Verificando conexión con Supabase…');
        await checkSupabaseConnection();

        setStatus('Consultando canciones existentes en Supabase…');
        const existingUris = await fetchExistingUris();
        const newTracks = parsedTracks.filter((t) => !existingUris.has(t.uriCancion));
        const updatedTracks = parsedTracks.filter((t) => existingUris.has(t.uriCancion));

        if (newTracks.length) {
          setStatus(`Subiendo ${newTracks.length} canciones nuevas…`);
          await upsertTracks(newTracks, (done, total) => {
            setProgress(2 + (done / total) * 90);
            setStatus(`Subiendo… ${done}/${total}`);
          });
        }
        if (updatedTracks.length) {
          setStatus(`Actualizando ${updatedTracks.length} canciones existentes…`);
          await upsertTracks(updatedTracks, (done, total) => {
            setProgress(92 + (done / total) * 6);
          });
        }

        setProgress(100);
        setStatus(`Listo: ${newTracks.length} canciones nuevas agregadas, ${updatedTracks.length} actualizadas.`);
        parsedTracks = [];
        if (fileNameEl) fileNameEl.textContent = 'Archivo procesado';
      } catch (error) {
        console.error('Error importando CSV:', {
          name: error && error.name,
          message: error && error.message,
          code: error && error.code,
          details: error && error.details,
          hint: error && error.hint
        });
        setStatus(describeSupabaseError(error) + ' También podés usar "Descargar data.js" para el respaldo.', true);
      } finally {
        processBtn.disabled = false;
        downloadBtn.disabled = false;
      }
    });

    downloadBtn.addEventListener('click', async () => {
      if (!parsedTracks.length) {
        setStatus('No hay datos para exportar. Procesá un CSV primero.', true);
        return;
      }
      downloadBtn.disabled = true;
      try {
        const total = await exportDataJs(parsedTracks);
        setStatus(`data.js descargado con ${total} canciones. Reemplazalo en la raíz del proyecto.`);
      } catch (error) {
        setStatus('Error generando data.js: ' + (error && error.message ? error.message : error), true);
      } finally {
        downloadBtn.disabled = false;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
