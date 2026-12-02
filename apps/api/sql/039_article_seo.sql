-- Additive SEO fields; preserve all existing articles and their request hashes.
BEGIN;
ALTER TABLE content.articles
 ADD COLUMN seo_title text NOT NULL DEFAULT '' CHECK(length(seo_title)<=70 AND seo_title !~ '[[:cntrl:]]'),
 ADD COLUMN seo_description text NOT NULL DEFAULT '' CHECK(length(seo_description)<=170 AND seo_description !~ '[[:cntrl:]]'),
 ADD COLUMN seo_noindex boolean NOT NULL DEFAULT false;
COMMIT;
