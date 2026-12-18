# Vapmart — artikel umum melalui dot dan MCP

Pemilik memilih pembuatan artikel di dot/ChatGPT, tanpa API key model AI. Jalur yang digunakan adalah koneksi MCP GitHub dan Railway yang sudah tersedia; ini bukan konektor Vapmart OAuth tersendiri. Tidak bergantung pada Mac atau Windows yang menyala.

## Alur

1. Tugas dot membaca brief publik di `https://vapmart-api-staging.up.railway.app/v1/content/seo-dot`.
2. Jika `source=dot_mcp`, `enabled=true`, `automatic=true`, worker aktif, slot sudah tiba dan `todayReceived=false`, dot menulis satu artikel edukasi digital orisinal sekitar target kata.
3. Dot mengirim **satu file konten** melalui GitHub MCP ke repo `9dbit/Vapmart`, branch `release/vapmart-stable`, path `apps/api/resources/dot-articles/YYYY-MM-DD.json` menurut tanggal Asia/Jakarta.
4. Push memicu deployment API Railway. Worker menerima edisi hari ini dari resource yang dibundel, memeriksa isi, kuota, duplikasi, serta izin admin pengaktif, lalu menerbitkan. Proses pengiriman membutuhkan beberapa menit dan tidak menjamin tepat pada detik jadwal.
5. Dot memverifikasi artikel publik dan sitemap. Hanya URL yang benar-benar terbit boleh dilaporkan sebagai berhasil.

Tidak ada panggilan generasi ke OpenAI, DeepSeek atau provider gambar pada mode ini. API provider tetap opsi terpisah dan tidak aktif. Cover manual/OFF. Jadwal dot di ChatGPT memicu penulisan; worker website hanya menerima hasil dan menjalankan publikasi, bukan membangunkan dot.

## Kontrak konten

Contoh lengkap pertama terdapat pada `apps/api/resources/dot-articles/2026-12-18.json`. Format:

```json
{
  "version": 1,
  "date": "YYYY-MM-DD",
  "topicKey": "kata-sandi-unik",
  "draft": {
    "title": "Judul artikel maksimal 160 karakter",
    "excerpt": "Ringkasan 10 sampai 320 karakter.",
    "metaTitle": "Judul pencarian maksimal 70 karakter",
    "metaDescription": "Deskripsi pencarian maksimal 170 karakter.",
    "blocks": [
      {"type": "paragraph", "text": "Pembuka artikel lengkap."},
      {"type": "heading", "text": "Subjudul"},
      {"type": "paragraph", "text": "Pembahasan lengkap."}
    ]
  }
}
```

Gunakan topicKey dari brief. Tulis isi asli, sekitar 800 kata, pembuka berupa paragraf, minimal dua heading dan empat blok, maksimal 20 blok dan 50.000 karakter seluruh JSON. Jangan menyalin contoh pendek di atas sebagai artikel. Tidak boleh HTML, URL dalam blok, produk, promosi penjualan, tembakau/vape/nikotin, klaim medis, atau kutipan/sumber rekaan. Fakta yang bergantung versi atau waktu perlu diperiksa dari sumber primer sebelum ditulis; utamakan edukasi umum yang tidak lekas kedaluwarsa. Judul harus berbeda dari riwayat publik dan sudut pembahasan perlu berganti.

## Pengamanan dan operasional

- Maksimal satu edisi diterima per tanggal WIB; tanggal lama atau mendatang tidak diterima. Terlambat satu hari tidak menyebabkan backlog terbit sekaligus.
- Pengiriman ulang setelah diterima tidak menimpa artikel, termasuk suntingan admin atau status arsip.
- Kuota harian/mingguan, OFF, mode review, dan admin tidak aktif menghentikan penerimaan otomatis.
- Jika artikel disunting sebelum publikasi, pemeriksaan versi meminta review seperti sebelumnya. Jadwal tidak mengabaikan perubahan admin.
- API write publik tidak dibuat. Hak menulis repo tetap melalui koneksi GitHub yang sudah berwenang. Brief publik hanya mengungkap konfigurasi publikasi dan metadata artikel yang sudah publik.
- Tugas dot hanya boleh menambah file tanggal hari ini; tidak mengubah source, workflow, secrets, kontrol keamanan, atau file artikel lama. Saat ada file tanggal hari ini, periksa hasil deployment/publikasi dan jangan membuat edisi kedua.
- Gunakan expected branch SHA saat memperbarui ref; jika branch berubah, baca head baru dan bangun tree di atasnya. Jangan force-push.
- Matikan Otomatisasi di SEO Studio untuk menjeda penerimaan/publikasi. Jeda juga tugas ChatGPT untuk menghentikan penulisan. Frekuensi dashboard membatasi kuota; perubahan waktu tugas dilakukan di ChatGPT.
- Publikasi otomatis menghapus noindex hanya pada artikel edukasi yang memenuhi pemeriksaan. Sitemap berita mengikuti konten terbit; Google tetap menentukan kapan mengindeksnya.

Pengujian meliputi semua 45 migrasi, penerimaan dan publikasi tanpa provider AI, pengiriman berulang/concurrent, preservasi suntingan admin, antrean lama, batas harian, mode pause/API, pencabutan admin, duplikasi isi, dan keluaran di luar cakupan.
