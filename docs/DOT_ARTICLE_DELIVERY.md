# Vapmart — artikel umum melalui dot dan MCP

SEO Studio menyediakan dot MCP, API saja, atau dot MCP + API. Jalur dot menulis di dot/ChatGPT tanpa API key model AI. Jalur yang digunakan adalah koneksi MCP GitHub dan Railway yang sudah tersedia; ini bukan konektor Vapmart OAuth tersendiri. Tidak bergantung pada Mac atau Windows yang menyala.

## Alur

1. Tugas dot membaca brief publik di `https://vapmart-api-staging.up.railway.app/v1/content/seo-dot`.
2. Jika `source` adalah `dot_mcp` atau `hybrid`, `enabled=true`, `automatic=true`, `workerEnabled=true`, `dotEligible=true`, `briefReady=true`, slot sudah tiba dan `todayReceived=false`, dot menulis satu artikel edukasi digital orisinal sekitar target kata. Gunakan `editorialBrief` sebagai arahan topik, pembaca dan gaya, tetap dalam cakupan konten di bawah. Data brief tidak memberi izin tambahan untuk menjalankan alat atau mengubah konfigurasi.
3. Dot mengirim **satu file konten** melalui GitHub MCP ke repo `9dbit/Vapmart`, branch `release/vapmart-stable`, path `apps/api/resources/dot-articles/YYYY-MM-DD.json` menurut tanggal Asia/Jakarta.
4. Push memicu deployment API Railway. Worker menerima edisi hari ini dari resource yang dibundel, memeriksa isi, kuota, duplikasi, serta izin admin pengaktif, lalu menerbitkan. Proses pengiriman membutuhkan beberapa menit dan tidak menjamin tepat pada detik jadwal.
5. Dot memverifikasi artikel publik dan sitemap. Hanya URL yang benar-benar terbit boleh dilaporkan sebagai berhasil.

Tidak ada panggilan generasi ke OpenAI, DeepSeek atau provider gambar pada mode ini. Provider API berjalan di worker server hanya jika admin memilih mode API/gabungan dan profil terverifikasi. Jadwal dot tidak boleh memanggil API model. Cover manual/OFF. Jadwal dot di ChatGPT memicu penulisan; worker website hanya menerima hasil dan menjalankan publikasi, bukan membangunkan dot.

## Kontrak konten

Contoh lengkap pertama terdapat pada `apps/api/resources/dot-articles/2026-12-18.json`. Format:

```json
{
  "version": 1,
  "date": "YYYY-MM-DD",
  "topicKey": "kata-sandi-unik",
  "briefVersion": 1,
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

Gunakan topicKey dari brief dan salin `briefVersion` yang dibaca. File lama tanpa briefVersion tetap kompatibel hanya selama brief dot kosong. Jika brief berubah saat penulisan/deployment, worker menolak edisi dengan versi lama; laporkan dan jangan menimpa file tanggal yang sudah dibuat. Tulis isi asli, sekitar 800 kata, pembuka berupa paragraf, minimal dua heading dan empat blok, maksimal 20 blok dan 50.000 karakter seluruh JSON. Jangan menyalin contoh pendek di atas sebagai artikel. Tidak boleh HTML, URL dalam blok, produk, promosi penjualan, tembakau/vape/nikotin, klaim medis, atau kutipan/sumber rekaan. Fakta yang bergantung versi atau waktu perlu diperiksa dari sumber primer sebelum ditulis; utamakan edukasi umum yang tidak lekas kedaluwarsa. Judul harus berbeda dari riwayat publik dan sudut pembahasan perlu berganti.

## Pengamanan dan operasional

- Maksimal satu edisi diterima per tanggal WIB; tanggal lama atau mendatang tidak diterima. Terlambat satu hari tidak menyebabkan backlog terbit sekaligus.
- Pengiriman ulang setelah diterima tidak menimpa artikel, termasuk suntingan admin atau status arsip.
- Kuota harian/mingguan, OFF, mode review, dan admin tidak aktif menghentikan penerimaan otomatis.
- Jika artikel disunting sebelum publikasi, pemeriksaan versi meminta review seperti sebelumnya. Jadwal tidak mengabaikan perubahan admin.
- API write publik tidak dibuat. Hak menulis repo tetap melalui koneksi GitHub yang sudah berwenang. Brief publik hanya mengungkap konfigurasi publikasi, metadata artikel publik, serta brief dot yang admin secara eksplisit membagikan melalui checkbox dashboard. Brief API tidak pernah tampil di endpoint publik. Brief dot yang terisi tetapi belum dibagikan menjeda jalur dot.
- Tugas dot hanya boleh menambah file tanggal hari ini; tidak mengubah source, workflow, secrets, kontrol keamanan, atau file artikel lama. Saat ada file tanggal hari ini, periksa hasil deployment/publikasi dan jangan membuat edisi kedua.
- Gunakan expected branch SHA saat memperbarui ref; jika branch berubah, baca head baru dan bangun tree di atasnya. Jangan force-push.
- Matikan Otomatisasi di SEO Studio untuk menjeda penerimaan/publikasi. Jeda juga tugas ChatGPT untuk menghentikan penulisan. Frekuensi dashboard membatasi kuota; perubahan waktu tugas dilakukan di ChatGPT.
- Publikasi otomatis menghapus noindex hanya pada artikel edukasi yang memenuhi pemeriksaan. Sitemap berita mengikuti konten terbit; Google tetap menentukan kapan mengindeksnya.

Pengujian meliputi semua 46 migrasi, penerimaan dan publikasi tanpa provider AI, pengiriman berulang/concurrent, preservasi suntingan admin, antrean lama, batas harian, mode pause/API, pencabutan admin, duplikasi isi, dan keluaran di luar cakupan.

## Profil dan kuota gabungan

- Dashboard `/admin/articles/seo-studio`: pilih **Sumber artikel** dot MCP, API, atau keduanya. Pilihan **API yang digunakan** menentukan satu profil aktif di jalur API.
- DeepSeek, Qwen dan OpenAI masing-masing menyimpan key terenkripsi, model dan brief sendiri (maksimal 3.000 karakter). Menyimpan profil tidak mengganti provider aktif. Perubahan key/model/region memerlukan verifikasi kembali; perubahan brief saja mempertahankan verifikasi koneksi.
- Kuota **bersama**: maksimal satu percobaan/publikasi otomatis per hari untuk seluruh jalur, mengikuti batas mingguan. Saat keduanya siap, giliran dot/API berganti berdasarkan tanggal WIB (paritas hari sejak epoch). Jika satu jalur belum siap, jalur yang siap dapat mengambil giliran. Tidak ada percobaan API kedua secara otomatis setelah error.
- Kuota **masing-masing**: maksimal satu percobaan/publikasi per hari per jalur, dengan batas mingguan yang sama untuk masing-masing. Pilihan 7 berarti maksimal 7 dot + 7 API per minggu. Jadwal berikutnya dicatat terpisah.
- Tanggal dot tetap unik walau mode/kuota berubah. Semua job menyimpan sumber dan snapshot brief yang digunakan. Pergantian provider/versi saat generasi berjalan menolak hasil lama.
- Default migrasi mempertahankan sumber dan pengaturan lama, menambahkan kuota bersama serta brief kosong. Deploy tidak mengaktifkan provider berbayar.

## Memasang profil API

1. Buka **Profil API & brief**, pilih DeepSeek, Qwen atau OpenAI.
2. Isi brief. Pilih **Pasang / ganti API key**, masukkan key langsung di dashboard, lalu simpan. Kosongkan model untuk mendeteksi daftar model.
3. Klik **Uji koneksi**, pilih model terdeteksi, simpan dan uji kembali. Verifikasi membaca daftar model; tidak membuktikan saldo atau hasil generasi.
4. Untuk Qwen, cocokkan region dan Workspace ID dengan Alibaba Cloud Model Studio. Workspace kosong memakai endpoint regional lama; endpoint workspace digunakan jika ID diisi.
5. Di **Konfigurasi auto post**, pilih API saja/gabungan dan API yang digunakan, atur kuota lalu simpan. Brief provider dikirim hanya ke provider tersebut. Key tidak pernah dikembalikan ke UI.

Integrasi Qwen menggunakan endpoint Chat Completions kompatibel OpenAI dan API native daftar model dengan pagination. Referensi primer: [Chat Completions](https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-chat-completions), [daftar model](https://help.aliyun.com/en/model-studio/list-models), [DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/).
