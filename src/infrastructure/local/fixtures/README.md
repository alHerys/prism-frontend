# Berkas dan skenario frontend

Seluruh berkas dalam `public/files/` dibuat independen untuk pengujian frontend.
Tidak ada data Pertamina, tanda tangan asli, atau dokumen internal yang digunakan.
Nama penyedia, dokumen, serta nilai merupakan data sintetis. Hash berkas terdaftar
memilih kandidat dan hasil skenario yang telah disiapkan. HEA dan Peringkat Vendor
dihitung dari Form A5 terkonfirmasi dan Preferensi dengan kalkulator decimal.js yang
sama dengan mode Pertamina; Harga Timpang masih memakai hasil yang disiapkan. Batas
ini khusus fixture: aplikasi juga memiliki parser XLSX lokal dan ekstraksi Form A5
eksperimental melalui backend. Keterangan ini merupakan dokumentasi pengembang,
bukan label pada UI atau laporan.

## Sumber

- `a5-nusa`: HPB 1.000.000.000; HPJ 300.000.000; KNB 25.000.000; TKDN 40%/30%.
- `a5-borneo`: HPB 1.040.000.000; HPJ 320.000.000; KNB 18.000.000; TKDN 50%/35%.
- `oe-terminal`, `bid-nusa`, `bid-borneo`: pipa baja, pemasangan pipa dan katup gate;
  harga satuan serta lokasi sheet/sel dicatat dalam registri.
- Volume (`volume` pada baris OE di `file-registry.json`): `pipe` 120 m, `install` 120 m, `valve` 4 unit.
  Hanya dipakai agar ekspor Excel Harga Timpang dapat menampilkan Volume dan Jumlah Harga;
  nilainya data sintetis dan tidak dibaca dari isi berkas.
- Harga Timpang dihitung dari Pasangan Item yang dikonfirmasi, termasuk harga hasil koreksi
  Evaluator. Urutan, `number`, `level`, dan `volume` diambil dari baris OE. Baris OE dengan
  `group: true` adalah Bab (`level` 0), Kelompok Pekerjaan, atau Keterangan tanpa harga; baris itu
  muncul di hasil dan bukan harga sumber. Subtotal per Bab dikunci dengan `number` Bab.
- `history-2024`–`history-2026`: pengecatan tangki, m², harga 85.000/90.000/95.000.

Fixture peringatan Borneo meminta pemeriksaan TKDN jasa; penawaran Borneo mempunyai
dua kelompok harga untuk pengujian pemilihan eksplisit. Referensi 2024 sendiri
merupakan skenario pengamatan tunggal/data tidak memadai.

## Data sintetis

`synthetic/data.ts` adalah satu sumber untuk Pengadaan Penggantian Pipa Penyalur BBM Terminal,
Pemeliharaan Tangki Timbun, Pengadaan dan Pemasangan Genset, Perbaikan Sistem Proteksi Kebakaran,
serta Perbaikan Dermaga dan Pengecatan: Vendor, Form A5 dengan Komponen Biaya, Preferensi yang
sudah dikonfirmasi, gaya dokumen tiap Vendor, serta OE dan Penawaran. Semua nama, alamat, penanda tangan, uraian pekerjaan, dan
angka dikarang; hanya bentuk Form A5, OE, dan Penawaran yang meniru dokumen yang diterima
Evaluator. Pernyataan dan kop OE memakai pemilik pekerjaan netral "PT Contoh Energi Niaga".

- Baris OE Pengadaan pipa penyalur ada di `synthetic/works.ts`: sekitar 250 baris dalam Bab I–IV
  dengan Kelompok Pekerjaan, Item Pekerjaan bernomor, dan Keterangan Pekerjaan tanpa harga. Harga
  satuan dibuat dari angka dasar dengan sebaran tetap (pembangkit acak ber-seed), jadi selalu sama.
  Harga satuan tiap Vendor dibuat dengan cara yang sama terhadap OE; kasus khusus ditetapkan
  langsung: Komponen Item tepat 110% OE, Rp1.000 di atasnya, dan penawaran Rp0 yang sah.
- Baris OE Pengadaan dermaga ada di `synthetic/works-jetty.ts`: OE yang lebih kecil dengan susunan
  yang sama.
- HPB dan HPJ Form A5 Vendor yang punya Penawaran adalah Jumlah Harga Material dan Jasa
  Penawarannya.
