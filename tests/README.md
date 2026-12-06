# Desktop acceptance

## Verification command

Run `npm run verify` from the frontend repository for formatting, TypeScript,
architecture lint, the complete unit suite with two workers, and a production
build. Browser suites are not included in this command. Use `--update-snapshots=none` after structural
changes.

## Private Pertamina workflow

Run `PRISM_DEMO_PORT=5178 npm run demo:pertamina` (the config's default address;
`PRISM_PREVIEW_URL` overrides it), then select the private catalog explicitly:

```sh
PRISM_PERTAMINA_REFERENCE="/absolute/workspace/data-pertamina/demo/pertamina-v1/catalog.json" \
  npx playwright test --config playwright/pertamina.config.ts
```

The suite checks both desktop and phone: source uploads, single-action saving,
dynamic HEA, unchanged prepared price results, PDF/Excel and historical exports,
layout overflow and absence of backend/provider requests. Price Deviation starts
without a vendor selection; selecting the prepared offer owner shows its result,
while the other vendor has no offer. URL conflicts, Back navigation, vendor report
identity and filename are checked on both sizes. All artifacts stay in
the Git-ignored `test-results/pertamina-local/` directory. The suite skips when
no private catalog is explicitly selected; original data is never a CI fixture.

One What-if flow runs on the desktop project at 1366×768 and 1920×1080, not on
phone: a Komponen Biaya correction in the Form A5 review raises that vendor's HEA,
What-if opens from the Pengadaan page on that Hasil Evaluasi, one changed cell
reverses the Peringkat Vendor card, and the saved scenario appears as a tab and in
the grouped What-if list search. It needs the Komponen Biaya tables in the private
catalog; the checks compare values with each other and hold no Pertamina figures.

The same environment variable enables an optional local Vitest reference check.
Default unit tests use independently authored data and Python Decimal oracle
vectors. `scripts/hea-oracle.py` accepts synthetic vectors on stdin; its output
is checked against the isolated decimal.js calculator, including boundary,
zero, precision and tie cases. Default standard-runtime regressions remain intact.

## Standard synthetic acceptance

Run `npm run test:desktop`. It builds the app and serves its own preview on a port
derived from the checkout folder, so worktrees run their suites side by side;
`PRISM_PREVIEW_URL` points it at a preview that is already running instead.
`PRISM_BROWSER_PATH` overrides the local Chrome executable. This suite uses the installed `@playwright/test` runner and
Chrome, with desktop projects at 1366×768 and 1920×1080, Indonesian locale,
Jakarta timezone and reduced motion. It does not cover mobile.

The browser starts with fresh production synthetic state for each test. The
fixed Date controls screenshot timestamps while processing timers remain live.
Nonlocal requests are blocked; the full evaluation flow also asserts no outbound
HTTP requests or browser errors. Native Chrome PDF resources are allowed. File upload uses independent registered public PDF
bytes through the actual input and SHA-256 recognition path. Exported XLSX files
are opened with ExcelJS and checked for exact HEA output, percentage strings,
partial exclusions and source values. These checks verify the prepared frontend
scenario, not a backend parser, financial implementation or evaluator acceptance.

Screenshots use Playwright `expect(page).toHaveScreenshot`. Local baselines live
in `test-results/snapshots/{project}/prism-*.png`; traces, failed captures and
XLSX downloads live in `test-results/playwright/`. Those folders are
ignored by Git. Create a first local baseline with `npm run test:desktop:update`,
inspect the images, then rerun `npm run test:desktop` to verify comparison. Updating
an image is not evidence of visual acceptance; changes still require inspection.
The same Chrome/browser, fonts and platform should be used when comparing images.
The native PDF embed is masked in layout captures; upload/review tests assert
its registered source URL, PDF response and review values. Freeze baselines before refactoring and compare afterward;
do not update them to hide interface changes.

Coverage includes sidebar collapse, all main result pages, mandatory confirmation,
warning acknowledgement, explicit price groups, partial results, real upload
failure/recovery, dirty navigation save/discard, Radix keyboard focus trapping,
reduced and active motion, and real procurement search/sort/pagination.

