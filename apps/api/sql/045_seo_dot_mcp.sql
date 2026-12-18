-- Owner switched editorial generation to dot + existing GitHub/Railway MCP connections.
BEGIN;
ALTER TABLE content.seo_studio_settings ADD COLUMN generation_source text NOT NULL DEFAULT 'api' CHECK(generation_source IN ('api','dot_mcp'));
ALTER TABLE content.seo_studio_jobs ADD COLUMN dot_date date UNIQUE;
UPDATE content.seo_studio_settings SET generation_source='dot_mcp',auto_cover=false,version=version+1,updated_at=now();
INSERT INTO content.seo_studio_settings_audit(actor_id,before_data,after_data)
SELECT updated_by,'{"generationSource":"api"}'::jsonb,'{"generationSource":"dot_mcp","reason":"owner_requested_no_ai_api"}'::jsonb FROM content.seo_studio_settings WHERE updated_by IS NOT NULL;
COMMIT;
