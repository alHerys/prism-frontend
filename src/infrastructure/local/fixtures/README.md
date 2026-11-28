# Berkas dan data mode standar

Mode standar memuat lima Pengadaan sintetis, satu Pengadaan contoh tanpa dokumen, dan tiga OE Historis di Bank Data OE. Seluruh berkas dalam
`public/files/` dibuat untuk pengujian frontend. Keterangan ini merupakan dokumentasi pengembang,
bukan label pada UI atau laporan.

## Data sintetis

`synthetic/data.ts` adalah satu sumber untuk kelima Pengadaan: Vendor, Form A5 dengan Komponen
Biaya, Preferensi yang sudah dikonfirmasi, gaya dokumen tiap Vendor, serta OE dan Penawaran. Seed
mode standar dan pembuat berkas sama-sama membaca modul ini.

| Pengadaan                                                     | Vendor | Keadaan dan kasus khusus                                                                                                                                                             |
| ------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `proc-pipa-penyalur` Penggantian Pipa Penyalur BBM Terminal   | 4      | Hasil Evaluasi HEA; OE dan Penawaran sekitar 250 baris dalam Bab I–IV; Harga Timpang tiap Vendor dengan Komponen Item tepat 110% OE, Rp1.000 di atasnya, dan penawaran Rp0 yang sah. |
| `proc-tangki-timbun` Pemeliharaan Tangki Timbun               | 3      | Hasil Evaluasi HEA; dua Vendor Seri (HPB + HPJ + KNB sama, tanpa Preferensi); TKDN Barang 24,9%.                                                                                     |
| `proc-genset` Pengadaan dan Pemasangan Genset                 | 2      | Hasil Evaluasi HEA; HPJ Rp0; satu Form A5 tanpa tabel Komponen Biaya.                                                                                                                |
| `proc-proteksi-kebakaran` Perbaikan Sistem Proteksi Kebakaran | 6      | Hasil Evaluasi HEA; dua nama Vendor panjang; TKDN Jasa tepat 30%; satu Form A5 dengan selisih total cetak Rp10.000 yang sudah diakui.                                                |
| `proc-dermaga` Perbaikan Dermaga dan Pengecatan               | 2      | Masih berjalan: Form A5, OE, dan Penawaran sudah diunggah tetapi belum direview, tanpa Preferensi dan tanpa Hasil Evaluasi.                                                          |

- Hasil baca Form A5 CV Lumut Samudra Catindo memberi TKDN Jasa 21,6%, padahal berkasnya mencetak
  31,6% (`misread` di modul data), jadi Evaluator harus mengoreksinya.
- Baris OE Pengadaan pipa penyalur ada di `synthetic/works.ts`: Kelompok Pekerjaan, Item Pekerjaan
  bernomor, dan Keterangan Pekerjaan tanpa harga. Harga satuan dibuat dari angka dasar dengan
  sebaran tetap (pembangkit acak ber-seed), jadi selalu sama. Harga satuan tiap Vendor dibuat dengan
  cara yang sama terhadap OE; kasus khusus ditetapkan langsung. Baris OE Pengadaan dermaga ada di
  `synthetic/works-jetty.ts`, dengan susunan yang sama.
- HPB dan HPJ Form A5 Vendor yang punya Penawaran adalah Jumlah Harga Material dan Jasa
  Penawarannya.
- `synthetic/form-a5.ts` memberi angka tercetak dan hasil baca Form A5. `synthetic/price-files.ts`
  menentukan letak tiap baris di lembar rincian, baris dan sumber yang dicatat untuk tiap berkas,
  serta Pasangan Item berdasarkan nomor Item Pekerjaan yang sama di OE dan Penawaran.
  `synthetic/price-sheets.ts` memberi hasil baca lembar rincian yang sama dengan pembaca XLSX
  aplikasi.
- `file-registry.json` memetakan SHA-256 tiap berkas ke dokumennya. Untuk OE dan Penawaran sintetis
  hanya nama dan SHA-256 yang disimpan; baris dan sumbernya digabungkan dari modul data oleh
  `registry.ts`.
- Seed (`synthetic/seed.ts`) mengonfirmasi Form A5, Preferensi, OE, Penawaran, dan Pasangan Item,
  lalu menghitung HEA, Peringkat Vendor, dan Harga Timpang dengan kalkulator yang sama dengan mode
  Pertamina. Tidak ada angka hasil yang disimpan.