`synthetic-flows.spec.ts` (run by `npm run test:desktop`) walks the synthetic Pengadaan:
the list search and sort, HEA with two Vendors Seri, What-if from a zero-change Titik Awal
to an unreachable Harga Target and Preferensi at the TKDN Barang threshold, and Harga
Timpang per Bab with the exact 110% and Rp0 items. Tests read document routes from the
app's links (`tests/helpers/synthetic.ts`) instead of fixed document IDs.

`berita-acara.spec.ts` (also run by `npm run test:desktop`) downloads the Berita Acara of a
synthetic Pengadaan with a complete Hasil Evaluasi HEA from the column of Tahap Kerja, opens the
Word file, and finds "Berita Acara dibuat" in Riwayat Aktivitas. Its commercial cells stay empty:
the synthetic OE and Rincian Penawaran print their recap chain only on a summary sheet, which
PRISM does not read; unit tests cover the filled cells.

`bank-data-oe.spec.ts` (also run by `npm run test:desktop`) walks Bank Data OE in the mock
runtime: an OE typed in OE Workspace for a Pengadaan without an OE, priced from Bantuan
Estimasi and one typed harga, finished into the confirmed OE Pengadaan, seen in Detail
Pengadaan and found as an acuan by the Kalkulator OE; OE Historis from an upload and from
the sample Drive folder `contoh-oe-historis`, completed and published; the Kalkulator OE with
and without acuan (Satuan Standar, "N acuan" with its range, Volume and Kelompok induk, every
column fitting without sideways scroll) and with the sample Acuan Mirip "katup gerbang 6 inci"
before and after "Pakai acuan mirip"; an OE Workspace Item that stays "Belum dihitung" until its
Acuan Mirip are used, kept with the Draft; and the OE card of Detail Pengadaan while a Draft
exists. The team's data
lives in the tab, so the suite moves between pages with links or `openInApp`, never a reload.

For final verification prefer the built Vite preview, so development hot reload
cannot reset the prepared in-memory state during a flow. After starting Storybook
at port 6006, `npm run test:storybook:browser` runs a separate smoke suite over all
ten component stories at both desktop sizes. It checks Select/Tabs, the long table
and filter, file selection, dialog keyboard focus/Escape and error retry. Override
`PRISM_STORYBOOK_URL` if needed. The first long-table baseline can be created with
`npm run test:storybook:browser -- --update-snapshots` and inspected locally.

Architecture verification uses isolated `ApplicationProviders` and module providers, navigation
remounts, preserved formatter variants, revision/confirmation checks, subscriber
isolation and immutable historical snapshots. A fixed-clock fingerprint checks all
original seeded values, IDs, event order and prepared snapshots. Browser coverage
also compares computed styles on direct routes and navigation, retains tab drafts,
and checks that ExcelJS loads when exporting. `prism/architecture` in ESLint guards
static/type imports, re-exports, literal dynamic imports, layer violations, browser globals and cycles; tests can construct isolated adapters. Node suites exercise domain/application without DOM.

Production bundle measurement (Vite, minified kB; gzip in parentheses):

| JavaScript             |           Before |            After |
| ---------------------- | ---------------: | ---------------: |
| Entry                  |  514.16 (161.73) |  502.93 (159.75) |
| ExcelJS, deferred      |  936.98 (270.74) |  936.98 (270.74) |
| All JS chunks combined | 1572.95 (473.28) | 1577.15 (476.62) |

Combined sizes include lazy chunks; they are not initial-page transfer sizes.
The emitted CSS is byte-identical to the frozen baseline. All fixture bytes and
registry fingerprints are unchanged. The entry shrank; additional lazy modules
increased the combined transfer slightly. Obsolete acceptance runners were removed.

Verified on 4 October 2026: typecheck, ESLint, 71 unit/interaction/Node tests,
application build and Storybook build; 14 desktop, four local-workflow and two
Storybook browser tests pass at both sizes without updating screenshots.
`npm run fixtures:prepare` validates eight originals and creates the ignored
`fixture-kit/`. `PRISM_WORKFLOW_GUIDE` dapat menambahkan panduan lokal eksternal
sebagai `PANDUAN-WORKFLOW.md`; panduan tidak diperlukan untuk menyiapkan bytes. Tooling tests validate commands, links,
output names and copied fingerprints. Konfigurasi Storybook memakai `PRISM_STORYBOOK_CONFIG_DIR` atau pengaturan Git
lokal `prism.storybookConfigDir`; konfigurasi tidak disertakan dalam repository.

