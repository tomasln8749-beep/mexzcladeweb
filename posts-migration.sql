-- ============================================================
-- Migración: columnas usadas por admin.html → posts.insert()
-- Payload real enviado por el formulario "Nuevo Contenido":
--   tipo, titulo, contenido, imagen_url, video_url, media_url,
--   media_type, cancion, artista, album, preview_url, spotify_url
-- Re-ejecutable (IF NOT EXISTS). Correr en Supabase SQL Editor.
-- ============================================================

alter table public.posts add column if not exists cancion text;
alter table public.posts add column if not exists artista text;
alter table public.posts add column if not exists album text;
alter table public.posts add column if not exists preview_url text;
alter table public.posts add column if not exists spotify_url text;
alter table public.posts add column if not exists media_url text;
alter table public.posts add column if not exists video_url text;
alter table public.posts add column if not exists media_type text not null default 'none';

-- Constraint de media_type (incluye audio_snippet para previews de canciones)
drop constraint if exists posts_media_type_check;
alter table public.posts
  add constraint posts_media_type_check
  check (media_type in ('none', 'image', 'video', 'audio_snippet'));

-- Política DELETE para el tab "Publicaciones" del admin (si falta)
drop policy if exists "Anyone can delete posts" on public.posts;
create policy "Anyone can delete posts"
  on public.posts for delete
  using (true);

drop policy if exists "Anyone can update posts" on public.posts;
create policy "Anyone can update posts"
  on public.posts for update
  using (true)
  with check (true);

select pg_notify('pgrst', 'reload schema');
