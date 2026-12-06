<p align="center">
  <img src="public/prism_expand.svg" alt="PRISM" width="300" />
  <img src="public/pertamina.svg" alt="Pertamina Patra Niaga" width="210" />
</p>

# PRISM frontend

Aplikasi desktop untuk pengadaan/vendor, review dan konfirmasi dokumen, HEA,
Harga Timpang, Bank Data OE, riwayat, serta ekspor hasil yang dapat ditelusuri.
Menggunakan React 19, TypeScript, Vite, React Router, Radix, ExcelJS, docx, dan JSZip.

## Struktur dan dependensi

```text
src/
  app/                    bootstrap, provider, router, layout
  modules/                procurement, documents, hea, price-deviation,
                          historical-prices, evaluations
  pages/                  dashboard, history, komposisi pengadaan
  infrastructure/         adapter local dan browser
  shared/                 kernel, UI, formatting, styles
```

Alur **halaman → hook → use case/port → state sesi** memisahkan presentation dari
aturan domain dan adapter. Modul memiliki `domain`, `application`, `presentation`,
serta `infrastructure` ketika diperlukan. Satu runtime lokal menyediakan query
immutable per modul melalui `useSyncExternalStore`; tes menyuntikkan runtime
terisolasi. Shared tidak mengimpor modul bisnis. ESLint menjaga batas import dan
siklus.

## Menjalankan dan memeriksa

Gunakan Node.js 22+ dan npm 10+ dari direktori frontend:

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
```

### Tersambung ke backend

`VITE_PRISM_RUNTIME=server` saat build memilih runtime yang tersambung ke backend
PRISM; tanpa pengaturan itu PRISM memakai runtime tiruan. `npm run dev:server`
menjalankannya terhadap backend di `http://127.0.0.1:8000`. Runtime ini mulai kosong
tanpa data sintetis. Modul yang sudah tersambung dibaca dari `/api` setelah Masuk dan
setelah setiap perintah berhasil; modul lain tetap berjalan di browser tanpa tersimpan.
Semua adapter memakai satu klien HTTP (`src/infrastructure/http/client.ts`) yang
mengirim cookie sesi, membaca error `{ error: { code, message, issues } }`, meneruskan
`SESSION_EXPIRED` dan `ACCOUNT_INACTIVE` ke penanganan sesi, dan mengubah koneksi putus
menjadi `UNREACHABLE`. Jawaban 502/503/504 yang bukan jawaban PRISM (tanpa kode galat PRISM,
atau bertanda header `x-vercel-error`) juga menjadi `UNREACHABLE`, dengan pesan "Koneksi ke
server terputus. Coba lagi."; permintaan `GET` dikirim ulang sekali sebelum pesan itu muncul.

Berkas tidak pernah dikirim dalam satu permintaan besar, karena proxy `/api` Vercel bisa
memutusnya. `src/infrastructure/http/stored-files.ts` menghitung SHA-256 berkas, memulai unggahan
tersimpan (`POST /api/stored-files`), lalu mengirim potongan 256 KiB
(`PUT /api/stored-files/{id}/parts/{n}`, bita mentah; ukurannya `STORED_FILE_PART_BYTES`).
Potongan yang sudah dipegang server dilewati, dan berkas yang sudah utuh di server tidak dikirim
lagi. Satu permintaan dicoba paling banyak empat kali (jeda 1, 2, lalu 4 detik), lalu "Koneksi ke
server terputus. Coba lagi."; Coba lagi mengirim berkas yang sama dan melanjutkan dari potongan
yang belum masuk. Langkah berikutnya menyebut berkasnya (`stored_file: { id, sha256 }`): membaca
OE, Rincian Penawaran, dan OE Historis; menyimpannya (dengan `sheet_id`, tanpa isi berkas dan
tanpa tabel); unggah PDF Form A5 dan pembacaan Form A5 di area tarik-lepas (badan JSON
`{ stored_file }`); dan Selesaikan OE dari OE Workspace (tabelnya tetap dikirim). Unggahan
tersimpan yang ditolak `STORED_FILE_NOT_FOUND` (tersapu setelah 24 jam) dikirim ulang otomatis
sekali. Berkas dari Folder Pengadaan tetap disebut dengan `drive_file`, dan berkas buatan PRISM
sendiri (`ownLayout`) tetap dibaca di browser; saat disimpan, berkasnya juga dikirim per potongan
dan disebut dengan `stored_file` bersama tabelnya (`sheet`). Tidak ada permintaan runtime server
yang membawa isi berkas utuh (`content` base64 atau badan PDF mentah); backend menolaknya. Runtime
lokal dan Pertamina tidak mengirim apa pun.