## Perubahan dokumen pengadaan

`npm run test:procurement` memeriksa card OE, penggantian dan konfirmasi ulang,
penghapusan dengan konfirmasi/batal, sumber lama melalui navigasi browser,
unggahan gagal, metadata header, serta chip dokumen pada Petak/Tabel vendor.
Detail Pengadaan memakai kolom Tahap Kerja (Dokumen, HEA, Harga Timpang). Di bawah
1024px kolom itu ada di drawer yang dibuka tombol "Tahap: <nama>"; tes membukanya lewat
`workStages` dari `tests/helpers/work-stages.ts`, dan `npm run test:responsive` memeriksa
drawer, fokus kembali ke tombol, dan tanpa geser horizontal. Kolom itu juga memuat tautan
What-if, jadi tes yang membuka What-if dari Leaderboard HEA memakai `leaderboardWhatIf`.
Identitas, vendor dan OE berada di tahap Dokumen; URL lama `tab=ringkasan`
dialihkan ke `tab=dokumen`.
Buka dokumen membuka modal vendor berisi Form A5 dan Rincian Penawaran: kartu
berkas menuju review, sedangkan bagian kosong menerima unggahan. Kembali dari
review membuka modal vendor terkait. URL `/pengadaan/:id/vendor/:vendorId` lama
mengarah ke workspace dengan parameter `vendor`. Suite mencakup kedua berkas
tersedia, satu tersedia, keduanya kosong, serta unggahan PDF/XLSX dari modal.
Suite memakai 1366×768, 1520×842, 1920×1080, 2053×972, 705×842 dan 390×844; screenshot observasi
disimpan di `test-results/procurement-documents/`, tanpa mengubah golden lama.
Gunakan `PRISM_PREVIEW_URL` untuk memilih URL preview build lokal.

## Review Form A5

`npm run test:review` memeriksa embed PDF bawaan browser dan respons sumber PDF,
header nama file, drawer desktop/ponsel, fokus keyboard/Escape, animasi aktif dan
reduced motion, serta draft saat panel dibuka/tutup. Suite juga memeriksa navigasi,
konfirmasi evaluator dan acknowledgement A5 di dialog konfirmasi, bukan drawer.
Penghapusan A5/Rincian Penawaran memerlukan persetujuan eksplisit, mempertahankan
dokumen lain milik vendor, dan mengembalikan slot unggah. Metadata OE diperiksa
sebagai dua baris berikon untuk tanggal dan jam. Di bawah 900px drawer mengambang dari
kanan dan tertutup saat halaman pertama dibuka; desktop membagi area PDF/drawer.
Ukuran yang diperiksa: 1366×768, 1920×1080, 1368×695 dan 390×844. Screenshot berada
di `test-results/review-source/`; baseline lama tidak diperbarui. Capture layout tidak dijadikan bukti isi plugin PDF: respons bytes sumber
diperiksa terpisah. Native viewer tetap mengikuti dukungan browser yang dipakai.
Kontrol zoom/cetak/unduh mengikuti viewer browser, bukan kode aplikasi.
Pengujian memakai data sintetis frontend lokal; konfirmasi tetap wajib.

## Evaluasi pengadaan ringkas

