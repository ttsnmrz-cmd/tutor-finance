-- Extend the installed validator in place, retaining its ACL and other modes.
DO $migration$
DECLARE
 body text:=pg_get_functiondef('public.pp384_validate_intent(jsonb,jsonb)'::regprocedure);
 anchor text:=$a$IF (f LIKE 'free-field:%'$a$;
 addition text:=$board$
 IF f='answers' AND typ='text' AND mode='gallery' AND p_block->'freeBoard'='true'::jsonb THEN
  valid:=kind='set' AND jsonb_typeof(val)='object'
    AND NOT (p_intent ?| ARRAY['exclusive','before','initial','tile','slot','size'])
    AND val-ARRAY['x','y','round','z','text']='{}'::jsonb
    AND jsonb_typeof(val->'round')='string' AND length(val->>'round') BETWEEN 1 AND 128
    AND jsonb_typeof(val->'x')='number' AND (val->>'x')::numeric BETWEEN 0 AND 1
    AND jsonb_typeof(val->'y')='number' AND (val->>'y')::numeric BETWEEN 0 AND 1
    AND jsonb_typeof(val->'z')='number' AND val->>'z' ~ '^[0-9]{1,9}$'
    AND CASE WHEN item ~ '^a([0-9]|[1-3][0-9])$' THEN
      jsonb_typeof(val->'text')='string' AND length(btrim(val->>'text')) BETWEEN 1 AND 300
    WHEN item ~ '^t[0-9]{1,6}$' THEN NOT val ? 'text' AND substr(item,2)::int<n
    WHEN item ~ '^i[0-9]{1,6}$' THEN NOT val ? 'text' AND substr(item,2)::int<jsonb_array_length(p_block->'galleryImages')
      AND (item<>'i0' OR p_block->'boardBackground' IS DISTINCT FROM 'true'::jsonb)
    ELSE item='shuffle' AND NOT val ? 'text' END;
 ELS$board$;
BEGIN
 IF position(addition in body)>0 THEN RETURN; END IF;
 IF position(anchor in body)=0 THEN RAISE EXCEPTION 'Unexpected validator version'; END IF;
 EXECUTE replace(body,anchor,addition||anchor);
END;
$migration$;
