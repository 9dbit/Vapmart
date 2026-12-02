-- Content is administered through authenticated API endpoints; no public draft or synthetic article seed.
BEGIN;
CREATE TABLE content.website_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 config jsonb NOT NULL CHECK(jsonb_typeof(config)='object'),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 updated_by uuid,updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO content.website_settings(singleton,config) VALUES(true,'{
 "sections":[{"id":"hero","visible":true},{"id":"categories","visible":true},{"id":"products","visible":true},{"id":"membership","visible":true},{"id":"brands","visible":true}],
 "categoriesTitle":"Belanja berdasarkan kategori","productsTitle":"Produk Pilihan","categoryIds":[],"productsPerCategory":8,
 "membershipTitle":"Belanja lebih seru jadi member.","membershipText":"Akun, Coin, dan benefit dalam satu tempat.","membershipButtonText":"Lihat benefit",
 "brandTitle":"Brand Partner","footerText":"Jelajahi brand dan koleksi pilihan di Vapmart.",
 "socials":{"facebook":"","instagram":"","youtube":"","tiktok":""}
}'::jsonb);
CREATE TABLE content.articles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_key uuid NOT NULL UNIQUE,request_hash char(64) NOT NULL,
 title text NOT NULL CHECK(length(title) BETWEEN 3 AND 160),
 slug text NOT NULL UNIQUE CHECK(length(slug) BETWEEN 1 AND 120 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 excerpt text NOT NULL DEFAULT '' CHECK(length(excerpt)<=320),
 cover_asset_id uuid REFERENCES product.media_assets(id),cover_alt text NOT NULL DEFAULT '' CHECK(length(cover_alt)<=240),
 blocks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(blocks)='array' AND jsonb_array_length(blocks)<=100),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 published_at timestamptz,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(cover_asset_id IS NULL OR length(cover_alt)>0),
 CHECK(status<>'published' OR (published_at IS NOT NULL AND length(excerpt)>=10 AND jsonb_array_length(blocks)>0))
);
CREATE INDEX articles_public_date ON content.articles(published_at DESC,id DESC) WHERE status='published';
CREATE INDEX articles_admin_date ON content.articles(updated_at DESC,id DESC);
CREATE TABLE content.cms_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 entity_type text NOT NULL CHECK(entity_type IN ('website','article')),
 entity_id uuid REFERENCES content.articles(id),actor_id uuid NOT NULL,
 action text NOT NULL,before_data jsonb,after_data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((entity_type='website' AND entity_id IS NULL) OR (entity_type='article' AND entity_id IS NOT NULL))
);
CREATE INDEX cms_audit_entity ON content.cms_audit(entity_type,entity_id,created_at DESC);
REVOKE ALL ON content.website_settings,content.articles,content.cms_audit FROM PUBLIC;
ALTER TABLE content.website_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE content.cms_audit ENABLE ROW LEVEL SECURITY;
COMMIT;
