# Artikel umum otomatis — 18 Desember 2026

Pembaruan keputusan pemilik: sumber artikel aktif kini **dot melalui MCP**, tanpa API key AI. Lihat [DOT_ARTICLE_DELIVERY.md](DOT_ARTICLE_DELIVERY.md). Petunjuk API key di bawah hanya berlaku jika admin memilih kembali sumber Provider API.

SEO Studio kini mendukung mode **Terbit otomatis — artikel umum**. Admin mengaktifkan mode sekali; artikel berikutnya yang memenuhi pemeriksaan editorial diterbitkan tanpa approval per artikel.

## Operasional

- Pengaturan: `/admin/articles/seo-studio` → Otomatisasi ON → Mode publikasi Terbit otomatis → Simpan konfigurasi.
- Frekuensi tersedia 1, 3, 5, atau 7 artikel per minggu. Slot rutin pukul 09.00 WIB; frekuensi 7 berarti harian. Aktivasi pertama boleh memproses satu artikel segera setelah provider siap.
- Maksimal satu percobaan generasi otomatis dan satu publikasi otomatis per hari, dengan batas mingguan. Jadwal lama tidak diterbitkan sekaligus ketika worker pulih.
- Topik terjadwal diselesaikan lebih dahulu. Setelah antrean kosong, worker mengisi satu topik edukasi digital baru dengan sudut pembahasan berbeda. Judul sebelumnya disertakan untuk mengurangi pengulangan; judul dan isi duplikat ditolak.
- Target kata, jumlah bacaan terkait, dan pilihan cover mengikuti konfigurasi. Cover AI dapat tetap OFF dan tidak menghambat artikel teks.
- API key teks harus tersimpan terenkripsi dan lulus Uji koneksi. Tanpa provider terverifikasi, worker menunggu dan tidak mengirim permintaan berbayar.
- Pilihan OFF menghentikan worker publikasi/generasi. Mengubah mode ke review mengembalikan publikasi otomatis yang masih menunggu ke review. Perubahan artikel setelah generasi memerlukan review; worker tidak mengabaikan revisi admin.
- Status gagal tetap terlihat beserta kode masalah. Kegagalan tidak diulang tanpa batas; kuota mencakup percobaan, termasuk yang gagal.

## Indexing

Artikel otomatis yang berhasil terbit memiliki `editorial_education=true` dan `seo_noindex=false`, sehingga memenuhi filter sitemap berita yang sudah ada. Sitemap menjadi jalur penemuan Google; ini tidak menjamin waktu maupun keputusan indexing. Pengaturan produk dan katalog tidak berubah.

## Implementasi dan pemeriksaan

Migrasi 044 menambah mode, actor pengaktif, slot berikutnya, tanda job otomatis/berulang, dan audit konfigurasi. Mode default OFF. Model yang menyerupai kredensial dibersihkan; input kredensial pada kolom Model AI ditolak. API key harus diisi pada kolom khusus API key.

Pengujian memakai PostgreSQL PGlite dengan semua migrasi dan provider fixture, tanpa biaya API: provider belum siap, generasi/publikasi otomatis, replenishment antrean, batas harian/mingguan, antrean lama, revisi artikel, jeda saat generasi, pencabutan admin, output di luar cakupan, duplikasi, konflik versi, dan audit. Pemeriksaan SEO web memverifikasi filter sitemap serta metadata halaman.
