BEGIN;
ALTER TABLE content.seo_studio_settings ADD COLUMN dot_cover_required boolean NOT NULL DEFAULT false;
-- Owner requested active dot publishing with this public editorial brief on 2026-12-18.
-- Apply only where a currently active admin has already authorized automatic publishing.
DO $$
DECLARE before_row record;after_data jsonb;
BEGIN
 SELECT * INTO before_row FROM content.seo_studio_settings WHERE singleton=true FOR UPDATE;
 IF before_row.auto_publish AND EXISTS(SELECT 1 FROM public.staff_roles WHERE user_id=before_row.auto_publish_by AND role='admin' AND is_active=true) THEN
  UPDATE content.seo_studio_settings SET enabled=true,generation_source='dot_mcp',dot_cover_required=true,dot_brief_public=true,dot_brief='Vapmart Journal: artikel Indonesia orisinal tentang lifestyle digital, technology, dan gadget untuk pembaca umum. Rotasikan topik: meja kerja ringkas, kebiasaan digital, perawatan gadget, konektivitas, penyimpanan file, privasi, aksesibilitas, serta cara memahami fitur perangkat. Beri langkah praktis dan contoh sehari-hari; gunakan gaya modern, hangat, jelas, tidak berlebihan. Kaitkan secara natural dengan Vapmart Journal sebagai ruang belajar tentang teknologi dalam keseharian, bukan klaim produk atau promosi toko. Jangan mengarang stok, harga, spesifikasi, pengalaman pengujian, atau rekomendasi produk Vapmart. Tidak ada tembakau, vape, nikotin, transaksi, kesehatan atau medis. Fakta temporer harus diverifikasi dari sumber primer. Setiap artikel wajib memiliki cover orisinal buatan ChatGPT yang sesuai isi: editorial modern, aksen ungu-magenta Vapmart, hitam/abu atau latar terang, hierarki font kuat, judul pendek terbaca di ponsel, ruang lega, tanpa tulisan terpotong. Variasikan komposisi, visual, dan tipografi sesuai topik; jangan menyalin foto/desain pihak lain. Teks kecil VAPMART JOURNAL boleh digunakan. Periksa ejaan dan visual sebelum publikasi.',dot_brief_version=dot_brief_version+1,version=version+1,updated_at=now() WHERE singleton=true;
  SELECT to_jsonb(s) INTO after_data FROM content.seo_studio_settings s WHERE singleton=true;
  INSERT INTO content.seo_studio_settings_audit(actor_id,before_data,after_data) VALUES(before_row.auto_publish_by,to_jsonb(before_row),after_data);
 END IF;
END $$;
COMMIT;