- `synthetic/price-files.ts` menentukan letak tiap baris di lembar rincian, baris dan sumber yang
  dicatat untuk tiap berkas, serta Pasangan Item berdasarkan nomor Item Pekerjaan yang sama.
  `file-registry.json` hanya menyimpan nama dan SHA-256 workbook; baris dan sumbernya digabungkan
  dari modul data oleh `registry.ts`.
- Seed mengonfirmasi OE, Penawaran, dan Pasangan Item, lalu menghitung Harga Timpang tiap
  Penawaran dengan kalkulator yang sama.

- Seed (`synthetic/seed.ts`) memakai data ini untuk runtime yang disiapkan dan menghitung HEA
  dengan kalkulator; tidak ada angka hasil yang disimpan.
- Pengadaan dermaga masih berjalan: Form A5, OE, dan Penawaran sudah diunggah tetapi belum
  direview, tanpa Preferensi dan tanpa Hasil Evaluasi. Hasil baca Form A5 CV Lumut Samudra Catindo
  memberi TKDN Jasa 21,6% padahal berkasnya mencetak 31,6% (`misread` di modul data), jadi
  Evaluator harus mengoreksinya.
- Kasus khusus: Seri di Pengadaan tangki (dua Vendor tanpa Preferensi dengan HPB + HPJ + KNB
  sama), TKDN Barang 24,9%, TKDN Jasa tepat 30%, HPJ Rp0, satu Form A5 tanpa tabel Komponen
  Biaya, satu Form A5 dengan selisih total cetak Rp10.000 yang sudah diakui, dan dua nama Vendor
  panjang.
- `npm run fixtures:synthetic` menulis ulang Form A5 PDF (pdf-lib) serta OE dan Penawaran XLSX
  (ExcelJS) ke `public/files/` dan memperbarui entri serta SHA-256-nya di `file-registry.json`.
  Tanggal, metadata, dan cap waktu zip tetap, jadi data yang sama selalu memberi sidik yang sama.
  Jumlah Harga, SUBTOTAL, dan Rekapitulasi ditulis sebagai rumus beserta nilai tersimpannya. Tidak
  ada baris persentil.
- `scripts/price-deviation-oracle.py` menghitung ringkasan per Bab dan jumlah Komponen Item
  Timpang dengan Python Decimal; tes Harga Timpang memakai angkanya.

## Regenerasi

Jalankan `scripts/generate-pdf-fixtures.py` dengan Python bundled yang menyediakan
reportlab, lalu `scripts/generate-workbook-fixtures.mjs` dengan Node bundled dan
`@oai/artifact-tool`. Script kedua menulis enam workbook dan memperbarui SHA-256
seluruh delapan berkas dalam `file-registry.json`. File hasil inspeksi `.inspect.ndjson`
adalah keluaran alat dan tidak perlu disimpan dalam aset publik.

Regenerasi workbook dapat mengubah hash. Commit berkas dan registri bersama;
fingerprint yang tidak cocok ditolak oleh layanan upload. Tidak ada fallback nama
berkas atau hasil finansial untuk nilai bebas di luar skenario.

## Ekspor

`src/modules/evaluations/infrastructure/workbook.ts` memakai ExcelJS yang dimuat saat dibutuhkan. Nilai hasil
ditulis sebagai angka agar format ribuan dan persen pada lembar berlaku. Workbook
tidak memuat formula atau menjalankan evaluasi ulang. Pada hasil Harga Timpang,
Jumlah Harga adalah volume × harga satuan, subtotal per Bab dan total adalah jumlahnya
(Material dan Jasa terpisah); Keuntungan & Risiko, Pembulatan, dan Terbilang dibiarkan
kosong karena tarifnya tidak ikut tersimpan. Ekspor selalu memakai snapshot
yang dibuka, bukan kondisi draft terbaru. Unduhan dipicu lokal; tidak ada upload jaringan.

Persentase terhadap OE memakai rasio tersimpan `percentageAgainstOE` (1,25 menjadi
125%), bukan selisih relatif `deviation` (0,25). Konversi tampilan hanya menggeser
representasi desimal secara tekstual, tanpa membagi/menghitung harga atau klasifikasi.
Statistik Bank Data diekspor hanya jika sudah tersedia dalam snapshot.
