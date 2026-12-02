-- CP56: provider identity, keyword settings, bounded editorial links, indexing review.
BEGIN;
ALTER TABLE content.seo_provider_settings ADD COLUMN provider text NOT NULL DEFAULT 'openai' CHECK(provider IN ('openai','deepseek','unconfigured'));
ALTER TABLE content.seo_provider_settings ADD COLUMN available_models jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(available_models)='array' AND jsonb_array_length(available_models)<=200);
-- Legacy provider was hardcoded. Infer only recognizable model families; require confirmation of every configuration.
UPDATE content.seo_provider_settings SET provider=CASE WHEN model ~* '^deepseek[-_]' THEN 'deepseek' WHEN encrypted_key IS NULL OR model ~* '^(gpt-|chatgpt-|o[1-9](-|$))' THEN 'openai' ELSE 'unconfigured' END,verified_version=NULL,verified_at=NULL,version=version+1,updated_at=now();
ALTER TABLE content.seo_studio_settings ADD COLUMN target_words integer NOT NULL DEFAULT 800 CHECK(target_words IN (500,800,1000,1500));
ALTER TABLE content.seo_studio_settings ADD COLUMN internal_links integer NOT NULL DEFAULT 3 CHECK(internal_links BETWEEN 0 AND 5);
ALTER TABLE content.seo_studio_jobs ADD COLUMN target_words integer CHECK(target_words IN (500,800,1000,1500));
ALTER TABLE content.seo_studio_jobs ADD COLUMN internal_links integer CHECK(internal_links BETWEEN 0 AND 5);
ALTER TABLE content.articles ADD COLUMN related_limit integer NOT NULL DEFAULT 3 CHECK(related_limit BETWEEN 0 AND 5);
ALTER TABLE content.articles ADD COLUMN editorial_education boolean NOT NULL DEFAULT false;
UPDATE content.articles SET editorial_education=true WHERE id IN (SELECT article_id FROM content.seo_studio_jobs WHERE article_id IS NOT NULL);
CREATE TABLE content.seo_indexing_review (
 article_id uuid PRIMARY KEY REFERENCES content.articles(id),
 reviewed_version integer NOT NULL CHECK(reviewed_version>0),
 reviewed_by uuid NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE content.seo_indexing_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON content.seo_indexing_review FROM PUBLIC;
COMMIT;
