WITH records AS (
 SELECT site_id, 'NMRI' AS metric, time, value FROM nmri_measurements WHERE quality AND source='pbo_h2o'
 UNION ALL
 SELECT site_id,species,time,value FROM lfmc_samples WHERE quality AND source='dryad_field' AND material='living'
), summary AS (
 SELECT site_id,metric,count(*) AS n,min(time)::date AS first,max(time)::date AS last,round(avg(value)::numeric,4) AS average,round(min(value)::numeric,4) AS low,round(max(value)::numeric,4) AS high
 FROM records GROUP BY site_id,metric
)
SELECT json_agg(summary ORDER BY site_id,metric) FROM summary;
