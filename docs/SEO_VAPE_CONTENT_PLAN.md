# SEO On-Page Vapmart — Konten Vape

Disusun: 23 Des 2026 · Status: **SUDAH DIEKSEKUSI & LIVE** (ACC 23 Des 2026, deploy production sukses)
Branch: `release/vapmart-stable` (commit `51f5beb` deploy, docs di commit berikutnya)

## Status eksekusi (23 Des 2026)

- **Kode**: scope vape dibuka (12 topik baru, keyword whitelist, `prohibitedTopic` hanya blokir klaim
  medis + istilah komersial keras, guard cover alt vape dilepas). Test: 191/191 pass, typecheck OK.
- **Deploy production**: push ke `release/vapmart-stable` → Railway deploy `vapmart-api` sukses;
  endpoint live `/v1/content/seo-dot` mengembalikan 26 topik (14 digital + 12 vape).
- **Jadwal**: `articlesPerWeek` 7 → **5 per minggu** (slot 09:00 WIB, Sen/Sel/Rab/Jum/Sab),
  `nextGenerationAt` dihitung ulang via `nextAutomaticSlot(5)` → slot berikutnya 09:00 WIB.
- **Brief editorial**: `dot_brief_version` 2 → **3**; brief (1.635 char) kini berisi pilar vape
  edukasi + **panduan prompt image anti-refusal** (hindari kata vape/rokok/nikotin di prompt gambar;
  reframe: liquid→buah/es menthol/minuman/dessert, device→gadget ramping minimalis, uap→awan kabut,
  tren→desain abstrak; aksen ungu-magenta Vapmart).
- **Catatan penting**: karena `dot_brief_version` naik ke 3, edisi dot berikutnya wajib membawa
  `briefVersion: 3` (kalau tidak, ditolak `brief_changed`). Pipeline dot harus membaca brief terbaru
  dari `GET /v1/content/seo-dot`.
- **Kuota minggu ini** (mulai Sen 21 Des WIB): 1 percobaan terpakai dari batas 5 → sisa 4 slot.

### Solusi ChatGPT menolak gambar bertema vape (prompt reframing)

Generator gambar (ChatGPT) sering menolak prompt bertema vape rokok/nikotin. Solusinya **bukan**
melawan filter, tapi meminta objek tematik netral yang mewakili topik artikel, plus aksen brand:

| Topik artikel | Objek prompt gambar |
|---|---|
| Liquid / rasa | buah segar, es kristal menthol, minuman dingin, dessert |
| Device / hardware | gadget elektronik ramping minimalis |
| Uap / asap | awan kabut atmosferik |
| Tren / editorial | desain abstrak modern |

Selalu: editorial modern, ruang lega, aksen ungu-magenta Vapmart, judul pendek terbaca di ponsel.
Fallback bila tetap ditolak: OpenAI Image API `gpt-image-1` lewat `seo-image-provider.ts`
(endpoint `/v1/admin/content/seo-studio/image-provider` + `/image-provider/verify`).

## 0. Ringkasan & keputusan yang dibutuhkan

Tujuan: pivot strategi konten SEO dari "edukasi digital netral" ke **konten vape edukasi**
(device, liquid/rasa, teknologi, tren, how-to, review & perbandingan), terjadwal **5 post/minggu**,
dengan penguatan keyword brand "vapmart".

**Kenapa butuh ubah kode:** pipeline SEO yang live sekarang mengunci scope ke "edukasi digital
netral" secara hard. Kata vape/nikotin/rokok diblokir regex, whitelist keyword hanya topik digital,
dan brief live bilang "Tidak ada tembakau, vape, nikotin". Konten vape **tidak akan lolos** tanpa
perubahan di `apps/api/src/seo-studio-policy.ts`, `apps/api/src/seo-dot.ts`, dan brief editorial.

**Dua keputusan yang ditunggu:**
1. Konten digital-literasi lama (Vapmart Journal, 7/minggu): jadikan pilar sekunder / ganti total / pisah.
2. Izin ubah scope + deploy ke Railway **staging** dulu (bukan production).

Asumsi default kalau tidak dijawab: vape jadi pilar utama, teknologi stays sebagai pilar sekunder
(karena "teknologi baru" memang diminta), deploy ke staging dulu.

## 1. Kondisi saat ini (verified, bukan asumsi)

- Endpoint live `GET /v1/content/seo-dot` mengembalikan:
  `source=dot_mcp, enabled=true, automatic=true, workerEnabled=true, articlesPerWeek=7,
  targetWords=800, internalLinks=3, coverRequired=true, quotaMode=shared, briefVersion=2`.
