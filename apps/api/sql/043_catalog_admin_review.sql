-- Human decisions bind to the exact product content, never to keyword removal.
BEGIN;
CREATE TABLE product.catalog_review_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 mode text NOT NULL DEFAULT 'all' CHECK(mode IN ('all','flagged')),
 version integer NOT NULL DEFAULT 1, updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO product.catalog_review_settings(singleton) VALUES(true);
CREATE TABLE product.catalog_content_reviews (
 product_id uuid PRIMARY KEY REFERENCES product.products(id),
 decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 snapshot jsonb NOT NULL, reviewer_id uuid NOT NULL,
 notes text NOT NULL CHECK(length(trim(notes)) BETWEEN 10 AND 1000), reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION product.catalog_content_snapshot(p jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
 SELECT jsonb_object_agg(k,coalesce(p->k,'null'::jsonb)) FROM unnest(ARRAY[
 'name','description','slug','sku','attributes','option_values','category','brand_id',
 'image_url','gallery_urls','product_type','parent_product_id']) k;
$$;
CREATE FUNCTION product.catalog_content_allowed(p jsonb) RETURNS boolean
LANGUAGE sql STABLE AS $$
 SELECT CASE
 WHEN r.decision='rejected' THEN false
 WHEN r.decision='approved' AND r.snapshot=product.catalog_content_snapshot(p) THEN true
 WHEN s.mode='flagged' AND product.catalog_content_snapshot(p)::text !~* '(nicotine|nikotin|vape|vaping|rokok|tobacco|e-cig|e-liquid|e-juice|saltnic|iqos)' THEN true
 ELSE false END
 FROM product.catalog_review_settings s LEFT JOIN product.catalog_content_reviews r ON r.product_id=(p->>'id')::uuid
 WHERE s.singleton;
$$;
ALTER TABLE product.products DROP CONSTRAINT no_restricted_product_terms;
ALTER TABLE product.products DROP CONSTRAINT product_no_restricted_identifiers;
CREATE OR REPLACE FUNCTION product.enforce_published_catalog_content() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,product AS $$
DECLARE effective_active boolean := false;
BEGIN
 IF NOT NEW.is_active THEN RETURN NEW; END IF;
 IF NEW.parent_product_id IS NULL THEN effective_active := true;
 ELSE SELECT p.is_active INTO effective_active FROM product.products p WHERE p.id=NEW.parent_product_id FOR SHARE;
 END IF;
 -- Stock/price maintenance does not invalidate an unchanged existing listing.
 IF TG_OP='UPDATE' AND OLD.is_active AND NEW.parent_product_id IS NOT DISTINCT FROM OLD.parent_product_id
 AND product.catalog_content_snapshot(to_jsonb(NEW))=product.catalog_content_snapshot(to_jsonb(OLD)) THEN RETURN NEW; END IF;
 IF coalesce(effective_active,false) AND NOT coalesce(product.catalog_content_allowed(to_jsonb(NEW)),false) THEN
  RAISE EXCEPTION 'Persetujuan konten admin diperlukan. Nonaktifkan produk sebelum mengubah konten tayang; simpan lalu tinjau ulang.' USING ERRCODE='23514',CONSTRAINT='published_catalog_content';
 END IF;
 IF NEW.parent_product_id IS NULL THEN
  PERFORM p.id FROM product.products p WHERE p.parent_product_id=NEW.id AND p.is_active AND p.archived_at IS NULL
   AND NOT coalesce(product.catalog_content_allowed(to_jsonb(p)),false) FOR SHARE;
  IF FOUND THEN RAISE EXCEPTION 'Persetujuan konten admin diperlukan untuk varian aktif.' USING ERRCODE='23514',CONSTRAINT='published_catalog_child_content'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER published_catalog_content_guard ON product.products;
CREATE TRIGGER published_catalog_content_guard BEFORE INSERT OR UPDATE OF name,description,slug,sku,attributes,option_values,is_active,parent_product_id,category,brand_id,image_url,gallery_urls,product_type
 ON product.products FOR EACH ROW EXECUTE FUNCTION product.enforce_published_catalog_content();
COMMIT;
