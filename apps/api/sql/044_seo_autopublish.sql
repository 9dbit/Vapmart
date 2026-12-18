-- Explicit per-site automation authorization; existing installations stay in review mode.
BEGIN;
ALTER TABLE content.seo_studio_settings ADD COLUMN auto_publish boolean NOT NULL DEFAULT false;
ALTER TABLE content.seo_studio_settings ADD COLUMN auto_publish_by uuid;
ALTER TABLE content.seo_studio_settings ADD COLUMN next_generation_at timestamptz;
ALTER TABLE content.seo_studio_settings ADD CONSTRAINT seo_auto_authorization CHECK(NOT auto_publish OR auto_publish_by IS NOT NULL);
ALTER TABLE content.seo_studio_jobs ADD COLUMN auto_publish boolean NOT NULL DEFAULT false;
ALTER TABLE content.seo_studio_jobs ADD COLUMN recurring boolean NOT NULL DEFAULT false;
-- Settings history records who enabled or paused automatic publication.
CREATE TABLE content.seo_studio_settings_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id uuid NOT NULL,before_data jsonb NOT NULL,after_data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE content.seo_studio_settings_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON content.seo_studio_settings_audit FROM PUBLIC;
-- Remove legacy credential-like values accidentally saved as a model name.
UPDATE content.seo_provider_settings SET model='',verified_version=NULL,verified_at=NULL,version=version+1,updated_at=now() WHERE model ~* '^sk[-_]';
COMMIT;
