-- A direct GET also performs an object-info request, which would expose metadata.
-- Allow listeners to obtain a signed audio URL instead. Listing stays owner-only.
alter policy hear_published_voice on storage.objects using (
  bucket_id='sonora-voices' and (
    (storage.allow_only_operation('storage.object.sign')
     and exists(select from public.sonora_posts p
                where p.id=split_part(objects.name,'.',1) and not p.seed))
    or owner_id=(select auth.uid())::text)
);
