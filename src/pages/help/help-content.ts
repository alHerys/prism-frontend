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
      "Buka Pengaturan. Profil menampilkan nama dan email (atau username) Akun Anda; pilih zona waktu lalu Simpan perubahan, atau Batalkan perubahan untuk kembali ke zona waktu terakhir. Pilih tab Notifikasi untuk menentukan pemberitahuan yang ingin Anda terima. Zona waktu dan notifikasi tersimpan di perangkat ini.",
    link: "/pengaturan",
    action: "Buka Pengaturan",
  },
  {
    id: "upload",
    topic: "documents",
    title: "Bagaimana menambah vendor dan mengunggah dokumen?",
    answer:
      "Pada halaman pengadaan, tambahkan vendor dan unggah Owner Estimate (OE) pengadaan. Pilih Buka dokumen pada vendor untuk mengunggah Form A5 atau Rincian Penawaran. Buka setiap dokumen dan periksa hasil pembacaannya di halaman review sebelum evaluasi.",
    link: "/pengadaan",
    action: "Pilih pengadaan",
  },
  {
    id: "confirm",
    topic: "documents",
    title: "Mengapa setiap dokumen harus dibuka dan diperiksa?",
    answer:
      "Hasil pembacaan dokumen merupakan kandidat data. Cocokkan nilai dengan sumber dan perbaiki bila perlu. Setelah dokumen dibuka lalu ditinggalkan, datanya otomatis dipakai untuk evaluasi, dan koreksi yang disimpan tetap dipakai. Dokumen yang belum dibuka, atau yang masih memiliki nilai belum tersedia, belum dihitung; halaman Evaluasi menyebut dokumen yang perlu dibuka.",
    link: "/pengadaan",
    action: "Buka ruang kerja pengadaan",
  },
  {
    id: "prepare",
    topic: "evaluation",
    title: "Apa yang perlu disiapkan sebelum HEA atau Harga Timpang?",
    answer:
      "Pada bagian Evaluasi di bawah OE dan vendor, pilih HEA atau Harga Timpang. HEA membutuhkan Form A5 yang telah dibuka serta preferensi pengadaan yang telah disimpan. Harga Timpang menggunakan OE dan penawaran, kelompok harga, serta pasangan item yang telah ditelaah. Ikuti pemeriksaan kesiapan dan pesan pada layar; evaluasi mengikuti data serta aturan PRISM yang tersedia.",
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
      "Di Bank Data OE, pilih Tambah OE Historis. Unggah dokumen, periksa metadata serta sumber, konfirmasikan, lalu publikasikan. Setiap Item Pekerjaan di dalamnya menjadi Referensi Historis untuk Kalkulator OE.",
    link: "/bank",
    action: "Buka Bank Data OE",
  },
  {
    id: "trace",
    topic: "history",
    title: "Bagaimana menelusuri aktivitas, statistik, dan estimasi?",
    answer:
      "Riwayat & Statistik menyediakan aktivitas dan ringkasan menurut filter modul, pengadaan, atau rentang tanggal. Kalkulator OE memakai Referensi Historis dengan satuan sama dan uraian yang memuat semua kata yang diketik; tabel Acuan harga menunjukkan sumber setiap angka. Filter dan pengelompokan tanggal aktivitas mengikuti zona waktu di Profil.",
    link: "/riwayat",
    action: "Telusuri riwayat",
  },
] as const;
