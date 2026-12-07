-- =====================================================================
-- 027 · Storage: solo el dueño sube, cambia o borra fotos del negocio.
-- Antes cualquier miembro (también un profesional invitado) podía borrar
-- el logo o la galería. Ver sigue igual (el bucket es público por link).
-- No se prueba en el Postgres local (no tiene Storage): se aplica en Supabase.
-- =====================================================================
drop policy if exists "negocios: subir en la propia carpeta" on storage.objects;
drop policy if exists "negocios: cambiar en la propia carpeta" on storage.objects;
drop policy if exists "negocios: borrar en la propia carpeta" on storage.objects;

create policy "negocios: subir en la propia carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'negocios' and public.is_owner(((storage.foldername(name))[1])::uuid));

create policy "negocios: cambiar en la propia carpeta" on storage.objects for update to authenticated
  using (bucket_id = 'negocios' and public.is_owner(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'negocios' and public.is_owner(((storage.foldername(name))[1])::uuid));

create policy "negocios: borrar en la propia carpeta" on storage.objects for delete to authenticated
  using (bucket_id = 'negocios' and public.is_owner(((storage.foldername(name))[1])::uuid));
