# SmartCBT Enterprise — Aplikasi Computer Based Test & Analisis Butir Soal

Aplikasi **Computer Based Test (CBT)** berbasis Web Modern menggunakan **Node.js + SQLite (`node:sqlite`)** tanpa ketergantungan konfigurasi database eksternal yang rumit.

## Fitur Utama

1. **Manajemen Master Data via Admin**:
   - **Data Guru**: CRUD lengkap (Nama, NIP, Bidang Mapel Utama, Username, Password).
   - **Data Siswa**: CRUD lengkap (Nama, NIS/NISN, Kelas, Username, Password).
   - **Data Mata Pelajaran**: CRUD lengkap (Kode Mapel, Nama Mapel, Guru Pengampu, Standar KKM, Deskripsi).
   - **Jadwal Tes & Token**: CRUD lengkap (Nama Ujian, Mapel, Kelas Target, Waktu Mulai/Selesai, Durasi Menit, Token Ujian, Opsi Acak Soal).
2. **Multi-Role Login (Admin, Guru, Siswa)**:
   - Pemisahan hak akses untuk **Admin**, **Guru**, dan **Siswa**.
   - Dilengkapi tombol **1-Klik Demo Login** pada halaman masuk untuk mempermudah pengujian.
3. **Antarmuka Dinamis & Ruang Ujian Interaktif**:
   - Dukungan **Dark Mode / Light Mode**.
   - Tipe Soal: **Pilihan Ganda (A-E)**, **Pilihan Ganda Kompleks (Multi-Jawaban)**, dan **Benar / Salah**.
   - Ruang ujian siswa dilengkapi **Timer Mundur Otomatis**, pengaturan ukuran teks (`A-`, `A`, `A+`), penanda **Ragu-ragu**, serta **Grid Navigasi Nomor Soal** real-time.
4. **Backup & Restore Database (JSON & SQL)**:
   - Unduh backup penuh dalam format `.json` dan `.sql` (SQL Dump `CREATE/DELETE/INSERT`).
   - Fitur **Preview isi JSON/SQL** langsung di browser dan **Restore Database** dari file `.json` maupun `.sql`.
5. **Rekap Nilai & Analisis Butir Soal (Psychometric Analysis)**:
   - **Statistik Kelas**: Rata-rata (Mean), Nilai Tertinggi/Terendah, Simpangan Baku (Standar Deviasi), dan Persentase Ketuntasan KKM.
   - **Rekap Nilai & Matriks Jawaban Siswa**: Peringkat, skor, status ketuntasan, rincian jawaban per nomor soal, fitur Reset Sesi Siswa, Export CSV/Excel, dan Cetak PDF.
   - **Analisis Butir Soal**:
     - **Tingkat Kesukaran ($P = \frac{B}{J_S}$)**: Klasifikasi *Sukar*, *Sedang (Ideal)*, *Mudah*.
     - **Daya Pembeda ($D = P_A - P_B$)**: Klasifikasi *Sangat Baik*, *Baik*, *Cukup*, *Jelek*.
     - **Efektivitas Pengecoh (Distractor Analysis)**: Distribusi pemilih opsi A, B, C, D, E dalam jumlah & persentase.
     - **Rekomendasi Status Soal**: *Diterima (Baik)*, *Perlu Revisi*, atau *Ditolak / Ganti Soal*.

## Cara Menjalankan

1. Klik dua kali file `start-cbt.bat` atau jalankan lewat terminal:
   ```bash
   node server.js
   ```
2. Buka browser ke alamat: **http://localhost:3000**