Masuk, sesi saat ini, dan Keluar memakai backend
(`POST /api/sign-in`, `GET /api/session`, `POST /api/sign-out`) lewat
`src/infrastructure/http/session-port.ts`; Akun dibuat dengan perintah server (lihat README
backend). Halaman tidak pernah memegang password atau token: sesi ada di cookie yang tidak bisa
dibaca kode halaman.

Pengadaan, Vendor, dan Aktivitas tersimpan di server
(`src/infrastructure/http/procurement.ts`): membuat Pengadaan dan menambah Vendor dikirim ke
`/api/procurements`, lalu Pengadaan dan `/api/activities` dimuat ulang. OE Historis, Referensi
Historis, dan Kalkulator OE memakai `/api/bank` (`src/infrastructure/http/bank.ts`); OE
Historis (.xlsx, .xlsm, atau .xls) dikirim sebagai unggahan tersimpan dan dibaca pembaca server
(`POST /api/spreadsheet-readings`, peran `OE`) seperti OE Pengadaan, lalu disimpan dengan menyebut
unggahan itu dan `sheet_id` tabel pilihan pembaca. Draft menampilkan peringatan sheet,
alasan "Perlu dicek" per Item Pekerjaan, dan "Semua / Perlu dicek" bila ada label; berkas yang
belum bisa dibaca mendapat Coba lagi. Ambil
berkas dari folder Drive OE Historis membuka hasil baca pemeriksaan folder lewat `drive_file`
(`src/infrastructure/http/bank-drive.ts`). OE Workspace dan modul lain
(dokumen, review Form A5, preferensi, HEA, Harga Timpang) masih berjalan di browser di atas
Pengadaan dari server. Data browser itu, termasuk Vendor yang ditambahkan bersama Form A5-nya,
bertahan saat dimuat ulang dari server, tetapi hilang saat tab dimuat ulang dan tidak terlihat
oleh Akun lain.

Untuk browser: jalankan `npm run preview -- --port 5175`, lalu
`npm run test:desktop` dan `npm run test:local-regression`. Untuk komponen:
konfigurasi Storybook lokal eksternal, `npm run build-storybook`, `npm run storybook`, lalu
`npm run test:storybook:browser`. Ukuran yang diverifikasi: 1366×768 dan 1920×1080.
Petunjuk dan ukuran bundle di [pengujian](tests/README.md).
`npm run fixtures:prepare` menyiapkan paket pengujian dari bytes asli
`public/files/`.

## Masuk

Semua halaman selain Masuk (`/masuk`) hanya terbuka setelah masuk. Alamat yang dibuka sebelum masuk
dibawa di `?ke=`, dan PRISM kembali ke sana setelah masuk. Anggota masuk dengan email, Admin PRISM
dengan username; huruf besar-kecil dan spasi di tepi tidak berpengaruh. Keluar ada di bawah
sidebar.

Bila sesi habis, dialog "Sesi berakhir" meminta password lagi di atas halaman yang sedang dibuka,
sehingga isi form yang belum disimpan tetap ada. Akun yang dinonaktifkan saat bekerja dibawa ke
Masuk dengan pesan nonaktif.

Login ini memakai adapter tiruan dan tidak melindungi apa pun: Akun contoh dan password-nya
terbuka di sini. Selama login masih tiruan, PRISM versi online hanya berisi data sintetis. Tab
hanya menyimpan ID Akun di `sessionStorage`: memuat ulang tab tetap masuk, tab baru harus masuk
lagi. Tab yang meminta berkas halaman lama sesudah deploy baru dimuat ulang sekali; waktu muat
ulang itu juga dicatat di `sessionStorage` agar tidak berulang. Password tidak pernah disimpan di browser. Mode standar dan mode Pertamina memakai Akun yang
sama. Semua data tetap milik tim, jadi Akun lain melihat Pengadaan yang sama.

| Email atau username         | Password            | Yang terjadi                                           |
| --------------------------- | ------------------- | ------------------------------------------------------ |
| `dewi@contoh.test`          | `Dewi-Prism-26`     | Masuk sebagai Dewi Anggraini                           |
| `bayu@contoh.test`          | `Bayu-Prism-26`     | Masuk sebagai Bayu Pratama                             |
| `sari@contoh.test`          | `Sari-Prism-26`     | Masuk sebagai Sari Kusuma                              |
| `Admin PRISM Pertamina`     | `&53ti-prism-admin` | Masuk sebagai Admin PRISM Pertamina                    |
| `nonaktif@contoh.test`      | `Contoh-Prism-26`   | "Akun ini sudah nonaktif"; password lain dijawab salah |
| `terkunci@contoh.test`      | apa saja            | "Terlalu banyak percobaan. Coba lagi dalam 5 menit."   |
| `putus@contoh.test`         | apa saja            | "PRISM tidak bisa dihubungi" (meniru jaringan putus)   |
| `lambat@contoh.test`        | `Contoh-Prism-26`   | Masuk setelah jawaban yang lambat (sekitar 6 detik)    |
| `sesi-singkat@contoh.test`  | `Contoh-Prism-26`   | Setelah 1 menit, dialog Sesi berakhir meminta password |
| `dinonaktifkan@contoh.test` | `Contoh-Prism-26`   | Setelah 1 menit, Akun nonaktif dan kembali ke Masuk    |

