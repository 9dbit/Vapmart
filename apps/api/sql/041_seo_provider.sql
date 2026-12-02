BEGIN;
CREATE TABLE content.seo_provider_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 model text NOT NULL DEFAULT '' CHECK(length(model)<=120),
 encrypted_key text,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 verified_version integer CHECK(verified_version>0),
 verified_at timestamptz,
 updated_by uuid,updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(encrypted_key IS NULL OR length(encrypted_key)<=2048)
);
INSERT INTO content.seo_provider_settings(singleton) VALUES(true);
REVOKE ALL ON content.seo_provider_settings FROM PUBLIC;
ALTER TABLE content.seo_provider_settings ENABLE ROW LEVEL SECURITY;
COMMIT;