`npm run test:evaluation` memeriksa halaman evaluasi ringkas pada desktop dan
ponsel: dua tahap pengadaan, satu aksi simpan/konfirmasi/evaluasi preferensi,
evaluasi seluruh A5 aktif terkonfirmasi, penghapusan A5 menghasilkan hasil
parsial, dan ekspor Excel tetap menyimpan vendor serta sumber. Tautan lama
`tab=riwayat&hasil=` dialihkan ke HEA dengan parameter snapshot dipertahankan;
`tab=riwayat` tanpa `hasil` membuka Riwayat Aktivitas Pengadaan.
Preferensi berada di kiri dan sticky pada desktop (mulai 1024px), lalu ditumpuk
di atas hasil pada layar lebih kecil. Tes scroll memeriksa posisi sticky nyata.
Leaderboard memakai urutan snapshot tanpa filter/sorting, dengan tautan PDF
berdasarkan identitas sumber snapshot. Kondisi kosong, tautan dokumen native,
tombol Lihat Detail dan ekspor Excel juga diperiksa. Tombol preferensi kini
berlabel Simpan; aksi simpan/konfirmasi/hitung tetap sama. Kembali dari sumber
PDF mempertahankan halaman evaluasi dan parameter hasil asal. Harga Timpang
meminta pilihan vendor, lalu hanya menampilkan hasil tersimpan miliknya dengan
sumber OE/penawaran aktif yang sesuai. Tidak ada tombol hitung.
Overview Harga Timpang berisi tiga pie chart (seluruh item, Barang, Jasa)
dengan rasio dari klasifikasi snapshot tersimpan. Tombol Ekspor Excel berada
pada header Overview dan tetap mengekspor seluruh rincian snapshot. Bagian
Detail Item beserta filter, pencarian dan tombol detail telah dihapus.
Tiga chart berdampingan mulai 768px dan ditumpuk pada layar lebih kecil.
Pengecualian dan jejak sumber tetap tersimpan di PRISM. Ekspor Harga Timpang
memakai satu sheet Rekap File Harga Timpang: header tiga tingkat A–AC, kolom
Penawaran Awal tersembunyi, dan format akuntansi/persen referensi. Harga satuan,
rasio dan klasifikasi berasal dari snapshot; volume dan total yang tidak
tersedia tetap kosong. Angka hanya menjadi sel numerik jika maksimal 15 digit
signifikan dan lolos round-trip; selain itu teks utuh dibungkus tanpa pembulatan.
Tes memeriksa unduhan Overview/riwayat, merge, dimensi, warna, format cetak A4
portrait skala 20%, serta snapshot tetap utuh. PRISM_PRICE_REPORT_QA_DIR dapat
dipakai saat tes unit untuk menulis workbook sintetis pendek/panjang bagi
pemeriksaan render lokal. Data referensi internal tidak menjadi fixture Git.

Tes domain/application/interaksi memeriksa dua vendor sintetis dengan jumlah
dan komposisi berbeda, semua keadaan sumber kosong/belum tersimpan, pilihan awal
kosong, URL vendor di luar pengadaan, konflik `vendor`/`hasil`, navigasi Back,
provenance legacy dan metadata ambigu. Penggantian/penghapusan penawaran tidak
menghapus hasil vendor lain; perubahan OE bersama menonaktifkan keduanya.
Ekspor mengunci snapshot saat diklik, menguji pergantian konteks saat unduhan
tertunda, serta membuka kembali XLSX untuk memeriksa vendor/baris/nama berkas.
Baris identitas vendor memakai B5:Y5; header 7–9, data mulai 10, hidden R–U,
format angka dan cetak tetap sama. Shared SelectField tetap controlled saat
nilainya kosong agar Back mengembalikan placeholder dengan benar.

Lihat Detail HEA membuka modal hampir layar penuh dengan native PDF viewer,
tautan buka/unduh, fokus kembali dan cleanup URL. Screenshot observasi plugin
diambil setelah jeda terbatas; visibilitas embed sendiri tidak membuktikan isi PDF.
PDF hasil unduhan, worksheet Perhitungan HEA, susunan merge/warna dan isi desimal
diverifikasi terpisah. Worksheet pertama memakai layout bersama dengan PDF;
empat sheet audit tetap tersedia. Nilai hilang pada snapshot lama tidak dihitung
ulang. Tes integrasi HEA/hasil Harga Timpang/Bank berjalan pada 1366×768 dan
1920×1080; alur dialog/unduhan juga diuji pada 1368×758 dan 390×844.

## Impor Form A5 bertab