Alamat atau password lain dijawab "Email atau password salah." Adapter menjawab setelah sekitar
600 ms, seperti backend. `dinonaktifkan@` bisa masuk lagi setelah tab dimuat ulang.

## Pengadaan Pertamina lokal

`npm run dev` otomatis memakai paket Pertamina jika register sumber lokal tersedia.
Tanpa berkas lokal, perintah ini menjalankan runtime sintetis.
`npm run dev:standard` selalu memilih runtime sintetis.

`npm run demo:pertamina` juga memverifikasi empat sumber terdaftar dan referensi lokal,
menyiapkan katalog privat di `../data-pertamina/demo/pertamina-v1/`, kemudian
menjalankan aplikasi di `http://127.0.0.1:5173`. Sumber asli dibaca tanpa diubah.
Python hanya diperlukan saat menyiapkan paket; runtime browser tidak memanggil
backend, provider AI, atau layanan Python. `PRISM_PYTHON` dapat memilih executable
Python dan `PRISM_DEMO_PORT` mengganti port lokal; jika port terpakai, Vite memilih port berikutnya.
Anda juga dapat menggunakan `npm run dev -- --port 5180`.

Tiga pengadaan memakai kode PGD-001 (unggah dari awal), PGD-002 (A5/OE tersedia),
dan PGD-003 (sumber dan hasil lengkap). Form A5 dikenali berdasarkan SHA-256,
bukan nama berkas. Simpan langsung mengonfirmasi nilai. HEA dihitung ulang dari
A5 dan preferensi tersimpan menggunakan konteks decimal.js 50 digit. Hasil lama
tetap immutable; penyimpanan identik tidak membuat hasil duplikat. Harga Timpang
memakai hasil referensi yang disiapkan; koreksi tabel OE/penawaran tidak mengubah
evaluasi. Data sesi hilang setelah reload.

Bila `../data-pertamina/verification/komponen-biaya/komponen-biaya.json` tersedia,
katalog memuat tabel Komponen Biaya setiap Form A5 yang hash sumbernya cocok.
Review Form A5 menampilkan tabel itu di samping PDF. Evaluator mengoreksi Biaya
Dalam Negeri dan Biaya Luar Negeri; Biaya Total, sub jumlah, HPB, HPJ, jumlah
barang dan jasa, serta Jumlah Nilai Penawaran dihitung dari angka baris dan KNB.
HPB dan HPJ hasil hitung itulah yang dipakai HEA, sedangkan angka tercetak tetap
tersimpan di tabel. Total tercetak yang berbeda lebih dari Rp5 dari hasil hitung
menjadi peringatan Form A5 yang diakui seperti peringatan lain; selisih sampai Rp5
tidak diperingatkan. Catatan selisih subtotal dari bukti katalog hanya dipakai
untuk Form A5 tanpa tabel. Tabel ikut tersimpan pada Form A5 terkonfirmasi serta
Hasil Evaluasi. Form A5 tanpa tabel tetap memakai lima angka yang diketik. Pada data
sintetis, satu Form A5 tidak memuat tabel.

Harga Timpang meminta pilihan vendor terlebih dahulu dan menyimpannya pada URL
`vendor`. Seluruh vendor tersedia pada pilihan; grafik dan ekspor hanya muncul
untuk hasil aktif milik vendor tersebut dengan OE/penawaran yang sudah tersimpan.
Vendor tanpa penawaran mendapat tautan ke dokumennya. Hasil Pertamina yang
disiapkan tetap hanya untuk pemilik penawaran terdaftar; tidak dibagikan ke
vendor lain. Penggantian penawaran menonaktifkan hasil vendor terkait, sementara
penggantian OE bersama menonaktifkan seluruh hasil terkait. Snapshot lama utuh.

Katalog, PDF/XLSX asli dan hasil internal tetap berada di luar Git. Server lokal
hanya menyajikan aset pada allowlist. Build tanpa konfigurasi paket memakai
runtime sintetis dan tidak menyertakan data Pertamina.
Perhitungan lokal bukan implementasi wire contract backend atau persistensi.

## Deployment Vercel dengan data terpisah dari GitHub

