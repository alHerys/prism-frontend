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
      "Pada halaman pengadaan, buka tahap Dokumen di kolom Tahap Kerja. Masukkan berkas lewat Link Google Drive atau Unggah manual: tambahkan vendor dan unggah Owner Estimate (OE) pengadaan, lalu pilih Buka dokumen pada vendor untuk mengunggah Form A5 atau Rincian Penawaran. Dokumen Draft masih perlu dibuka; periksa hasil pembacaannya di halaman review sebelum evaluasi.",
    link: "/pengadaan",
    action: "Pilih pengadaan",
  },
  {
    id: "confirm",
    topic: "documents",
    title: "Mengapa setiap dokumen harus dibuka dan diperiksa?",
    answer:
      "Hasil pembacaan dokumen merupakan kandidat data. Cocokkan nilai dengan sumber dan perbaiki bila perlu. Setelah dokumen dibuka lalu ditinggalkan, datanya otomatis dipakai untuk evaluasi, dan koreksi yang disimpan tetap dipakai. Dokumen yang belum dibuka, atau yang masih memiliki nilai belum tersedia, belum dihitung; tahap HEA dan Harga Timpang menyebut dokumen yang perlu dibuka.",
    link: "/pengadaan",
    action: "Buka ruang kerja pengadaan",
  },
  {
    id: "prepare",
    topic: "evaluation",
    title: "Apa yang perlu disiapkan sebelum HEA atau Harga Timpang?",
    answer:
      "Di kolom Tahap Kerja pada halaman pengadaan, pilih HEA atau Harga Timpang. HEA membutuhkan Form A5 yang telah dibuka serta preferensi pengadaan yang telah disimpan. Harga Timpang menggunakan OE dan Rincian Penawaran yang telah dibuka, kelompok harga, serta pasangan item yang telah ditelaah. Tahap yang belum bisa dikerjakan menyebut syaratnya; ikuti pesan pada layar; evaluasi mengikuti data serta aturan PRISM yang tersedia.",
    link: "/pengadaan",
    action: "Pilih pengadaan untuk evaluasi",
  },
  {
    id: "results",
    topic: "evaluation",
    title: "Bagaimana membuka dan mengekspor hasil evaluasi?",
    answer:
      "Buka hasil dari tahap HEA atau Harga Timpang di halaman pengadaan. Periksa status lengkap atau parsial, sumber, dan rincian snapshot sebelum memilih ekspor Excel. Snapshot menyimpan hasil saat evaluasi dilakukan; koreksi sumber tidak mengganti hasil lama. What-if di kolom Tahap Kerja membuka simulasi dari Hasil Evaluasi HEA yang lengkap, dan Riwayat Aktivitas menampilkan aktivitas pengadaan itu. Berita Acara di kolom Tahap Kerja mengunduh Berita Acara Rekapitulasi (F-03) dalam Word dari Hasil Evaluasi HEA terakhir yang lengkap.",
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
      'Riwayat & Statistik menyediakan aktivitas dan ringkasan menurut filter modul, pengadaan, atau rentang tanggal. Filter dan pengelompokan tanggal aktivitas mengikuti zona waktu di Profil. Kalkulator OE memakai Referensi Historis dengan Satuan Standar yang sama (m2, M2, dan m² dihitung satu satuan) dan uraian yang memuat semua kata yang diketik; angka harus cocok utuh, jadi "pipa 4" tidak menemukan "Pipa 14 inch". Hasilnya menyebut jumlah acuan dan rentang harga satuannya, dan tabel Acuan harga menunjukkan sumber, tahun, volume, dan Kelompok induk setiap acuan. Bila kata menemukan kurang dari 3 acuan, Kalkulator OE dapat menampilkan Acuan Mirip: Referensi Historis yang uraiannya bermakna dekat. Acuan Mirip baru masuk harga setelah Anda memilih "Pakai acuan mirip", lalu ditandai "mirip". Rincian Item di OE Workspace memakai cara yang sama.',
    link: "/riwayat",
    action: "Telusuri riwayat",
  },
] as const;