`npm run test:intake` memakai Chrome pada 1376×695 dan 390×844. Transport ekstraksi
di-intercept secara eksplisit dengan PDF sintetis dan respons kontrak uji.
Skenario mencakup popup Tambah vendor (multi-PDF, drag-and-drop, batal/Escape dan
fokus kembali), lima kandidat/konfirmasi per tab, draft persen desimal, keyboard,
blob PDF asli yang tetap tersedia setelah publikasi, konflik nama dan hash,
penggantian A5 dengan Rincian Penawaran tetap ada, retry per file, drop pada card
vendor dan hilangnya batch setelah reload. Screenshot observasi berada di
`test-results/a5-intake/`; tidak ada golden yang diperbarui.

Unit tests memeriksa antrean dua request, pembatalan/hasil terlambat, hash mismatch,
field kosong, acknowledgement, query immutable, publikasi atomik, revisi stale,
dan kontrak/error/timeout HTTP. Respons uji tidak membuktikan akurasi Gemini;
provider asli dan backend tidak diubah atau dijalankan oleh suite ini.

## Input dari link Google Drive

`npm run test:drive` memakai Chrome pada 1366×768 dan 390×844 dengan adapter Drive tiruan
runtime standar; request ke `/api/` dan host lain diblokir. Alur lengkap memakai Pengadaan baru
dan link `contoh-periksa-lagi`: kemajuan "Memeriksa folder…" lalu "Membaca berkas N dari 3",
popup, Ambil 3 berkas, OE terkonfirmasi setelah ditinggalkan, Rincian Penawaran menunggu Form A5
lalu terkonfirmasi saat Form A5 disimpan, PDF Form A5 tersimpan sebagai blob, Selesai, kartu
folder terhubung, serta OE dan Vendor di Detail Pengadaan. Periksa lagi hanya mengambil berkas
baru atau berubah, Lanjutkan review menggantikan Periksa lagi selama batch belum selesai, dan
pemeriksaan tanpa perubahan menampilkan "Tidak ada berkas baru atau berubah.". Tes kedua
memeriksa error kartu untuk link bukan Drive, folder tidak bisa dibuka dengan Coba lagi, Drive
sibuk, dan Batal tanpa pesan error. Screenshot observasi berada di `test-results/drive-folder/`;
tidak ada golden. Penampil PDF Chrome berjalan terpisah dari halaman, sehingga tombol di halaman
review digulir ke layar dan digambar dulu sebelum diklik. Suite ini tidak menjalankan backend
atau Google Drive sungguhan.

## Spreadsheet Owner Estimate

`npm run test:oe` memakai 1520×842 dan 390×844. Suite memeriksa mode read-only,
header Uraian gabungan, subkolom nomor/poin 96px, subtotal terpusat, tanpa indentasi,
blank/nol, total gabungan, hanya header sticky, scroll seluruh kolom, search dan konteks
induk, seluruh hierarki terbuka tanpa kontrol collapse, navigasi keyboard, Escape, draft tersembunyi, highlight, semua
pilihan dialog keluar dan browser Back. Unggahan XLSX nyata mencakup kegagalan
berkas rusak, pilihan beberapa sheet sebelum publikasi, sumber blob asli dan
nomor anakan dari kolom sumber, kode panjang yang membungkus tanpa mengecilkan font,
dan konfirmasi awal tanpa dialog tambahan. Screenshot observasi disimpan di
`test-results/owner-estimate-review/`.

Unit tests mencakup layout utama/anakan/legacy tanpa tebakan, poin dan anakan tanpa
penanda, posisi nomor dari alamat sel, tabel detail berulang dalam satu sheet, nomor berulang,
induk berharga dengan anak keterangan, nilai desimal panjang, cached blank versus
cache rumus yang tidak tersedia, pembatasan XML/baris, validasi Indonesia, dirty
yang kembali bersih, kandidat utuh, konflik revisi, arsip, kegagalan simpan,
peringatan sumber serta input invalid tersembunyi. Referensi internal hanya
dibaca ketika `PRISM_OE_REFERENCE` menunjuk berkas lokal; tes memeriksa struktur
dan hash sebelum/sesudah tanpa menghasilkan salinan atau output isinya.
OE sintetis dibuat oleh `npm run fixtures:synthetic` dari modul data sintetis; lihat
[README fixture](../src/infrastructure/local/fixtures/README.md).

## Spreadsheet Rincian Penawaran