Kode repository ini dapat diimpor sebagai proyek Vite di Vercel. Gunakan root
repository frontend, Build Command `npm run build`, dan Output Directory `dist`.
Konfigurasi SPA mendukung URL pengadaan langsung dan refresh halaman.

Setelah menjalankan aplikasi lokal untuk menyiapkan katalog, buat paket:

```sh
npm run package:pertamina
```

Paket JSON ditulis ke `../data-pertamina/demo/pertamina-deployment.json`, di luar
repository. Unggah paket tersebut ke penyimpanan HTTPS pilihan Anda. URL unduhan
harus mengembalikan bytes berkas langsung, bukan halaman preview. URL bertanda
tangan boleh digunakan jika masa berlakunya mencakup waktu build berikutnya.
Jangan unggah paket ke GitHub.

Pada pengaturan Environment Variables Vercel, isi untuk Preview/Production:

- `PRISM_PERTAMINA_PACKAGE_URL`: URL HTTPS unduhan paket.
- `PRISM_PERTAMINA_PACKAGE_SHA256`: hash yang dicetak oleh perintah pembuatan paket.

Lakukan redeploy setelah mengubah konfigurasi. Build mengambil dan memverifikasi
paket serta hash keempat sumber, kemudian menyertakan aset dalam hasil deployment.
Python dan akses workspace lokal tidak diperlukan di Vercel. URL penyimpanan
hanya digunakan saat build dan tidak disertakan dalam JavaScript browser.
Jika unduhan/hash gagal, build gagal agar data yang salah tidak ditampilkan.
Tanpa variabel paket, deployment memakai data sintetis.