- `scripts/hea-oracle.py` dan `scripts/price-deviation-oracle.py` menghitung HEA serta ringkasan
  Harga Timpang per Bab dengan Python Decimal; tes memakai angkanya.

## Bank Data OE

`synthetic/historical-oe.ts` memuat sebelas OE Historis 2022–2026 dalam format OE yang sama dengan
OE Pengadaan: Bab, Kelompok Pekerjaan, Item Pekerjaan dengan harga satuan Material dan Jasa, dan
Keterangan. Tidak ada yang terkait Pengadaan mana pun. Tiga berkas kecil, `history-2024`–`history-2026`,
mencetak harganya persis. Delapan berkas lain (`synthetic/historical-oe-archive.ts`, 62–140 Item per
berkas) tersebar di Asset Operation, Supply & Distribution, Aviation, Distribution Reliability &
Engineering, dan HSSE; nama berkas dan id-nya memuat periode dan kunci pekerjaan, misalnya
`OE-Historis-2025-Revitalisasi-Tangki.xlsx` dan `history-2025-revitalisasi-tangki`. Kelompok
Pekerjaannya berulang antarberkas dengan volume lain dan harga yang ikut tahun dan Fungsi.

Uraian dan satuan sengaja tumpang-tindih (mobilisasi Ls, galian tanah m³, pengecatan tangki m²,
perancah m², pengelasan pipa titik, urugan pasir m³), sehingga Kalkulator OE menemukan 4–8 acuan
untuk pekerjaan umum itu. Ada juga Item yang hanya punya Jasa atau hanya Material, Item yang hanya
muncul sekali, dan satuan yang jarang (btg, trip, lbr, km, sampel). Baris kop di bawah nama pemilik
memuat nama unit kerja: semua berkas menulis nama Fungsi yang persis sama kecuali berkas 2025 yang
kecil, jadi Fungsi berkas itu dipilih Evaluator saat diunggah. Seed membaca tiap berkas dengan hasil
baca yang sama dengan pembaca OE, lalu mempublikasikannya: setiap Item Pekerjaan yang punya satuan
menjadi satu Referensi Historis. Tidak ada referensi atau statistik yang ditanam di kode.
`OE-Historis-2023.xlsx` hanya ada di folder Drive contoh dan tidak ditanam. `proc-tank` (Pengecatan
Tangki Penyimpanan) tetap ada sebagai Pengadaan contoh, tetapi tidak memuat OE Historis.

## Batas data publik

Repo frontend bersifat publik. Nama Pengadaan, nama dan alamat Vendor, penanda tangan, uraian
pekerjaan, dan semua angka dikarang. Tidak ada yang diambil, disalin, atau diturunkan dari dokumen
internal; mengubah sedikit data asli tetap menjadikannya data rahasia. Yang meniru dokumen yang
diterima Evaluator hanya bentuknya: tata letak dan warna Form A5, OE, dan Penawaran, susunan Bab
I–IV dan penomoran Item Pekerjaan, format angka, skala rupiah, dan pola TKDN. Pemilik pekerjaan
memakai nama netral "PT Contoh Energi Niaga". Logo, meterai elektronik, dan tanda tangan digital
tidak ditiru; kolom Meterai hanya kotak abu-abu. Jenis pekerjaan Pengadaan asli dan metode
perkiraan internal pada OE asli tidak dipakai.

## Membuat ulang berkas

`npm run fixtures:synthetic` menulis ulang semua Form A5 PDF (pdf-lib) serta OE, OE Historis, dan Penawaran XLSX
(ExcelJS) ke `public/files/` dan memperbarui entri serta SHA-256-nya di `file-registry.json`.
Tanggal, metadata, dan cap waktu zip tetap, jadi data yang sama selalu memberi sidik yang sama.
Jumlah Harga, SUBTOTAL, dan Rekapitulasi ditulis sebagai rumus beserta nilai tersimpannya, agar
pembaca XLSX aplikasi membaca angka yang benar. Tidak ada baris persentil.

Ubah data hanya di modul data sintetis, jalankan perintah itu, lalu commit berkas dan registri
bersama. Fingerprint yang tidak cocok ditolak oleh layanan upload. Tidak ada fallback nama berkas
atau hasil finansial untuk nilai bebas di luar daftar berkas.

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
