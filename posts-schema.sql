-- ============================================================
-- Tabla `posts` para el feed público ("Última publicación")
-- y el formulario "Nuevo Contenido" de admin.html
-- Ejecutar completo en: Supabase Dashboard → SQL Editor
-- Es re-ejecutable: usa IF NOT EXISTS en todos lados.
-- ============================================================

create table if not exists public.posts (
  id bigint generated always as identity primary key,
  tipo text not null default 'post'
    check (tipo in ('post', 'foto', 'musica', 'letterboxd')),
  titulo text not null,
  contenido text,
  imagen_url text,
  created_at timestamptz not null default now()
);

-- Columnas extendidas (re-run seguro: no rompe nada si ya existen).
-- Canción adjunta (snippet de preview desde la biblioteca MUSIK):
alter table public.posts add column if not exists cancion text;
alter table public.posts add column if not exists artista text;
alter table public.posts add column if not exists album text;
alter table public.posts add column if not exists preview_url text;
alter table public.posts add column if not exists spotify_url text;

-- Video/audio futuro: media_type define cómo se renderiza el adjunto.
alter table public.posts add column if not exists media_type text not null default 'none';
alter table public.posts add column if not exists media_url text;
alter table public.posts add column if not exists video_url text;

drop constraint if exists posts_media_type_check;
alter table public.posts
  add constraint posts_media_type_check
  check (media_type in ('none', 'image', 'video', 'audio_snippet'));

create index if not exists posts_created_at_idx
  on public.posts (created_at desc);

alter table public.posts enable row level security;

-- SELECT: lectura pública (index.html, ich.html y musica.html la consumen con la anon key)
drop policy if exists "Public can read posts" on public.posts;
create policy "Public can read posts"
  on public.posts for select
  using (true);

-- INSERT: admin.html publica con la anon key (la "auth" es el código del panel)
drop policy if exists "Anyone can insert posts" on public.posts;
create policy "Anyone can insert posts"
  on public.posts for insert
  with check (true);

-- UPDATE / DELETE: admin.html gestiona publicaciones con la anon key
drop policy if exists "Anyone can update posts" on public.posts;
create policy "Anyone can update posts"
  on public.posts for update
  using (true)
  with check (true);

drop policy if exists "Anyone can delete posts" on public.posts;
create policy "Anyone can delete posts"
  on public.posts for delete
  using (true);

-- Realtime: public-feed.js se suscribe a postgres_changes en `posts`
alter table public.posts replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'posts'
  ) then
    alter publication supabase_realtime add table public.posts;
  end if;
end $$;

-- ============================================================
-- Storage: admin.html sube imágenes al bucket `media` con la
-- anon key, pero las policies existentes exigen authenticated.
-- OJO: cualquiera con la anon key puede subir archivos;
-- el bucket es público (las imágenes se muestran en el feed).
-- ============================================================

drop policy if exists "Anyone can upload media" on storage.objects;
create policy "Anyone can upload media"
  on storage.objects for insert to anon
  with check (bucket_id = 'media');

drop policy if exists "Anyone can update media" on storage.objects;
create policy "Anyone can update media"
  on storage.objects for update to anon
  using (bucket_id = 'media')
  with check (bucket_id = 'media');

-- Avisar a PostgREST que recargue el schema (necesario tras crear columnas/tablas)
select pg_notify('pgrst', 'reload schema');