Data dan berkas sumber dalam deployment dapat diakses pengunjung situs. Menjaga
paket di luar GitHub tidak membatasi akses ke data yang ditampilkan Vercel.
Jika diperlukan, aktifkan pembatasan akses deployment sesuai konfigurasi akun.
Penyimpanan aplikasi tetap in-memory; refresh mengembalikan tiga skenario awal.
Kode ini tidak otomatis melakukan push atau deployment.
Lihat [panduan Vite di Vercel](https://vercel.com/docs/frameworks/frontend/vite).

## Estimasi Bank Data OE

Bank Data langsung menampilkan kebutuhan estimasi tanpa tab dokumen, pencarian,
atau statistik harga. Seluruh referensi dengan Satuan Standar yang sama digunakan
otomatis: `m2`, `M2`, dan `m²` dianggap satu satuan, sedangkan satuan yang
tersimpan tetap seperti ditulis. Setiap kata yang dicari harus ada di uraian;
angka di dalamnya harus cocok utuh, sehingga "4" tidak menemukan "14" atau "4,5".
Harga satuan estimasi adalah median semua harga tersebut; untuk jumlah genap,
median adalah rata-rata dua nilai tengah. Total adalah median dikalikan kuantitas.
Hasil Kalkulator OE menyebut jumlah acuan dan rentang harga satuan totalnya
(Material + Jasa); tabel Acuan harga menampilkan volume dengan satuan asli acuan
dan Kelompok induk langsungnya, yang tidak ikut dicocokkan.
Bila kata menemukan kurang dari 3 acuan, Kalkulator OE juga menampilkan Acuan Mirip
yang ditemukan server menurut makna (Satuan Standar dan angka ukuran sama, dari yang
paling mirip sampai total 3 acuan). Harga baru memakainya setelah "Pakai acuan mirip",
dan acuan itu berlabel "mirip" di hasil yang tersimpan. Di OE Workspace, Acuan Mirip
tampil di rincian Item; "Pakai acuan mirip" disimpan bersama Draft (`similar_accepted`
per Item di server) dan batal bila uraian atau Satuan Standar Item berubah. Harga
ketikan tetap didahulukan. Mode tiruan hanya punya Acuan
Mirip untuk kata contoh atas data sintetis: "katup gerbang 6 inci", "lampu tahan ledak",
"sewa kantor lapangan", dan "pipa 4 inch".
Perhitungan lokal memakai string desimal dan konteks decimal.js terisolasi.
Tidak ada referensi dengan satuan cocok akan menonaktifkan aksi estimasi.
Unggah, review metadata, konfirmasi, dan publikasi dokumen tetap tersedia.

Daftar Pengadaan menampilkan Pengadaan, Vendor, serta aksi buka. Riwayat hanya
menampilkan Aktivitas dan Statistik Aktivitas; hasil HEA/Harga Timpang dan ekspornya
tetap tersedia pada ruang kerja pengadaan. Snapshot tersimpan tidak dihapus.

## Status integrasi

State masih dalam memori dan dimulai ulang saat reload. Adapter lokal mengenali
berkas terdaftar melalui SHA-256 dan menyediakan kandidat/hasil yang disiapkan;
OE memiliki parser XLSX lokal khusus struktur detail referensi; parser dokumen
lain dan backend kalkulasi belum terhubung. Persistensi belum tersedia; login masih tiruan.
Perhitungan finansial otoritatif tetap berada di backend; model lokal belum
mengimplementasikan wire contract server.

Snapshot menyimpan input, sumber, revisi, hasil, dan pengecualian saat evaluasi;
koreksi berikutnya tidak mengubah hasil lama. Snapshot Harga Timpang baru juga
menyimpan `vendorId`/`vendorName`. Data lama hanya dapat dipakai jika pemilik
penawarannya jelas dan konsisten. Ekspor memakai snapshot tersebut tanpa formula
finansial dan memuat ExcelJS saat diperlukan. Harga Timpang memakai satu sheet
dengan identitas vendor sebelum header dan pada nama berkas; HEA/Bank tetap
menggunakan struktur laporan masing-masing.
Fixture sintetis dan artefak pengujian tidak membuktikan penerimaan pengguna atau
kesiapan produksi. Data internal dan artefak build tidak masuk repository.

## Preview dan review Owner Estimate

**Lihat** membuka spreadsheet read-only dengan No., Uraian Pekerjaan, serta
Jumlah Harga Material/Jasa. Hierarki selalu terbuka tanpa kontrol buka/tutup, dan
pencarian mempertahankan baris induk. Hanya header yang sticky di dalam area
scroll; kolom No. dan Uraian ikut bergulir horizontal. Di bawah 900px, lebar
minimum tabel 672px mempertahankan Arial 14px dan memakai horizontal scrolling;
desktop menggunakan lebar minimum 900px.

Ikon pensil memasuki Mode Edit dengan pemilihan sel, double-click/Enter/ketik
untuk mengedit, Tab/Shift+Tab antar-sel, Enter/Shift+Enter antar-baris, dan Escape
untuk membatalkan sel aktif. **Simpan Perubahan** memvalidasi seluruh draft,
menyimpan dan mengonfirmasi dalam satu operasi, lalu kembali ke Mode Lihat.
Draft mempertahankan revisi saat edit dimulai. Keluar dengan perubahan memakai
dialog Simpan/Buang/Lanjut Mengedit; refresh/tutup tab memakai peringatan native.
Subtotal/total berasal dari dokumen dan tidak dihitung ulang. Harga satuan serta
snapshot evaluasi lama tidak berubah oleh edit Jumlah Harga.

Unggah/Ganti OE membaca bytes XLSX nyata, mendeteksi header detail tanpa
bergantung pada nama sheet, dan meminta pilihan bila ada beberapa tabel.
Kosong, nol, cache rumus kosong dan cache tidak tersedia dibedakan. Rumus serta
tautan eksternal tidak dijalankan. Nilai tak tersedia wajib diisi atau ditandai
kosong oleh evaluator sebelum konfirmasi; peringatan sumber diperiksa inline.
Batas teknis: berkas 10 MiB, 2.000 bagian ZIP, total XML yang dibaca 50 MiB,
10.000 baris unik dan 200.000 sel per worksheet. Struktur yang berbeda atau
berkas rusak ditolak tanpa penggantian dengan data sintetis. Sumber asli dan kandidat dipertahankan;
dokumen yang dihapus/diganti menjadi arsip read-only dalam sesi.

`npm run test:oe` memeriksa browser desktop/ponsel. Verifikasi referensi lokal
opsional (tanpa menyalin isinya ke Git):

```sh
PRISM_OE_REFERENCE=/absolute/path/OE.xlsx npm test -- src/infrastructure/owner-estimate/parser.test.ts
```

### Membaca OE dan Rincian Penawaran di server

Di runtime server, kartu unggah tidak memegang pembacaannya. `SpreadsheetReadingsProvider`
(documents, dipasang sekali di atas rute halaman yang memerlukan login) memiliki satu pembacaan
per OE Pengadaan atau Rincian Penawaran Vendor. `prepare` menerima `watch` opsional (kabar
langkah dan `AbortSignal`); adapter HTTP lalu memakai aliran kabar `/spreadsheet-readings/stream`
dan mengirim ulang sekali bila aliran putus; pembacaan tanpa aliran juga dikirim ulang sekali
bila sambungan putus. Kartu OE dan slot Rincian Penawaran membaca store itu:
nama berkas, empat langkah (Berkas diterima, Membaca isi sheet, Mengenali susunan tabel,
Memeriksa hitungan) yang mengikuti kabar server, perkiraan waktu dari server, dan Batal. Selesai
dibaca, kartu menampilkan "Siap direview" dengan Lihat dan toast "<berkas> siap direview." muncul
di halaman mana pun. Lihat di kartu mengunggah tabelnya (atau membuka "Pilih tabel rincian" bila
ada beberapa) lalu membuka review; Lihat di toast lebih dulu membuka halaman tempat berkas dipilih,
sehingga halaman dengan perubahan belum disimpan tetap bertanya. Pembacaan berakhir saat tabelnya
diunggah, dibatalkan, atau saat provider dilepas (keluar); bacaan yang siap tetapi belum dipakai
dilepas lewat `release`. Tidak ada yang disimpan saat tab dimuat ulang. Alamat lama
`/pengadaan/:id/membaca/:readingId` diarahkan ke Pengadaannya. Runtime lokal dan Pertamina tetap
membaca di kartu tanpa langkah.
Selama ada pembacaan yang berjalan atau siap tetapi belum diunggah, menutup atau memuat ulang tab
memunculkan peringatan bawaan browser, dan dialog Keluar menyebut berkasnya. Pembacaan yang selesai
atau gagal digabung dalam satu toast sampai toast itu dipakai atau ditutup.
Berkas dikirim per potongan sebagai unggahan tersimpan sebelum dibaca; selama itu kartu tetap di
langkah Berkas diterima. Adapter HTTP menandai kegagalan pengiriman dan pembacaan (koneksi, sesi
berakhir, 5xx, pembaca nonaktif) sebagai `SPREADSHEET_NOT_READ`, sehingga kartu menawarkan Coba
lagi, yang melanjutkan dari potongan yang belum masuk; penolakan berkas itu sendiri tidak. Unggah tabel yang gagal menawarkan Coba lagi dan Batalkan di kartu.

## Impor vendor melalui Form A5

Panel Identitas & vendor menerima beberapa PDF melalui drag-and-drop atau
**Unggah Form A5**. Review batch memiliki satu tab per PDF, viewer native browser,
koreksi identitas/nilai, pilihan konflik, dan konfirmasi per dokumen. Selama PDF dibaca, panel
kanan menampilkan kartu langkah seperti pembacaan spreadsheet ("Berkas diterima", "Membaca isi
PDF" atau "Menunggu giliran", "Mengenali vendor & nilai") tanpa tombol Lewati. **Selesai** atau
kembali dengan Form A5 yang belum dikonfirmasi membuka dialog seperti review Drive: **Buang
semua**, **Simpan sebagai draf**, atau **Simpan semua**, yang mengonfirmasi Form A5 tanpa
peringatan, konflik, atau angka kosong dan menyisakan sisanya ("N Form A5 perlu diperiksa
sendiri."). Vendor baru hanya muncul setelah konfirmasi. Batas awal: 10 PDF per batch, 10 MiB per PDF,
dan dua request ekstraksi bersamaan. Seluruh data impor bersifat sementara;
reload penuh menghapusnya. Tombol utama **Tambah vendor** membuka popup unggah
beberapa PDF yang mendukung drag-and-drop. Pengisian manual tetap tersedia
melalui opsi sekunder di popup tersebut.

Di runtime tiruan, frontend mengirim bytes PDF ke `POST {baseUrl}/form-a5/extractions` dengan
header `Content-Type: application/pdf` dan `X-Document-Filename` yang di-encode; backend saat ini
tidak lagi menerima badan PDF mentah (perlu sesi dan unggahan tersimpan), jadi jalur ini hanya
untuk layanan lain yang masih menerimanya. Runtime server mengirim PDF per potongan dan
menyebutnya dengan `{ stored_file }`.
`VITE_DOCUMENT_API_URL` mengatur alamat layanan publik, default `/api`.
Vite development meneruskan `/api` ke `http://127.0.0.1:8000` dengan prefix `/api`
tetap utuh; deployment/preview memerlukan reverse proxy atau alamat layanan yang
mendukung origin frontend. Jangan memasukkan API key ke variabel frontend.

Respons harus memuat `sha256`, `candidate`, dan `warnings`. Kandidat menyediakan
`vendor_name`, `vendor_quote`, serta `hpb`, `hpj`, `knb`, `tkdn_barang`, `tkdn_jasa`;
setiap field numerik memuat decimal string/null `value`, string/null `quote`,
dan nomor halaman/null `page`. TKDN berupa rasio 0–1. Frontend memvalidasi respons
serta hash sumber dan tidak mengganti kegagalan backend dengan hasil palsu.
Kredensial/model/provider dikonfigurasi di backend pada tahap integrasi berikutnya.

Kandidat boleh memuat `komponen_biaya`; bila tidak ada atau `null`, review memakai
lima angka. `goods` dan `services` berisi baris `name` (teks tercetak, maksimal 200
karakter) dengan `domestic`, `foreign`, dan `total`. `printed` memuat `goods`,
`services`, dan `combined` (masing-masing `domestic`, `foreign`, `total`) serta
`offer_total`. Setiap angka tabel berbentuk sama dengan field numerik di atas.
Tabel tanpa baris, tabel yang salah satu angkanya `null`, atau tabel yang tidak
sesuai bentuk itu dibuang dengan peringatan; lima angka tetap dibaca.

Ekstraksi dipisahkan dari publikasi vendor melalui port application. Sumber asli,
kandidat, koreksi dan bukti sumber dipertahankan dalam sesi. Nilai impor tidak
memakai hasil kalkulasi fixture; evaluasinya belum tersedia sampai backend
kalkulasi diintegrasikan. `npm run test:intake` menguji alur dengan transport HTTP
uji eksplisit, bukan panggilan LLM nyata.

## Input dari link Google Drive

Detail Pengadaan memuat kartu "Link Google Drive" di atas OE dan Identitas & vendor.
Evaluator menempel link Folder Pengadaan lalu menekan **Periksa folder**. Frontend hanya
mengenal kontrak PRISM untuk pemeriksaan folder; jawaban Google Drive diterjemahkan backend.
Bila folder terbaca, popup menampilkan isinya per OE dan Vendor. Menutup popup membuang hasil
pemeriksaan. **Ambil N berkas** menyimpan semua berkas yang diambil atau tidak sama sekali; bila
gagal, Pengadaan tidak berubah dan popup menawarkan **Coba lagi**.

Setelah berkas diambil, Pengadaan terhubung dengan folder itu selama sesi. Kartu menampilkan nama
folder, waktu pengambilan terakhir, dan jumlah berkas yang diambil. **Periksa lagi** memeriksa
folder yang sama dan popup hanya menampilkan berkas yang baru atau berubah sejak pengambilan
terakhir; dokumen yang sudah ada di Pengadaan dihitung ada saat menghitung dokumen yang kurang.
Tidak ada sinkron otomatis. Satu Pengadaan hanya punya satu batch review aktif: selama batch itu
belum selesai, kartu menampilkan **Lanjutkan review** sebagai pengganti **Periksa lagi**, **Ganti
link** tidak aktif, dan tidak ada folder yang diperiksa. **Ganti link** melepas folder itu tanpa
menghapus dokumen yang sudah diambil. Batch Form A5 dari unggahan manual tidak termasuk aturan ini.

Berkas yang diambil terbuka di halaman review `/pengadaan/:id/impor-drive/:batchId` dengan satu tab
untuk OE dan satu tab per Vendor. Form A5 memakai angka hasil pemeriksaan sebagai kandidat, lalu
**Simpan** memakai publikasi Form A5 yang sama dengan unggahan Form A5, termasuk pilihan bila
Vendor sudah ada. Form A5 yang belum terbaca diisi dari PDF; **Coba lagi** memintanya ke layanan
ekstraksi Form A5. Batch bertahan selama sesi; Detail Pengadaan menampilkan **Lanjutkan review**
dan dokumen yang belum selesai muncul di "Perlu tindakan" Dashboard. OE dan Rincian Penawaran
tampil sebagai pohon uraian pekerjaan dengan pilihan sheet, lalu terkonfirmasi setelah dibuka dan
ditinggalkan. Rincian Penawaran menunggu Form A5 Vendor-nya dan ikut dilewati bila Form A5 itu
dilewati. `npm run test:drive` menguji alur ini di browser.

Pemeriksaan folder mula-mula hanya membaca daftar isi folder. Pop-up "Pilih berkas yang dibaca"
menampilkan daftar itu; spreadsheet dan PDF tercentang, subfolder dan jenis berkas lain tampil
abu-abu. Pada **Periksa lagi**, hanya berkas baru, berubah, atau yang dulu belum terbaca yang
tercentang. Setelah **Baca N berkas**, pop-up yang sama menampilkan langkah setiap berkas, lalu
ringkasan dengan **Coba lagi** untuk berkas yang gagal dan **Lihat hasil** ke pratinjau.

Di runtime server (`VITE_PRISM_RUNTIME=server`) backend membaca Drive dengan service account:
pemeriksaan berjalan di server, kemajuannya dibaca berkala, **Batal** menghentikannya di server,
berkas dibaca dari alamat PRISM (`source_url`), dan link folder serta batch review disimpan di
server sehingga bertahan saat tab dimuat ulang dan terlihat oleh Akun lain. OE dan Rincian
Penawaran dari folder disimpan dengan menyebut berkas yang sudah disimpan server (`drive_file`),
tanpa mengirim ulang isinya. Pemeriksaan server juga membaca setiap workbook dengan pembaca
spreadsheet; jenis OE atau Rincian Penawaran berasal dari pembacaan itu, bukan dari nama berkas.
Panel sheet review memanggil `POST /api/spreadsheet-readings` dengan `drive_file`, sehingga hasil
pemeriksaan dipakai lagi tanpa membaca ulang. Workbook yang gagal dibaca saat pemeriksaan
(`not_read`) terbuka dengan "Berkas belum bisa dibaca." dan **Coba lagi**; bila namanya tidak
menunjukkan jenisnya, berkas itu tidak dipakai ("Berkas belum bisa dibaca") dan dibaca lagi pada
Periksa lagi berikutnya. Adapter tiruan dan link contoh tidak aktif di runtime server.

Runtime lokal memakai adapter tiruan yang menjawab link contoh di bawah. Adapter menunggu
sebelum menjawab, membaca berkas terpilih satu per satu dengan langkahnya agar kemajuan terlihat, dan berhenti saat
**Batal** ditekan. Link folder lain dijawab "Folder tidak bisa dibuka". Folder contoh memakai
berkas sintetis di `public/files/`; berkas yang bukan input (foto, notulen, subfolder) dikarang.

| Link contoh                                                       | Jawaban                                                                                                                      |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `https://drive.google.com/drive/folders/contoh-campuran`          | OE, Vendor lengkap dan belum lengkap, Google Sheets, Vendor belum diketahui, Form A5 gagal dibaca, berkas yang tidak dipakai |
| `https://drive.google.com/drive/folders/contoh-lengkap`           | OE dan empat Vendor lengkap                                                                                                  |
| `https://drive.google.com/drive/folders/contoh-dua-oe`            | Dua OE                                                                                                                       |
| `https://drive.google.com/drive/folders/contoh-sudah-ada`         | OE dan satu Form A5 sudah ada di Pengadaan                                                                                   |
| `https://drive.google.com/drive/folders/contoh-berkas-bermasalah` | Berkas rusak, tidak bisa diunduh, berubah, shortcut rusak, belum bisa dibaca                                                 |
| `https://drive.google.com/drive/folders/contoh-tanpa-berkas`      | Tidak ada OE, Form A5, atau Rincian Penawaran                                                                                |
| `https://drive.google.com/drive/folders/contoh-dipakai`           | Folder sudah dipakai Pengadaan lain                                                                                          |
| `https://drive.google.com/drive/folders/contoh-gagal-simpan`      | Ambil gagal sekali, lalu berhasil dengan Coba lagi                                                                           |
| `https://drive.google.com/drive/folders/contoh-periksa-lagi`      | Ambil dulu, lalu Periksa lagi: satu Vendor baru dan satu Rincian Penawaran berubah                                           |
| `https://bit.ly/folder-pengadaan`                                 | Bukan link Drive                                                                                                             |
| `https://drive.google.com/file/d/contoh-berkas/view`              | Link berkas, bukan folder                                                                                                    |
| `https://drive.google.com/drive/my-drive`                         | Link tanpa folder                                                                                                            |
| `https://drive.google.com/drive/folders/contoh-tidak-bisa-dibuka` | Folder tidak bisa dibuka                                                                                                     |
| `https://drive.google.com/drive/folders/contoh-sampah`            | Folder di sampah                                                                                                             |
| `https://drive.google.com/drive/folders/contoh-isi-tak-terbaca`   | Isi folder tidak bisa dibaca                                                                                                 |
| `https://drive.google.com/drive/folders/contoh-dibatasi-admin`    | Dibatasi pengaturan Google Workspace                                                                                         |
| `https://drive.google.com/drive/folders/contoh-kosong`            | Folder kosong                                                                                                                |
| `https://drive.google.com/drive/folders/contoh-sibuk`             | Google Drive sibuk                                                                                                           |
| `https://drive.google.com/drive/folders/contoh-terhenti`          | Pemeriksaan terhenti                                                                                                         |

"Tambah OE Historis" di Bank Data OE juga menerima link folder, hanya di runtime lokal. Link
contohnya di bawah; link yang salah dan folder error di atas berlaku juga. OE yang isinya sudah ada
di Bank Data OE ditandai "Sudah ada"; di runtime contoh, OE-Historis 2024–2026 dan delapan OE
Historis lain sudah dipublikasikan, sedangkan OE-Historis 2023 hanya ada di folder contoh.

| Link contoh                                                 | Jawaban                                                                            |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `https://drive.google.com/drive/folders/contoh-oe-historis` | OE Historis 2023 (Google Sheets), OE-Historis 2024–2026, satu berkas tidak dipakai |
| `https://drive.google.com/drive/folders/contoh-oe-tanpa-oe` | Tidak ada OE                                                                       |
