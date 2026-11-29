-- =====================================================================
-- 004 · Storage: logos, fotos de barberos y galería
-- Igual que `escudos` en Canchita: bucket público (cualquiera ve una
-- imagen con su link), 1 MB, png/jpeg/webp, una carpeta por barbería:
--   barberias/<shop_id>/<archivo>
-- Sólo los miembros de esa barbería listan, suben, cambian o borran.
-- No se prueba en el Postgres local: aplicarlo y probarlo en Supabase.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('barberias', 'barberias', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "barberias: ver la propia carpeta" on storage.objects for select to authenticated
  using (bucket_id = 'barberias' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "barberias: subir en la propia carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'barberias' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "barberias: cambiar en la propia carpeta" on storage.objects for update to authenticated
  using (bucket_id = 'barberias' and public.is_member(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'barberias' and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "barberias: borrar en la propia carpeta" on storage.objects for delete to authenticated
  using (bucket_id = 'barberias' and public.is_member(((storage.foldername(name))[1])::uuid));
