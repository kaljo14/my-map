-- Use a consistent snapshot. Data is streamed to location-report.mjs.
-- The optional baseline switch supports pre-61 source-only comparisons.
\if :{?baseline}
\set inventory offers
\else
\set inventory located_offers
\endif
WITH ranked AS (
 SELECT o.source,o.external_id,o.location, b.fields->>'neighborhood' AS district,
   o.property_group IS NULL OR row_number() OVER (PARTITION BY o.property_group ORDER BY
     o.missing_count,o.location IS NULL,b.fields->>'price_eur' IS NULL,o.source,o.external_id)=1 AS winner,
\if :{?baseline}
   NULL::text AS rule, NULL::text AS decision
\else
   o.location_rule AS rule, r.decision
\endif
 FROM :inventory o JOIN offer_observations b ON b.id=o.current_observation
\if :{?baseline}
\else
 LEFT JOIN latest_location_reviews r ON (r.source,r.external_id,r.observation_id)=(o.source,o.external_id,o.current_observation)
\endif
 WHERE o.lifecycle='active' AND o.source IN ('imot','imot_sale','imoti','imoti_sale','home2u','home2u_sale',
    'address','address_sale','bgproperties','bgproperties_sale')
)
SELECT json_build_array(source,external_id,district,ST_X(location),ST_Y(location),rule,decision)
FROM ranked WHERE winner;