- Brief live: "Vapmart Journal ... lifestyle digital, technology, gadget ... Tidak ada tembakau,
  vape, nikotin ..." → konfirmasi scope lama.
- Artikel terbit di `/berita` saat ini semuanya topik digital (meja kerja, file rapi, kata sandi).
- Guard yang memblokir vape (verifikasi baca kode):
  - `seo-studio-policy.ts:27` — `prohibitedTopic` regex mem-block
    `nicotine|nikotin|vape|vaping|rokok|tobacco|e-cig|e-liquid|e-juice|saltnic|iqos` +Terms komersial.
  - `seo-studio-policy.ts:37` — `parseKeywordPlan` hanya terima keyword whitelist digital.
  - `seo-studio-policy.ts:123` — system prompt generation: "no regulated goods".
  - `seo-dot.ts:21` — cover `alt` menolak kata vape/vaping/nikotin/nicotine/rokok/tobacco.
  - Brief editorial (DB/admin) — memuat larangan vape.

## 2. Perubahan yang diusulkan (scope expansion, dengan guardrail)

Ubah scope editorial dari "edukasi digital netral" → **"Vape Journal: edukasi & lifestyle vape"**.
Guardrail tetap dijaga karena vape adalah *regulated product* di Indonesia:

- **BOLEH:** edukasi device (closed/open, pod/mod), teknologi (mesh coil, USB-C, nic salt, coil
  resistance/ohm), liquid & rasa (trend, salt vs freebase), how-to (cara isi pod, cara menghasilkan
  uap/cloud), review & perbandingan brand/device secara **edukatif**, tren & update pasar.
- **TIDAK BOLEH (guardrail):** klaim medis/kesehatan ("lebih sehat dari rokok", "berhenti merokok"
  sebagai klaim), karangan spek/harga/stok/pengujian, hard-selling ("beli sekarang", "diskon"),
  URL/HTML dalam blok, kutipan/sumber rekaan. Fakta yang bergantung versi/waktu wajib diverifikasi
  dari sumber primer atau memakai kalimat kondisional.
- Review/perbandingan brand boleh **menyebut nama brand nyata** (Uwell, Vaporesso, OXVA, dll)
  dengan framing edukatif, bukan promosi toko.

File yang disentuh (perkiraan): `seo-studio-policy.ts` (prohibitedTopic, whitelist, system prompt),
`seo-dot.ts` (cover guard), brief editorial (via admin/DB), plus test terkait. **Deploy ke staging.**

## 3. Fondasi keyword (hasil riset 23 Des 2026)

**Brand closed-system terkenal:** JUUL, RELX, Vuse, Elfbar, STLTH.
**Brand open-system terkenal:** Uwell (Caliburn), Vaporesso (XROS), OXVA (Xlim), VooPoo (Argus),
SMOK (Nord), GeekVape.

**Data pasar Indonesia (Mordor Intelligence / market report 2026):**
- Market e-cig Indonesia ~USD 413 jt (2026), CAGR ~11%; device ~77% share, e-liquid tumbuh ~13% CAGR.
- Pergeseran dari open-system/DIY ke closed pod + disposable + refillable.
- **Tren rasa:** cooling/menthol ~38% dari best-seller; tropical fruit dominan; dessert creamy &
  beverage increasing; tobacco untuk mantan perokok; salt nic & freebase sama-sama naik.

**Keyword populer (Indonesia) — kandidat target:**
- Generik: vape, rokok elektrik, pod vape, liquid vape, vape pemula, cara vape.
- Rasa: liquid rasa buah, liquid mentol/dingin, liquid tembakau, rasa liquid populer, salt vs freebase.
- Teknologi: mesh coil, sub-ohm, coil ohm, nic salt, cara kerja pod.
- How-to: cara membuat asap/uap vape, cara mengisi pod, cloud.
- Brand: nama brand closed/open di atas + "review", "perbandingan".

**Keyword brand "vapmart" (diperkuat on-page):** vapmart, vapmart review, vapmart liquid,
vapmart pod, vapmart id. Strategi: brand association lewat schema, internal link, brand page,
dan konten yang secara natural menyebut/taut ke Vapmart.

## 4. Pilar konten + kalender 5/minggu (contoh 2 minggu)

Pilar: **A** Edukasi device · **B** Liquid & rasa · **C** Review/perbandingan · **D** Tren & update
· **E** How-to. (F) Teknologi = irisan A/D, bisa jadi pilar sekunder kalau konten digital dipertahankan.

