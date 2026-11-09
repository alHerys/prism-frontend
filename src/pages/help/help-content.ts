export const HELP_TOPICS = [
  { id: "start", label: "Memulai" },
  { id: "documents", label: "Dokumen & vendor" },
  { id: "evaluation", label: "Evaluasi" },
  { id: "history", label: "Bank Data & riwayat" },
] as const;
export const HELP_FAQS = [
  {
    id: "create",
    topic: "start",
    title: "Bagaimana membuat pengadaan?",
    answer:
      "Buka Pengadaan, pilih Tambah pengadaan, lalu isi nama, nomor, dan fungsi pengadaan. Setelah disimpan, buka ruang kerjanya untuk menambahkan vendor dan dokumen. Di ruang kerja, menu samping disembunyikan agar layar lebih lega; pilih Semua pengadaan di kiri atas untuk kembali ke daftar, dan menu samping akan muncul lagi.",
    link: "/pengadaan",
    action: "Buka Pengadaan",
  },
  {
    id: "settings",
    topic: "start",
    title: "Bagaimana mengatur profil dan notifikasi?",
    answer:
      "Buka Pengaturan. Isi Profil lalu pilih Simpan perubahan; Batalkan perubahan mengembalikan profil terakhir. Pilih tab Notifikasi untuk menentukan pemberitahuan yang ingin Anda terima. Pengaturan tersimpan di perangkat ini, tanpa mengubah hak akses atau identitas evaluator.",
    link: "/pengaturan",
    action: "Buka Pengaturan",
  },
  {
    id: "upload",
    topic: "documents",
    title: "Bagaimana menambah vendor dan mengunggah dokumen?",
    answer:
      "Pada tahap Identitas & vendor, tambahkan vendor dan unggah Owner Estimate (OE) pengadaan. Pilih Buka dokumen pada vendor untuk mengunggah Form A5 atau penawaran harga. Periksa dan konfirmasikan hasil pembacaan di halaman review sebelum evaluasi.",
    link: "/pengadaan",
    action: "Pilih pengadaan",
  },
  {
    id: "confirm",
    topic: "documents",
    title: "Mengapa data harus diperiksa dan dikonfirmasi?",
    answer:
      "Hasil pembacaan dokumen merupakan kandidat data. Cocokkan nilai dengan sumber, perbaiki bila perlu, lalu pilih Konfirmasi data setelah pemeriksaan. Konfirmasi menyimpan perubahan dan menyetujui data untuk evaluasi. Data yang berubah memerlukan konfirmasi ulang sebelum digunakan dalam evaluasi. Status dokumen menunjukkan kesiapan data.",
    link: "/pengadaan",
    action: "Buka ruang kerja pengadaan",
  },
  {
    id: "prepare",
    topic: "evaluation",
    title: "Apa yang perlu disiapkan sebelum HEA atau Harga Timpang?",
    answer:
      "Pada ruang kerja pengadaan, pilih HEA atau Harga Timpang. HEA membutuhkan Form A5 serta preferensi pengadaan yang telah dikonfirmasi. Harga Timpang menggunakan OE dan penawaran, kelompok harga, serta pasangan item yang telah ditelaah. Ikuti pemeriksaan kesiapan dan pesan pada layar; evaluasi mengikuti data serta aturan PRISM yang tersedia.",
    link: "/pengadaan",
    action: "Pilih pengadaan untuk evaluasi",
  },
  {
    id: "results",
    topic: "evaluation",
    title: "Bagaimana membuka dan mengekspor hasil evaluasi?",
    answer:
      "Buka hasil dari ruang kerja pengadaan. Periksa status lengkap atau parsial, sumber, dan rincian snapshot sebelum memilih ekspor Excel. Snapshot menyimpan hasil saat evaluasi dilakukan; koreksi sumber tidak mengganti hasil lama.",
    link: "/pengadaan",
    action: "Buka Pengadaan",
  },
  {
    id: "publish",
    topic: "history",
    title: "Bagaimana menambahkan referensi OE historis?",
    answer:
      "Di Bank Data OE, pilih Tambah dokumen historis. Unggah dokumen, periksa metadata serta sumber, konfirmasikan, lalu publikasikan. Seluruh referensi dengan satuan yang sama digunakan otomatis untuk estimasi.",
    link: "/bank",
    action: "Buka Bank Data OE",
  },
  {
    id: "trace",
    topic: "history",
    title: "Bagaimana menelusuri aktivitas, statistik, dan estimasi?",
    answer:
      "Riwayat & Statistik menyediakan aktivitas dan ringkasan menurut filter modul, pengadaan, atau rentang tanggal. Bank Data OE menggunakan median seluruh referensi dengan satuan yang sama, dikalikan kuantitas kebutuhan. Periksa sumber serta batas penggunaannya pada hasil. Filter dan pengelompokan tanggal aktivitas mengikuti WIB.",
    link: "/riwayat",
    action: "Telusuri riwayat",
  },
] as const;
