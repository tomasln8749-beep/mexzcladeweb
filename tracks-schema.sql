-- ============================================================
-- Tabla `tracks` para el importador CSV de MUSIK (admin.html)
-- Ejecutar completo en: Supabase Dashboard → SQL Editor
-- ============================================================

create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  uri_cancion text unique not null,
  artista text not null,
  album text not null,
  cancion text not null,
  fecha text,
  portada text,
  uri text,
  uri_album text,
  preview_url text,
  duracion_ms integer,
  numero_disco integer,
  numero_pista integer,
  es_explicita boolean default false,
  popularidad integer,
  isrc text,
  agregado_en timestamptz,
  categoria text
);

-- Índice único requerido por el upsert (onConflict: 'uri_cancion')
create unique index if not exists tracks_uri_cancion_key
  on public.tracks (uri_cancion);

alter table public.tracks enable row level security;

-- SELECT: lectura pública (MUSIK la consume con la anon key)
drop policy if exists "Public can read tracks" on public.tracks;
create policy "Public can read tracks"
  on public.tracks for select
  using (true);

-- INSERT: el importador de admin.html usa la anon key
drop policy if exists "Anyone can insert tracks" on public.tracks;
create policy "Anyone can insert tracks"
  on public.tracks for insert
  with check (true);

-- UPDATE: necesario para que upsert actualice filas existentes
drop policy if exists "Anyone can update tracks" on public.tracks;
create policy "Anyone can update tracks"
  on public.tracks for update
  using (true)
  with check (true);