`npm run test:spreadsheets` menjalankan review penawaran dan regresi OE pada
1520×842 serta 390×844. Penawaran memakai lima kolom ringkas, header gabungan,
nomor/poin anakan read-only, subtotal tengah, tanpa indentasi/collapse, dan
hanya header sticky. Tes memeriksa warna dari sumber, format akuntansi tanpa Rp,
nol versus kosong, baris pemisah, keyboard, presisi draft, highlight, pencarian,
validasi dan seluruh pilihan dialog keluar.

Unggah penawaran membaca XLSX nyata, memilih tabel sebelum publikasi, menyimpan
sumber blob asli, serta mengonfirmasi spreadsheet tanpa mengonfirmasi pasangan.
Tombol dan halaman pasangan harga telah dihapus. URL lama `?view=pairs`
tetap membuka spreadsheet penawaran. Header hanya menampilkan nama berkas.
Unggahan arbitrer tidak memperoleh pasangan sintetis. Tes unit memeriksa simpan atomik, konflik revisi,
arsip, penghapusan setelah simpan, kandidat tetap utuh dan snapshot tidak berubah.

Pembaca OOXML/draft/validasi/renderer dipakai bersama; OE mempertahankan profil,
kontrak dan format rupiahnya. Referensi internal hanya dibaca melalui
`PRISM_OFFER_REFERENCE`; tes memastikan batas blok dan integritas hash tanpa
menyalin isinya. Penawaran sintetis dibuat oleh `npm run fixtures:synthetic` dari modul
data sintetis yang sama dengan OE, bukan dari sumber Pertamina. Tidak ada persistensi atau
perhitungan ulang otomatis.

## Masuk dan Akun

`npm run test:auth` memakai Chrome pada 1366×768 dan 390×844 tanpa helper masuk: setiap tes masuk
lewat halaman Masuk dengan Akun contoh dari README. Data tim hidup di memori tab, jadi tes yang
perlu berpindah halaman tanpa kehilangan data memakai `openInApp` dari `tests/helpers/session.ts`
alih-alih memuat ulang.

- `auth-sign-in-page.spec.ts`: kartu Masuk di atas foto gedung, empat logo dengan teks
  alternatif dalam satu baris di bawah form, satu tombol utama, isi yang utuh saat teks 200%, dan
  cincin fokus berurutan dari kolom pertama. Golden `masuk-desktop.png` hanya untuk desktop; buat
  baseline lokal dengan `npm run test:auth -- --project auth-desktop --update-snapshots`.
- `auth-sign-in.spec.ts`: masuk dengan email (huruf besar dan spasi diabaikan) dan dengan
  username Admin PRISM, Profil Admin dengan Username, sesi yang bertahan setelah muat ulang tetapi
  tidak di tab baru, setiap pesan error termasuk jawaban lambat yang menahan tombol, Lupa
  password, `?ke=` yang kembali ke alamat tadi dan menolak alamat di luar PRISM, Keluar dengan
  "Tetap di PRISM" lalu tombol kembali yang tidak membuka halaman kerja, dan Akun
  `dinonaktifkan@` yang dibawa ke Masuk dengan pesan nonaktif setelah satu menit.
- `auth-session-end.spec.ts`: dialog "Sesi berakhir" untuk `sesi-singkat@` di atas form "Tambah
  pengadaan" yang berisi dan di Detail Pengadaan: identitas terkunci, Esc dan klik di luar tidak
  menutupnya, fokus tetap di dalam, password salah, masuk ulang yang mempertahankan isi form, dan
  Keluar ke Masuk. Di ponsel dialog juga menutupi drawer navigasi yang terbuka.
- `auth-actor.spec.ts`: Dewi menghitung HEA dan menyimpan Skenario, lalu Bayu menghitung lagi.
  "Dihitung oleh", kolom "Oleh" di Riwayat, Aktivitas Dashboard, dan "Disimpan oleh" memuat nama
  yang benar; hasil Harga Timpang contoh memuat nama Akun contoh.

Tes jeda satu menit memakai jam halaman Playwright. Tidak ada golden selain halaman Masuk desktop.

## Tersambung ke backend

