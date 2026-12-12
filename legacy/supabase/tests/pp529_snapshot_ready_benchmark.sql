-- Run through pp529_snapshot_deadline.sql with -v long_ready_bench=1.
-- The surrounding test has created the baseline and candidate in a disposable database.
SELECT fixture_seed(10000,1000,0);
CREATE TEMP TABLE sample (position text, pair int, variant text, ms double precision);
DO $bench$
DECLARE i int; pick int; prev int; variant boolean; started timestamptz; elapsed double precision; band text;
BEGIN
 FOR i IN 0..122 LOOP
   band := CASE i%3 WHEN 0 THEN 'early' WHEN 1 THEN 'middle' ELSE 'late' END;
   pick := CASE i%3 WHEN 0 THEN 1 WHEN 1 THEN 3334 ELSE 6667 END + ((i*2329)%3333);
   UPDATE lessons SET date=CURRENT_DATE+2 WHERE id=prev;
   UPDATE lessons SET date=CURRENT_DATE-2 WHERE id=pick;
   prev := pick;
   FOREACH variant IN ARRAY ARRAY[(i/3)%2=0,(i/3)%2<>0] LOOP
      BEGIN
         started:=clock_timestamp();
         IF variant THEN PERFORM public.finish_due_snapshot_sessions(now()-interval '1 day');
         ELSE PERFORM public.fixture_baseline(now()-interval '1 day'); END IF;
         elapsed:=1000*extract(epoch from clock_timestamp()-started);
         IF (SELECT count(*) FROM live_sessions WHERE status='completed')<>1
            OR NOT EXISTS(SELECT FROM live_sessions WHERE id=pick AND status='completed' AND material_snapshot_id=pick)
            OR EXISTS(SELECT FROM fixture_grants WHERE id=pick)
            OR NOT EXISTS(SELECT FROM fixture_progress WHERE id=pick AND revision=1) THEN
            RAISE EXCEPTION 'fixture mismatch pair %',i;
         END IF;
         RAISE SQLSTATE 'P0529';
      EXCEPTION WHEN SQLSTATE 'P0529' THEN NULL;
      END;
      IF i>=3 THEN INSERT INTO sample VALUES(band,i,CASE WHEN variant THEN 'candidate' ELSE 'baseline' END,elapsed); END IF;
   END LOOP;
 END LOOP;
END $bench$;
SELECT coalesce(position,'all') part,variant,count(*) n,
  round((percentile_cont(.50) within group(order by ms))::numeric,3) p50,
  round((percentile_cont(.95) within group(order by ms))::numeric,3) p95
FROM sample GROUP BY GROUPING SETS ((position,variant),(variant)) ORDER BY 1,2;
SELECT round((percentile_cont(.50) within group(order by c.ms-b.ms))::numeric,3) paired_p50_delta_ms,
       round((percentile_cont(.95) within group(order by c.ms-b.ms))::numeric,3) paired_p95_delta_ms
FROM sample c JOIN sample b USING(pair) WHERE c.variant='candidate' AND b.variant='baseline';
