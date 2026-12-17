\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE delivery (
 id text, address text, code text, purpose text, entrance text, floor text,
 number text, area numeric, floors integer, shape text
) ON COMMIT DROP;
\copy delivery FROM pstdin CSV
INSERT INTO cadastre_datasets(id,source,effective_date)
VALUES (:'version', :'source', :'snapshot');
CREATE FUNCTION pg_temp.project_shape(shape text) RETURNS geometry
LANGUAGE SQL IMMUTABLE STRICT AS $$
 SELECT ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(shape),7801),4326)
$$;
INSERT INTO cadastre_buildings(dataset_id,building_id,address,floors,purpose,geom)
SELECT DISTINCT ON (id) :'version', id, address, floors, purpose,
 ST_Multi(ST_CollectionExtract(ST_MakeValid(pg_temp.project_shape(shape)),3))
FROM delivery WHERE floors IS NOT NULL OR id ~ '^[0-9]+(\.[0-9]+){3}$'
ORDER BY id, length(shape) DESC;
INSERT INTO cadastre_units(dataset_id,building_id,unit_id,kind,purpose,address,entrance,floor,number,area,shapes)
SELECT :'version', b.building_id, d.id,
 CASE min(d.code) WHEN '500' THEN 'apartment' WHEN '550' THEN 'retail' ELSE 'other' END,
 min(d.purpose), min(d.address), min(d.entrance), string_agg(DISTINCT d.floor, ', ' ORDER BY d.floor),
 min(d.number), CASE WHEN min(d.area)=max(d.area) THEN min(d.area) END,
 jsonb_agg(jsonb_build_object('floor',d.floor,'geometry',ST_AsGeoJSON(pg_temp.project_shape(d.shape),8)::json))
FROM delivery d JOIN cadastre_buildings b ON b.dataset_id=:'version'
 AND b.building_id=regexp_replace(d.id,'\.[0-9]+$','')
GROUP BY b.building_id,d.id;
SELECT count(DISTINCT id) AS source_ids,
 (SELECT count(*) FROM cadastre_buildings WHERE dataset_id=:'version') AS buildings,
 (SELECT count(*) FROM cadastre_units WHERE dataset_id=:'version') AS units FROM delivery;
SELECT 1 / (EXISTS(SELECT FROM cadastre_units WHERE dataset_id=:'version'))::int AS has_units;
INSERT INTO cadastre_current(singleton,dataset_id) VALUES(true, :'version')
 ON CONFLICT(singleton) DO UPDATE SET dataset_id=excluded.dataset_id;
COMMIT;