`npm run test:server` menjalankan alur wajib terhadap backend lokal yang sudah menyala
(`docker compose up -d` di repo backend; `PRISM_BACKEND_DIR` menunjuk ke sana, bawaan
`../backend`). Suite ini memulai Vite sendiri di port 5297 dengan `VITE_PRISM_RUNTIME=server`
(`PRISM_PREVIEW_URL` memakai alamat lain) dan tidak ikut suite lain.

Sebelum tes, `tests/helpers/server-accounts.ts` membuat dua Akun MEMBER baru lewat perintah Akun
backend di container; password acak dibuat saat itu, dikirim lewat stdin, dan hanya hidup di
memori proses tes. Setelah tes kedua Akun dinonaktifkan. Suite ini tidak merekam trace, karena
trace menyimpan isian password.

`server-flow.spec.ts`: Masuk → Pengadaan baru → dua Vendor → unggah Form A5 sintetis per Vendor
(pembaca lokal tidak mengenali tata letaknya, jadi lima angka diisi tangan) → Simpan → Preferensi
→ Leaderboard dengan "Dihitung oleh" → What-if → Ekspor Excel (HEA cocok dengan
`scripts/hea-oracle.py`) → Riwayat, lalu muat ulang dan Akun kedua di konteks browser lain melihat
hasil, Preferensi, dan Aktivitas yang sama. Setiap run menambah satu Pengadaan sintetis ke database
lokal.

Tes Folder Pengadaan di suite yang sama hanya jalan dengan `PRISM_FAKE_DRIVE=1` dan backend yang
dinyalakan dengan Drive palsu (`docker compose -f compose.yaml -f compose.drive-test.yaml up -d
--build` di repo backend; `PRISM_E2E_FILES` menunjuk ke `public/files` frontend). Drive palsu hanya
ada di `tests/` backend, yang tidak pernah masuk image. Alurnya: Periksa folder → pratinjau → Ambil
3 berkas → OE dibaca dari berkas yang disimpan server → Form A5 diisi dan disimpan → Rincian
Penawaran ikut tersimpan → muat ulang: folder tertaut, dokumen tetap, Periksa lagi tanpa berkas
baru → Akun kedua melihat folder dan dokumen yang sama.

## Spreadsheet dibaca server

`npm run test:spreadsheet-reading` memakai Chrome pada 1366×768 dan 390×844. Suite ini memulai
Vite sendiri di port 5298 dengan `VITE_PRISM_RUNTIME=server` (`PRISM_PREVIEW_URL` memakai alamat
lain). Backend dan penyedia AI tidak dijalankan: `spreadsheet-reading.spec.ts` menjawab setiap
request `/api/` dengan API PRISM tiruan di memori tes, berisi satu Pengadaan dan satu Vendor.
Request ke alamat lain diblokir. Request ke alamat lain dan request `/api/` yang tidak dikenal
API tiruan membuat tes gagal.

Alurnya: unggah OE sintetis → kartu menampilkan nama berkas dan empat langkah selama pembaca
ditahan → Batal, tidak ada yang diunggah → pembaca gagal (`SPREADSHEET_NOT_READ`) → "Berkas belum
bisa dibaca." di kartu dan toast galat → Coba lagi mengirim berkas yang sama tanpa memilih ulang,
aliran yang putus dikirim ulang → kartu "Siap direview" dan toast dengan Lihat → Lihat di kartu →
review dengan peringatan sheet, label "Perlu dicek" di satu baris, dan filter "Semua / Perlu dicek"
→ Konfirmasi dengan peringatan diakui → tabel terkonfirmasi dibuka lagi dan labelnya tetap ada.
Rincian Penawaran sintetis lewat dialog Vendor: langkah di slotnya, pindah ke daftar Pengadaan dan
kembali (langkah masih berjalan), lalu Lihat di toast membuka review. Tes kedua memeriksa
peringatan tutup tab, Coba lagi setelah server gagal (500), serta Coba lagi dan Batalkan di kartu
setelah unggah ditolak. Tes juga memeriksa peran yang dikirim ke pembaca (`OE`, `VENDOR_BID`) dan
isi berkas yang dikirim. Tabel jawaban pembaca ditulis tangan di tes; alasan dan peringatannya
memakai teks pembaca server. Screenshot observasi berada di `test-results/spreadsheet-reading/`;
tidak ada golden.
