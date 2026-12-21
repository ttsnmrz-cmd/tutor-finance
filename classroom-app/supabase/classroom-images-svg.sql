-- Apply only to the private staging bucket after deploying student-material-image.
-- Keep narrower project-wide limits and existing extra MIME types intact.
do $$
begin
  update storage.buckets
  set allowed_mime_types = array(
    select distinct mime from unnest(coalesce(allowed_mime_types, '{}') ||
      array['image/png','image/jpeg','image/webp','image/gif','image/avif','image/svg+xml']) as mime
  ), file_size_limit = least(file_size_limit, 10485760)
  where id = 'classroom-images' and public is false;
  if not found then
    raise exception 'Expected a private classroom-images bucket';
  end if;
end $$;
