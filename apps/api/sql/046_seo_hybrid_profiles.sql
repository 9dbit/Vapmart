BEGIN;
ALTER TABLE content.seo_studio_settings DROP CONSTRAINT seo_studio_settings_generation_source_check;
ALTER TABLE content.seo_studio_settings ADD CONSTRAINT seo_studio_settings_generation_source_check CHECK(generation_source IN ('api','dot_mcp','hybrid'));
ALTER TABLE content.seo_studio_settings ADD COLUMN quota_mode text NOT NULL DEFAULT 'shared' CHECK(quota_mode IN ('shared','per_channel'));
ALTER TABLE content.seo_studio_settings ADD COLUMN dot_brief text NOT NULL DEFAULT '' CHECK(length(dot_brief)<=3000);
ALTER TABLE content.seo_studio_settings ADD COLUMN dot_brief_public boolean NOT NULL DEFAULT false;
ALTER TABLE content.seo_studio_settings ADD COLUMN dot_brief_version integer NOT NULL DEFAULT 1;
ALTER TABLE content.seo_studio_settings ADD COLUMN next_api_generation_at timestamptz;
UPDATE content.seo_studio_settings SET next_api_generation_at=next_generation_at;
ALTER TABLE content.seo_studio_jobs ADD COLUMN generation_channel text NOT NULL DEFAULT 'api' CHECK(generation_channel IN ('api','dot'));
ALTER TABLE content.seo_studio_jobs ADD COLUMN provider_id text;
ALTER TABLE content.seo_studio_jobs ADD COLUMN brief_snapshot text NOT NULL DEFAULT '';
UPDATE content.seo_studio_jobs SET generation_channel='dot',provider_id='dot' WHERE dot_date IS NOT NULL;
ALTER TABLE content.seo_studio_attempts ADD COLUMN generation_channel text NOT NULL DEFAULT 'api' CHECK(generation_channel IN ('api','dot'));
UPDATE content.seo_studio_attempts a SET generation_channel=j.generation_channel FROM content.seo_studio_jobs j WHERE j.id=a.job_id;
CREATE TABLE content.seo_provider_profiles (
 provider text PRIMARY KEY CHECK(provider IN ('openai','deepseek','qwen')),
 model text NOT NULL DEFAULT '',encrypted_key text,
 version integer NOT NULL DEFAULT 1,verified_version integer,verified_at timestamptz,
 updated_by uuid,updated_at timestamptz NOT NULL DEFAULT now(),available_models jsonb NOT NULL DEFAULT '[]'::jsonb,
 brief text NOT NULL DEFAULT '' CHECK(length(brief)<=3000),
 region text NOT NULL DEFAULT 'singapore' CHECK(region IN ('singapore','beijing','virginia')),
 workspace_id text NOT NULL DEFAULT '' CHECK(workspace_id='' OR workspace_id ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,63}$')
);
INSERT INTO content.seo_provider_profiles(provider,model,encrypted_key,version,verified_version,verified_at,updated_by,updated_at,available_models)
SELECT provider,model,encrypted_key,version,verified_version,verified_at,updated_by,updated_at,available_models FROM content.seo_provider_settings WHERE provider IN ('openai','deepseek');
INSERT INTO content.seo_provider_profiles(provider) VALUES('openai'),('deepseek'),('qwen') ON CONFLICT DO NOTHING;
ALTER TABLE content.seo_provider_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON content.seo_provider_profiles FROM PUBLIC;
ALTER TABLE content.seo_provider_settings DROP CONSTRAINT seo_provider_settings_provider_check;
ALTER TABLE content.seo_provider_settings ADD CONSTRAINT seo_provider_settings_provider_check CHECK(provider IN ('openai','deepseek','qwen','unconfigured'));
-- Legacy fields stay for rollback compatibility; the selected provider is only a pointer now.
COMMIT;
