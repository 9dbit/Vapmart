-- Private editorial scheduler. No jobs or public articles are seeded.
BEGIN;
CREATE TABLE content.seo_studio_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 articles_per_week integer NOT NULL DEFAULT 3 CHECK(articles_per_week IN (1,3,5,7)),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 updated_by uuid,updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO content.seo_studio_settings(singleton) VALUES(true);
CREATE TABLE content.seo_studio_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 topic_key text NOT NULL UNIQUE CHECK(length(topic_key) BETWEEN 1 AND 100),
 topic_title text NOT NULL CHECK(length(topic_title) BETWEEN 3 AND 160),
 generate_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','generating','review','approved','published','failed','cancelled')),
 article_id uuid UNIQUE REFERENCES content.articles(id),
 created_by uuid NOT NULL,approved_by uuid,approved_version integer CHECK(approved_version>0),
 publish_at timestamptz,published_at timestamptz,error_code text,
 claimed_at timestamptz,claim_token uuid,content_hash char(64) UNIQUE,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status NOT IN ('review','approved','published') OR article_id IS NOT NULL),
 CHECK(status NOT IN ('approved','published') OR (approved_by IS NOT NULL AND approved_version IS NOT NULL AND publish_at IS NOT NULL)),
 CHECK(status<>'published' OR published_at IS NOT NULL)
);
CREATE INDEX seo_studio_generation_due ON content.seo_studio_jobs(generate_at,id) WHERE status='planned';
CREATE INDEX seo_studio_publication_due ON content.seo_studio_jobs(publish_at,id) WHERE status='approved';
CREATE TABLE content.seo_studio_attempts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 job_id uuid NOT NULL REFERENCES content.seo_studio_jobs(id),
 started_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seo_studio_attempts_date ON content.seo_studio_attempts(started_at);
REVOKE ALL ON content.seo_studio_settings,content.seo_studio_jobs,content.seo_studio_attempts FROM PUBLIC;
ALTER TABLE content.seo_studio_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.seo_studio_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.seo_studio_jobs ENABLE ROW LEVEL SECURITY;
COMMIT;