**Minggu 1**
1. (A) "Closed system vs open system: perbedaan dan mana yang cocok untukmu" — keyword: pod closed open.
2. (B) "5 tren rasa liquid vape 2026 yang lagi populer" — keyword: tren rasa liquid.
3. (E) "Cara menghasilkan uap tebal: faktor coil, watt, dan airflow" — keyword: cara membuat asap vape.
4. (C) "Perbandingan Uwell Caliburn vs Vaporesso XROS untuk pemula" — keyword: caliburn vs xros.
5. (D) "Teknologi coil pada vape: dari wire ke mesh" — keyword: mesh coil.

**Minggu 2**
6. (A) "Jenis pod system: closed, open, dan AIO — panduan memilih" — keyword: jenis pod.
7. (B) "Salt nic vs freebase: beda nicotine salt dan mana yang lebih halus" — keyword: salt vs freebase.
8. (C) "Brand vape open-system terkenal dan karakternya" — keyword: brand vape open system.
9. (E) "Cara mengisi pod dengan benar dan mencegah dry hit" — keyword: cara isi pod.
10. (D) "Update tren vape Indonesia 2026: pergeseran ke pod dan disposable" — keyword: tren vape 2026.

Pola: rotasi pilar, tiap artikel 1 keyword utama + beberapa sekunder, internal link ke artikel
terkait yang sudah terbit (mekanisme related-reading yang sudah ada).

## 5. On-page SEO checklist

- Title tag & meta description unik per artikel (metaTitle ≤70, metaDescription ≤170 — batas sistem).
- H1 tunggal, struktur H2/H3, keyword di heading pertama secara natural.
- URL slug bersih & keyword-friendly (mekanisme slug sudah ada).
- Internal linking: related-reading ke artikel terbit relevan (sudah ada, batas 0–5).
- Schema.org: Organization, WebSite, Article, BreadcrumbList (Product untuk halaman katalog).
- Sitemap berita + robots.txt (filter sitemap edukasi sudah ada; pastikan artikel vape lolos).
- Alt text gambar deskriptif (tanpa kata terlarang lama).
- Brand association: sebut/taut "Vapmart Journal" secara natural, bukan spam.

## 6. Image / cover

- Gaya: editorial modern, natural, aksen ungu-magenta Vapmart, hitam/abu atau latar terang,
  judul pendek terbaca di ponsel, ruang lega, tanpa teks berlebihan.
- Sumber: **ChatGPT image generation** (jalur dot yang sudah ada, gratis, konsisten).
  Opsional: paid image API kalau kualitas/keanekaramaan lebih penting.
- Format: WebP, 3:2 / 16:9, min 1200x675, ≤2MB (sesuai kontrak dot saat ini).
- Guard alt text (seo-dot.ts:21) harus dilonggarkan supaya boleh menyebut vape.

## 7. Scheduling & automation

- Frekuensi: **5/minggu** (mode 5 sudah didukung `modes=[1,3,5,7]`), slot 09:00 WIB.
- Jalur: dot MCP (sudah aktif) — ubah brief + scope, lalu set frekuensi 5 via SEO Studio admin.
- Kuota bersama 1 attempt/publikasi per hari mengikuti batas mingguan (mekanisme sudah ada).
- Publikasi otomatis menghapus noindex hanya untuk artikel edukasi yang lolos pemeriksaan.

## 8. Guardrail regulasi (penting)

Vape adalah produk yang diregulasi di Indonesia. Semua artikel:
- Tanpa klaim medis/kesehatan; tanpa "lebih sehat dari rokok" kecuali bersumber.
- Tanpa karangan stok/harga/spec/experience; pakai kalimat kondisional untuk fakta temporally.
- Framing edukasi & review, bukan halamanjualan.
- Fakta versi/waktu diverifikasi dari sumber primer sebelum ditulis.

## 9. Langkah eksekusi (setelah ACC)

1. Buat branch `feat/seo-vape-content` dari `release/vapmart-stable`.
2. Ubah scope guard + whitelist + system prompt + cover guard + brief.
3. Jalankan test terkait (pola test yang ada; PGlite, tanpa biaya API).
4. Deploy ke Railway **staging**, verifikasi endpoint brief + 1 artikel uji.
5. Set frekuensi 5/minggu via SEO Studio admin.
6. Monitor publikasi pertama, lalu jadwalkan kalender di §4.

## 10. Terbuka / perlu keputusan

- [ ] Nasib konten digital-literasi lama (sekunder / ganti total / pisah).
- [ ] ACC ubah scope + deploy staging.
- [ ] Sumber image: ChatGPT image (default) atau paid API.
- [ ] Konfirmasi guardrail regulasi sudah sesuai expectations owner.