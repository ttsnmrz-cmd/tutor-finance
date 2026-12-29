-- Isolated staging only. Apply after 20261229_pp150_cover_design.sql.
BEGIN;
SET LOCAL lock_timeout='2s';

-- Project fields individually, including array elements. A saved Plan can predate
-- the importer or come from a different client. Never copy a nested object as-is.
CREATE OR REPLACE FUNCTION public.pp150_cover(p_body jsonb, p_teacher uuid)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$
DECLARE
 c jsonb := p_body->'lessonCover';
 image jsonb := c->'image';
 asset jsonb := p_body->'lessonCoverAsset';
 path text := asset->>'storagePath';
 goals jsonb;
 icons jsonb;
 phrases jsonb;
 highlight text;
 details jsonb;
BEGIN
 IF jsonb_typeof(c->'goals')='array' THEN
  SELECT jsonb_agg(g ORDER BY ord) INTO goals
  FROM jsonb_array_elements(c->'goals') WITH ORDINALITY AS item(g,ord)
  WHERE ord<=4 AND jsonb_typeof(g)='string' AND length(btrim(g#>>'{}')) BETWEEN 1 AND 120;
 END IF;
 -- Discard the icon list if any goal was filtered or icon is unknown.
 IF goals IS NOT NULL AND jsonb_typeof(c->'goalIcons')='array' THEN
  IF jsonb_array_length(c->'goalIcons')=jsonb_array_length(goals)
     AND jsonb_array_length(c->'goals')=jsonb_array_length(goals) THEN
   SELECT jsonb_agg(icon ORDER BY ord) INTO icons
   FROM jsonb_array_elements(c->'goalIcons') WITH ORDINALITY AS item(icon,ord)
   HAVING bool_and(jsonb_typeof(icon)='string' AND icon#>>'{}' IN
    ('auto','none','chat','swap','pin','book','target','headphones','pencil','clock','star',
     'heart','globe','camera','music','check','eye','flag','play','lightbulb','calendar','person'));
  END IF;
 END IF;
 IF jsonb_typeof(c->'phrases')='array' THEN
  SELECT jsonb_agg(btrim(phrase#>>'{}') ORDER BY ord) INTO phrases
  FROM jsonb_array_elements(c->'phrases') WITH ORDINALITY AS item(phrase,ord)
  WHERE ord<=3 AND jsonb_typeof(phrase)='string'
    AND length(btrim(phrase#>>'{}')) BETWEEN 1 AND 60;
 END IF;
 IF jsonb_typeof(c->'highlight')='string' AND jsonb_typeof(p_body->'title')='string'
    AND length(btrim(c->>'highlight')) BETWEEN 1 AND 120
    AND strpos(p_body->>'title',btrim(c->>'highlight'))>0 THEN
  highlight:=btrim(c->>'highlight');
 END IF;
 IF (jsonb_typeof(image->'id')='string' AND length(image->>'id') BETWEEN 1 AND 64
     AND image->'id'=asset->'id'
     AND split_part(path,'/',1)=p_teacher::text
     AND path ~* '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](png|jpg|webp|gif|avif|svg)$') IS NOT TRUE THEN
  path:=NULL;
 END IF;
 details:=jsonb_strip_nulls(jsonb_build_object(
   'intro',CASE WHEN jsonb_typeof(c->'intro')='string' AND length(c->>'intro') BETWEEN 1 AND 300 THEN c->'intro' END,
   'goals',goals,
   'goalIcons',icons,
   'phrases',phrases,
   'highlight',highlight,
   'image',CASE WHEN path IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object(
     'width',CASE WHEN jsonb_typeof(image->'width')='number' THEN
       CASE WHEN (image->>'width')::numeric BETWEEN 20 AND 45 AND mod((image->>'width')::numeric,1)=0 THEN image->'width' END END,
     'alt',CASE WHEN jsonb_typeof(image->'alt')='string' AND length(btrim(image->>'alt')) BETWEEN 1 AND 160 THEN image->>'alt' END)) END
 ));
 RETURN jsonb_strip_nulls(jsonb_build_object(
   'path',path,
   'cover',jsonb_build_object(
    'title',CASE WHEN jsonb_typeof(p_body->'title')='string' THEN p_body->>'title' ELSE 'Lesson' END,
    'cefr',CASE WHEN jsonb_typeof(p_body->'cefr')='string' THEN p_body->>'cefr' END,
    'duration',CASE WHEN jsonb_typeof(p_body->'duration')='number' THEN p_body->'duration' END,
    'lessonCover',nullif(details,'{}'::jsonb)
   )
 ));
END $$;
REVOKE ALL ON FUNCTION public.pp150_cover(jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
