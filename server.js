const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'cbt_database.sqlite');
const db = new DatabaseSync(DB_PATH);

// Enable foreign keys
db.exec('PRAGMA foreign_keys = ON;');

const sessions = new Map();

// Default crisp SVG Data URIs for Left & Right Logos
const DEFAULT_LOGO_KIRI = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <defs>
    <linearGradient id="gL" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#0284c7"/>
    </linearGradient>
  </defs>
  <polygon points="60,6 110,32 94,104 26,104 10,32" fill="url(#gL)" stroke="#facc15" stroke-width="5"/>
  <circle cx="60" cy="54" r="24" fill="#ffffff" opacity="0.95"/>
  <path d="M44,58 L60,42 L76,58 L68,58 L68,70 L52,70 L52,58 Z" fill="#1d4ed8"/>
  <text x="60" y="94" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff" text-anchor="middle">PENDIDIKAN</text>
</svg>
`.trim());

const DEFAULT_LOGO_KANAN = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <defs>
    <linearGradient id="gR" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#4f46e5"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
  </defs>
  <circle cx="60" cy="60" r="52" fill="url(#gR)" stroke="#e2e8f0" stroke-width="5"/>
  <circle cx="60" cy="60" r="41" fill="none" stroke="#facc15" stroke-width="2" stroke-dasharray="4,3"/>
  <text x="60" y="57" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#ffffff" text-anchor="middle">CBT</text>
  <text x="60" y="76" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="#fef08a" text-anchor="middle">NUSANTARA</text>
</svg>
`.trim());

const SAMPLE_DIAGRAM_TOPOLOGI = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="560" height="220" viewBox="0 0 560 220">
  <defs>
    <linearGradient id="swG" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#4f46e5"/>
      <stop offset="100%" stop-color="#3730a3"/>
    </linearGradient>
    <linearGradient id="pcG" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0ea5e9"/>
      <stop offset="100%" stop-color="#0284c7"/>
    </linearGradient>
  </defs>
  <rect width="560" height="220" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
  <rect x="20" y="14" width="520" height="28" rx="6" fill="#e2e8f0"/>
  <text x="280" y="33" fill="#1e293b" font-size="12" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle">DIAGRAM ARSITEKTUR &amp; TOPOLOGI JARINGAN KOMPUTER</text>
  
  <line x1="120" y1="80" x2="280" y2="125" stroke="#64748b" stroke-width="3" stroke-dasharray="5,3"/>
  <line x1="120" y1="170" x2="280" y2="125" stroke="#64748b" stroke-width="3" stroke-dasharray="5,3"/>
  <line x1="440" y1="80" x2="280" y2="125" stroke="#64748b" stroke-width="3" stroke-dasharray="5,3"/>
  <line x1="440" y1="170" x2="280" y2="125" stroke="#64748b" stroke-width="3" stroke-dasharray="5,3"/>

  <!-- Center Hub / Switch -->
  <rect x="235" y="100" width="90" height="50" rx="8" fill="url(#swG)"/>
  <text x="280" y="122" fill="#ffffff" font-size="11" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle">SWITCH / HUB</text>
  <text x="280" y="138" fill="#cbd5e1" font-size="9" font-family="Arial, sans-serif" text-anchor="middle">Sentral Konsentrator</text>

  <!-- Workstations -->
  <rect x="75" y="60" width="90" height="40" rx="6" fill="url(#pcG)"/>
  <text x="120" y="84" fill="#ffffff" font-size="11" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle">Client PC 01</text>

  <rect x="75" y="150" width="90" height="40" rx="6" fill="url(#pcG)"/>
  <text x="120" y="174" fill="#ffffff" font-size="11" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle">Client PC 02</text>

  <rect x="395" y="60" width="90" height="40" rx="6" fill="url(#pcG)"/>
  <text x="440" y="84" fill="#ffffff" font-size="11" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle">Server File</text>

  <rect x="395" y="150" width="90" height="40" rx="6" fill="url(#pcG)"/>
  <text x="440" y="174" fill="#ffffff" font-size="11" font-family="Arial, sans-serif" font-weight="bold" text-anchor="middle">Client PC 03</text>
</svg>
`.trim());

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pengaturan (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      nama_sekolah TEXT DEFAULT 'SMA NEGERI 1 NUSANTARA',
      nama_tes TEXT DEFAULT 'PENILAIAN TENGAH SEMESTER (PTS) BERBASIS KOMPUTER',
      alamat_sekretariat TEXT DEFAULT 'Jl. Pendidikan Raya No. 45, Gedung Sekretariat CBT Lt. 2, Kota Nusantara - Telp. (021) 555-0199',
      ketua_nama TEXT DEFAULT 'Drs. H. Bambang Sudibyo, M.Pd',
      ketua_nip TEXT DEFAULT '19780514 200312 1 004',
      tahun_ajaran TEXT DEFAULT '2026/2027',
      semester TEXT DEFAULT 'Ganjil',
      kota_tanggal TEXT DEFAULT 'Nusantara, 6 Oktober 2026',
      logo_kiri TEXT DEFAULT '',
      logo_kanan TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'guru', 'siswa')),
      nip_nis TEXT DEFAULT '',
      jenis_kelamin TEXT DEFAULT 'L',
      kelas TEXT DEFAULT '',
      ruang TEXT DEFAULT 'Ruang 1',
      mapel_utama TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS mapel (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode TEXT UNIQUE NOT NULL,
      nama TEXT NOT NULL,
      guru_id INTEGER,
      kkm REAL DEFAULT 75,
      deskripsi TEXT DEFAULT '',
      FOREIGN KEY (guru_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS jadwal_tes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama_ujian TEXT NOT NULL,
      mapel_id INTEGER NOT NULL,
      guru_id INTEGER,
      kelas_target TEXT NOT NULL DEFAULT 'Semua',
      tanggal_mulai TEXT NOT NULL,
      tanggal_selesai TEXT NOT NULL,
      durasi_menit INTEGER NOT NULL DEFAULT 60,
      jumlah_opsi INTEGER NOT NULL DEFAULT 5,
      token TEXT NOT NULL,
      acak_soal INTEGER DEFAULT 1,
      status TEXT DEFAULT 'aktif',
      FOREIGN KEY (mapel_id) REFERENCES mapel(id) ON DELETE CASCADE,
      FOREIGN KEY (guru_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS soal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jadwal_id INTEGER NOT NULL,
      tipe TEXT NOT NULL DEFAULT 'pg',
      jumlah_opsi INTEGER NOT NULL DEFAULT 5,
      pertanyaan TEXT NOT NULL,
      opsi_a TEXT DEFAULT '',
      opsi_b TEXT DEFAULT '',
      opsi_c TEXT DEFAULT '',
      opsi_d TEXT DEFAULT '',
      opsi_e TEXT DEFAULT '',
      extra_data TEXT DEFAULT '{}',
      kunci_jawaban TEXT NOT NULL,
      bobot REAL DEFAULT 10,
      pembahasan TEXT DEFAULT '',
      gambar TEXT DEFAULT '',
      FOREIGN KEY (jadwal_id) REFERENCES jadwal_tes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sesi_ujian (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jadwal_id INTEGER NOT NULL,
      siswa_id INTEGER NOT NULL,
      waktu_mulai TEXT NOT NULL,
      waktu_selesai TEXT,
      status TEXT DEFAULT 'sedang_mengerjakan',
      nilai_akhir REAL DEFAULT 0,
      jumlah_benar INTEGER DEFAULT 0,
      jumlah_salah INTEGER DEFAULT 0,
      urutan_soal TEXT DEFAULT '[]',
      FOREIGN KEY (jadwal_id) REFERENCES jadwal_tes(id) ON DELETE CASCADE,
      FOREIGN KEY (siswa_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS jawaban_siswa (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sesi_id INTEGER NOT NULL,
      soal_id INTEGER NOT NULL,
      jawaban TEXT DEFAULT '',
      ragu_ragu INTEGER DEFAULT 0,
      skor REAL DEFAULT 0,
      is_correct INTEGER DEFAULT 0,
      UNIQUE(sesi_id, soal_id),
      FOREIGN KEY (sesi_id) REFERENCES sesi_ujian(id) ON DELETE CASCADE,
      FOREIGN KEY (soal_id) REFERENCES soal(id) ON DELETE CASCADE
    );
  `);

  ensureColumn('users', 'jenis_kelamin', "TEXT DEFAULT 'L'");
  ensureColumn('users', 'ruang', "TEXT DEFAULT 'Ruang 1'");
  ensureColumn('jadwal_tes', 'jumlah_opsi', 'INTEGER NOT NULL DEFAULT 5');
  ensureColumn('soal', 'jumlah_opsi', 'INTEGER NOT NULL DEFAULT 5');
  ensureColumn('soal', 'extra_data', "TEXT DEFAULT '{}'");
  ensureColumn('soal', 'gambar', "TEXT DEFAULT ''");

  // Anti-Cheat Engine Configurations
  ensureColumn('pengaturan', 'anti_cheat_aktif', 'INTEGER DEFAULT 1');
  ensureColumn('pengaturan', 'force_fullscreen', 'INTEGER DEFAULT 1');
  ensureColumn('pengaturan', 'block_tab_switch', 'INTEGER DEFAULT 1');
  ensureColumn('pengaturan', 'max_violations', 'INTEGER DEFAULT 3');
  ensureColumn('pengaturan', 'block_copy_paste', 'INTEGER DEFAULT 1');
  ensureColumn('pengaturan', 'block_shortcuts', 'INTEGER DEFAULT 1');
  ensureColumn('pengaturan', 'watermark_aktif', 'INTEGER DEFAULT 1');
  ensureColumn('pengaturan', 'auto_lock_action', "TEXT DEFAULT 'kunci'");

  // Sesi Ujian Anti-Cheat Violations
  ensureColumn('sesi_ujian', 'jumlah_pelanggaran', 'INTEGER DEFAULT 0');
  ensureColumn('sesi_ujian', 'is_locked', 'INTEGER DEFAULT 0');
  ensureColumn('sesi_ujian', 'alasan_kunci', "TEXT DEFAULT ''");
  ensureColumn('sesi_ujian', 'log_pelanggaran', "TEXT DEFAULT '[]'");

  // Ensure default Pengaturan row exists
  const cfgRow = db.prepare('SELECT * FROM pengaturan WHERE id = 1').get();
  if (!cfgRow) {
    db.prepare(`
      INSERT INTO pengaturan (id, nama_sekolah, nama_tes, alamat_sekretariat, ketua_nama, ketua_nip, tahun_ajaran, semester, kota_tanggal, logo_kiri, logo_kanan)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'SMA NEGERI 1 NUSANTARA',
      'PENILAIAN TENGAH SEMESTER (PTS) BERBASIS KOMPUTER',
      'Jl. Pendidikan Raya No. 45, Gedung Sekretariat CBT Lt. 2, Kota Nusantara - Telp. (021) 555-0199',
      'Drs. H. Bambang Sudibyo, M.Pd',
      '19780514 200312 1 004',
      '2026/2027',
      'Ganjil',
      'Nusantara, 6 Oktober 2026',
      DEFAULT_LOGO_KIRI,
      DEFAULT_LOGO_KANAN
    );
  } else {
    if (!cfgRow.logo_kiri) {
      db.prepare('UPDATE pengaturan SET logo_kiri = ? WHERE id = 1').run(DEFAULT_LOGO_KIRI);
    }
    if (!cfgRow.logo_kanan) {
      db.prepare('UPDATE pengaturan SET logo_kanan = ? WHERE id = 1').run(DEFAULT_LOGO_KANAN);
    }
  }

  const countUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const hasNewTypes = db.prepare("SELECT COUNT(*) as c FROM soal WHERE tipe IN ('menjodohkan', 'bs_3')").get().c;

  if (countUsers === 0) {
    seedInitialData();
  } else if (hasNewTypes === 0) {
    db.exec('PRAGMA foreign_keys = OFF;');
    for (const t of ['jawaban_siswa', 'sesi_ujian', 'soal', 'jadwal_tes', 'mapel', 'users']) {
      db.exec(`DELETE FROM ${t};`);
    }
    db.exec('PRAGMA foreign_keys = ON;');
    seedInitialData();
  } else {
    db.exec(`
      UPDATE users SET jenis_kelamin = 'P' WHERE username IN ('siswa2', 'siswa4', 'siswa6', 'siswa8', 'guru2');
      UPDATE users SET ruang = 'Lab Komputer 1' WHERE kelas = 'XII IPA 1';
      UPDATE users SET ruang = 'Lab Komputer 2' WHERE kelas = 'XII IPA 2';
    `);

    const sampleWithImg = db.prepare("SELECT COUNT(*) as c FROM soal WHERE gambar != '' AND gambar IS NOT NULL").get().c;
    if (sampleWithImg === 0) {
      const targetQ = db.prepare("SELECT id FROM soal WHERE pertanyaan LIKE '%DNS%' OR pertanyaan LIKE '%LIFO%' LIMIT 1").get();
      if (targetQ) {
        db.prepare("UPDATE soal SET gambar = ? WHERE id = ?").run(SAMPLE_DIAGRAM_TOPOLOGI, targetQ.id);
      }
    }
  }
}

function seedInitialData() {
  console.log('Seeding SmartCBT database...');
  const insertUser = db.prepare(`
    INSERT INTO users (username, password, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run('admin', 'admin123', 'Administrator Utama', 'admin', 'ADM-001', 'L', '', '', 'Sistem CBT');

  const g1 = insertUser.run('guru1', 'guru123', 'Drs. Budi Santoso, M.Pd', 'guru', '198004122005011002', 'L', '', '', 'Informatika').lastInsertRowid;
  const g2 = insertUser.run('guru2', 'guru123', 'Siti Aminah, S.Si, M.Kom', 'guru', '198508212010012008', 'P', '', '', 'Matematika Wajib').lastInsertRowid;
  const g3 = insertUser.run('guru3', 'guru123', 'Ahmad Fauzi, S.Pd', 'guru', '199002112015031004', 'L', '', '', 'Bahasa Inggris').lastInsertRowid;

  const s1 = insertUser.run('siswa1', 'siswa123', 'Andi Pratama', 'siswa', '2026001', 'L', 'XII IPA 1', 'Lab Komputer 1', '').lastInsertRowid;
  const s2 = insertUser.run('siswa2', 'siswa123', 'Bunga Citra Lestari', 'siswa', '2026002', 'P', 'XII IPA 1', 'Lab Komputer 1', '').lastInsertRowid;
  const s3 = insertUser.run('siswa3', 'siswa123', 'Chandra Wijaya', 'siswa', '2026003', 'L', 'XII IPA 1', 'Lab Komputer 1', '').lastInsertRowid;
  const s4 = insertUser.run('siswa4', 'siswa123', 'Dewi Sartika', 'siswa', '2026004', 'P', 'XII IPA 1', 'Lab Komputer 1', '').lastInsertRowid;
  const s5 = insertUser.run('siswa5', 'siswa123', 'Eko Prasetyo', 'siswa', '2026005', 'L', 'XII IPA 2', 'Lab Komputer 2', '').lastInsertRowid;
  const s6 = insertUser.run('siswa6', 'siswa123', 'Farah Quinn', 'siswa', '2026006', 'P', 'XII IPA 2', 'Lab Komputer 2', '').lastInsertRowid;
  const s7 = insertUser.run('siswa7', 'siswa123', 'Gilang Dirga', 'siswa', '2026007', 'L', 'XII IPA 2', 'Lab Komputer 2', '').lastInsertRowid;
  const s8 = insertUser.run('siswa8', 'siswa123', 'Hana Saraswati', 'siswa', '2026008', 'P', 'XII IPA 2', 'Lab Komputer 2', '').lastInsertRowid;

  const insertMapel = db.prepare(`
    INSERT INTO mapel (kode, nama, guru_id, kkm, deskripsi)
    VALUES (?, ?, ?, ?, ?)
  `);
  const mInf = insertMapel.run('INF-12', 'Informatika & Algoritma', g1, 75, 'Pemrograman Dasar, Jaringan Komputer, dan Basis Data').lastInsertRowid;
  const mMat = insertMapel.run('MAT-12', 'Matematika Wajib', g2, 75, 'Kalkulus Dasar, Statistika, dan Peluang').lastInsertRowid;
  const mBig = insertMapel.run('BIG-12', 'Bahasa Inggris Akademik', g3, 78, 'Reading Comprehension & Academic Grammar').lastInsertRowid;

  const insertJadwal = db.prepare(`
    INSERT INTO jadwal_tes (nama_ujian, mapel_id, guru_id, kelas_target, tanggal_mulai, tanggal_selesai, durasi_menit, jumlah_opsi, token, acak_soal, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const j1 = insertJadwal.run(
    'Penilaian Tengah Semester (PTS) - Informatika',
    mInf, g1, 'Semua', '2026-10-01T07:00', '2026-12-31T23:59', 45, 5, 'INF2026', 1, 'aktif'
  ).lastInsertRowid;

  const j2 = insertJadwal.run(
    'Ujian Harian 1 - Statistika & Peluang (4 Opsi)',
    mMat, g2, 'XII IPA 1', '2026-10-01T07:00', '2026-12-31T23:59', 60, 4, 'MAT889', 1, 'aktif'
  ).lastInsertRowid;

  insertJadwal.run(
    'Tryout AKM - Reading & Logic (3/4/5 Opsi)',
    mBig, g3, 'Semua', '2026-10-05T08:00', '2026-12-31T23:59', 40, 4, 'ENG777', 0, 'aktif'
  );

  const insertSoal = db.prepare(`
    INSERT INTO soal (jadwal_id, tipe, jumlah_opsi, pertanyaan, gambar, opsi_a, opsi_b, opsi_c, opsi_d, opsi_e, extra_data, kunci_jawaban, bobot, pembahasan)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const soalInf = [
    {
      tipe: 'pg', jumlah_opsi: 5,
      pertanyaan: 'Struktur data yang bekerja dengan prinsip LIFO (Last In First Out) di mana elemen terakhir yang masuk adalah elemen pertama yang keluar disebut...',
      a: 'Queue (Antrean)', b: 'Stack (Tumpukan)', c: 'Linked List', d: 'Binary Tree', e: 'Graph',
      extra: {}, kunci: 'B', bobot: 10,
      bahas: 'Stack menggunakan prinsip LIFO (Last In First Out), sedangkan Queue menggunakan prinsip FIFO.'
    },
    {
      tipe: 'pg', jumlah_opsi: 4,
      pertanyaan: 'Perintah SQL yang digunakan untuk mengambil data dari sebuah tabel dalam basis data relasional adalah...',
      a: 'UPDATE', b: 'INSERT INTO', c: 'SELECT', d: 'DROP TABLE', e: '',
      extra: {}, kunci: 'C', bobot: 10,
      bahas: 'SELECT merupakan perintah DML untuk melakukan query/pengambilan data.'
    },
    {
      tipe: 'pg', jumlah_opsi: 3,
      pertanyaan: 'Berapakah hasil konversi bilangan biner 11010 ke dalam bilangan desimal?',
      a: '22', b: '24', c: '26', d: '', e: '',
      extra: {}, kunci: 'C', bobot: 10,
      bahas: '11010(2) = 16 + 8 + 0 + 2 + 0 = 26(10).'
    },
    {
      tipe: 'pg', jumlah_opsi: 5,
      pertanyaan: 'Protokol jaringan yang berfungsi untuk menerjemahkan nama domain (seperti google.com) menjadi alamat IP adalah...',
      a: 'DHCP', b: 'FTP', c: 'HTTP', d: 'DNS', e: 'SMTP',
      extra: {}, kunci: 'D', bobot: 10,
      bahas: 'DNS (Domain Name System) menerjemahkan nama domain ke IP Address.'
    },
    {
      tipe: 'pg_kompleks', jumlah_opsi: 5,
      pertanyaan: 'Manakah di antara berikut yang termasuk protokol pada lapisan Application (Application Layer) dalam model TCP/IP? (Pilih semua yang benar)',
      a: 'HTTP / HTTPS', b: 'IP (Internet Protocol)', c: 'SSH (Secure Shell)', d: 'TCP (Transmission Control Protocol)', e: 'Ethernet',
      extra: {}, kunci: 'A,C', bobot: 10,
      bahas: 'HTTP/HTTPS dan SSH berada di Application Layer. TCP di Transport Layer, IP di Network Layer.'
    },
    {
      tipe: 'pg_kompleks', jumlah_opsi: 4,
      pertanyaan: 'Manakah pernyataan yang BENAR mengenai bahasa pemrograman JavaScript? (Pilih lebih dari satu jawaban)',
      a: 'Dapat dijalankan di sisi klien (browser) maupun server (Node.js)',
      b: 'Wajib dikompilasi menggunakan compiler C++ sebelum dibuka di browser',
      c: 'Mendukung pemrograman asinkron dengan Promise dan async/await',
      d: 'Tidak mendukung tipe data Array maupun Object', e: '',
      extra: {}, kunci: 'A,C', bobot: 10,
      bahas: 'JavaScript dapat berjalan di browser & Node.js serta mendukung Promise / async-await.'
    },
    {
      tipe: 'menjodohkan', jumlah_opsi: 3,
      pertanyaan: 'Jodohkanlah protokol atau bahasa teknologi web di sebelah kiri dengan fungsi utamanya di sebelah kanan!',
      a: 'Mengatur tampilan dan gaya desain halaman web (Styling)',
      b: 'Menyusun kerangka dan struktur konten halaman web',
      c: 'Mengelola kueri basis data relasional pada server', d: '', e: '',
      extra: {
        premis: ['HTML (HyperText Markup Language)', 'CSS (Cascading Style Sheets)', 'SQL (Structured Query Language)'],
        pasangan: [
          'Mengatur tampilan dan gaya desain halaman web (Styling)',
          'Menyusun kerangka dan struktur konten halaman web',
          'Mengelola kueri basis data relasional pada server'
        ]
      },
      kunci: '1:B,2:A,3:C', bobot: 10,
      bahas: '1-HTML -> B (Kerangka web), 2-CSS -> A (Styling), 3-SQL -> C (Basis data).'
    },
    {
      tipe: 'menjodohkan', jumlah_opsi: 4,
      pertanyaan: 'Pasangkanlah komponen perangkat keras komputer berikut dengan fungsinya yang tepat!',
      a: 'Memproses instruksi dan logika utama komputer',
      b: 'Menyimpan data sementara (volatile) saat program berjalan',
      c: 'Mengolah grafis dan tampilan visual ke monitor',
      d: 'Menyimpan data secara permanen berbasis flash berkecepatan tinggi', e: '',
      extra: {
        premis: ['CPU (Processor)', 'RAM (Memory)', 'GPU (VGA Card)', 'SSD (Solid State Drive)'],
        pasangan: [
          'Memproses instruksi dan logika utama komputer',
          'Menyimpan data sementara (volatile) saat program berjalan',
          'Mengolah grafis dan tampilan visual ke monitor',
          'Menyimpan data secara permanen berbasis flash berkecepatan tinggi'
        ]
      },
      kunci: '1:A,2:B,3:C,4:D', bobot: 10,
      bahas: 'CPU=A, RAM=B, GPU=C, SSD=D.'
    },
    {
      tipe: 'bs_3', jumlah_opsi: 3,
      pertanyaan: 'Tentukan apakah masing-masing dari 3 pernyataan tentang Basis Data & Memori berikut BENAR atau SALAH!',
      a: 'Foreign Key digunakan untuk membangun relasi antar tabel dalam database relasional.',
      b: 'RAM bersifat Non-Volatile sehingga datanya tetap ada walau listrik mati.',
      c: 'Primary Key tidak boleh bernilai NULL dan harus bersifat unik.', d: '', e: '',
      extra: {
        mode: 'pernyataan',
        pernyataan: [
          'Foreign Key digunakan untuk membangun relasi antar tabel dalam database relasional.',
          'RAM bersifat Non-Volatile sehingga datanya tetap ada walau listrik mati.',
          'Primary Key tidak boleh bernilai NULL dan harus bersifat unik.'
        ]
      },
      kunci: '1:B,2:S,3:B', bobot: 10,
      bahas: 'Pernyataan 1 Benar, Pernyataan 2 Salah (RAM itu Volatile), Pernyataan 3 Benar.'
    },
    {
      tipe: 'bs_3', jumlah_opsi: 3,
      pertanyaan: 'Diketahui jaringan lokal sekolah memiliki IP Address 192.168.1.10/24. Berdasarkan informasi tersebut, komputer tersebut pasti menggunakan sistem operasi Linux Ubuntu.',
      a: 'Benar (Pernyataan tepat sesuai fakta)',
      b: 'Salah (Pernyataan bertentangan dengan fakta)',
      c: 'Tidak Dapat Ditentukan (Informasi IP Address tidak menentukan jenis Sistem Operasi)', d: '', e: '',
      extra: { mode: 'opsi_3' },
      kunci: 'C', bobot: 10,
      bahas: 'IP Address 192.168.1.10/24 dapat digunakan oleh OS apa pun, sehingga tidak dapat ditentukan hanya dari IP.'
    }
  ];

  const soalIdsInf = [];
  for (const s of soalInf) {
    const id = insertSoal.run(
      j1, s.tipe, s.jumlah_opsi, s.pertanyaan, s.gambar || '', s.a, s.b, s.c, s.d, s.e,
      JSON.stringify(s.extra || {}), s.kunci, s.bobot, s.bahas
    ).lastInsertRowid;
    soalIdsInf.push({ id, ...s });
  }

  const soalMat = [
    {
      tipe: 'pg', jumlah_opsi: 4,
      pertanyaan: 'Rata-rata (Mean) dari data: 6, 7, 8, 9, 10 adalah...',
      a: '7', b: '7,5', c: '8', d: '8,5', e: '',
      extra: {}, kunci: 'C', bobot: 20, bahas: '(6+7+8+9+10)/5 = 40/5 = 8.'
    },
    {
      tipe: 'pg_kompleks', jumlah_opsi: 4,
      pertanyaan: 'Manakah di bawah ini yang termasuk ukuran pemusatan data dalam statistika? (Pilih lebih dari satu)',
      a: 'Mean (Rata-rata)', b: 'Median (Nilai Tengah)', c: 'Range (Jangkauan)', d: 'Simpangan Baku', e: '',
      extra: {}, kunci: 'A,B', bobot: 20, bahas: 'Mean, Median, dan Modus adalah ukuran pemusatan data.'
    },
    {
      tipe: 'menjodohkan', jumlah_opsi: 3,
      pertanyaan: 'Jodohkan istilah statistika di kiri dengan definisi yang tepat di kanan!',
      a: 'Nilai yang paling sering muncul dalam sekumpulan data',
      b: 'Nilai tengah setelah data diurutkan dari terkecil ke terbesar',
      c: 'Selisih antara nilai data terbesar dan nilai data terkecil', d: '', e: '',
      extra: {
        premis: ['Modus', 'Median', 'Jangkauan (Range)'],
        pasangan: [
          'Nilai yang paling sering muncul dalam sekumpulan data',
          'Nilai tengah setelah data diurutkan dari terkecil ke terbesar',
          'Selisih antara nilai data terbesar dan nilai data terkecil'
        ]
      },
      kunci: '1:A,2:B,3:C', bobot: 20, bahas: 'Modus=A, Median=B, Range=C.'
    },
    {
      tipe: 'bs_3', jumlah_opsi: 3,
      pertanyaan: 'Tentukan Benar (B) atau Salah (S) untuk setiap pernyataan peluang berikut!',
      a: 'Nilai peluang suatu kejadian selalu berada pada rentang 0 ≤ P(A) ≤ 1.',
      b: 'Peluang munculnya angka pada pelemparan 1 koin setimbang adalah 1/2.',
      c: 'Peluang munculnya mata dadu 7 pada dadu bersisi enam adalah 1.', d: '', e: '',
      extra: {
        mode: 'pernyataan',
        pernyataan: [
          'Nilai peluang suatu kejadian selalu berada pada rentang 0 ≤ P(A) ≤ 1.',
          'Peluang munculnya angka pada pelemparan 1 koin setimbang adalah 1/2.',
          'Peluang munculnya mata dadu 7 pada dadu bersisi enam adalah 1.'
        ]
      },
      kunci: '1:B,2:B,3:S', bobot: 20, bahas: 'Mata dadu 7 mustahil muncul pada dadu bersisi enam (P = 0).'
    },
    {
      tipe: 'pg', jumlah_opsi: 3,
      pertanyaan: 'Median dari data terurut: 4, 5, 6, 8, 9, 11, 12 adalah...',
      a: '6', b: '8', c: '9', d: '', e: '',
      extra: {}, kunci: 'B', bobot: 20, bahas: 'Data ke-4 dari 7 data terurut adalah 8.'
    }
  ];

  for (const s of soalMat) {
    insertSoal.run(
      j2, s.tipe, s.jumlah_opsi, s.pertanyaan, s.gambar || '', s.a, s.b, s.c, s.d, s.e,
      JSON.stringify(s.extra || {}), s.kunci, s.bobot, s.bahas
    );
  }

  const simulatedAttempts = [
    { siswa_id: s2, answers: ['B', 'C', 'C', 'D', 'A,C', 'A,C', '1:B,2:A,3:C', '1:A,2:B,3:C,4:D', '1:B,2:S,3:B', 'C'], start: '2026-10-05T08:00:00', end: '2026-10-05T08:31:15' },
    { siswa_id: s3, answers: ['B', 'C', 'C', 'D', 'A,C', 'A,C', '1:B,2:A,3:C', '1:A,2:B,3:C,4:D', '1:B,2:S,3:B', 'A'], start: '2026-10-05T08:02:00', end: '2026-10-05T08:35:40' },
    { siswa_id: s4, answers: ['B', 'C', 'C', 'D', 'A,C', 'A,C', '1:B,2:A,3:C', '1:A,2:C,3:B,4:D', '1:B,2:S,3:B', 'C'], start: '2026-10-05T08:01:10', end: '2026-10-05T08:38:20' },
    { siswa_id: s5, answers: ['B', 'C', 'C', 'D', 'A',   'A,C', '1:B,2:A,3:C', '1:A,2:B,3:C,4:D', '1:B,2:S,3:S', 'C'], start: '2026-10-05T08:05:00', end: '2026-10-05T08:42:00' },
    { siswa_id: s6, answers: ['B', 'C', 'B', 'D', 'A,C', 'A',   '1:B,2:A,3:C', '1:A,2:B,3:C,4:D', '1:B,2:S,3:B', 'B'], start: '2026-10-05T08:03:00', end: '2026-10-05T08:40:10' },
    { siswa_id: s7, answers: ['A', 'C', 'B', 'A', 'A,B', 'A,D', '1:A,2:B,3:C', '1:B,2:A,3:C,4:D', '1:B,2:B,3:B', 'A'], start: '2026-10-05T08:04:00', end: '2026-10-05T08:44:00' },
    { siswa_id: s8, answers: ['A', 'B', 'A', 'D', 'B,D', 'B',   '1:C,2:B,3:A', '1:D,2:C,3:B,4:A', '1:S,2:B,3:S', 'B'], start: '2026-10-05T08:06:00', end: '2026-10-05T08:41:55' }
  ];

  const insertSesi = db.prepare(`
    INSERT INTO sesi_ujian (jadwal_id, siswa_id, waktu_mulai, waktu_selesai, status, nilai_akhir, jumlah_benar, jumlah_salah, urutan_soal)
    VALUES (?, ?, ?, ?, 'selesai', ?, ?, ?, ?)
  `);
  const insertJawab = db.prepare(`
    INSERT INTO jawaban_siswa (sesi_id, soal_id, jawaban, ragu_ragu, skor, is_correct)
    VALUES (?, ?, ?, 0, ?, ?)
  `);

  const allQIdsJson = JSON.stringify(soalIdsInf.map(q => Number(q.id)));

  for (const att of simulatedAttempts) {
    let benar = 0;
    let salah = 0;
    let totalSkor = 0;
    let maxSkor = 0;

    const evaluated = soalIdsInf.map((q, idx) => {
      const ans = normalizeAnswer(att.answers[idx] || '', q.tipe);
      const key = normalizeAnswer(q.kunci, q.tipe);
      const isCorrect = ans === key ? 1 : 0;
      const skor = isCorrect ? q.bobot : 0;
      maxSkor += q.bobot;
      if (isCorrect) benar++;
      else salah++;
      totalSkor += skor;
      return { soal_id: q.id, jawaban: ans, skor, isCorrect };
    });

    const nilaiAkhir = maxSkor > 0 ? Math.round((totalSkor / maxSkor) * 10000) / 100 : 0;
    const sesiId = insertSesi.run(j1, att.siswa_id, att.start, att.end, nilaiAkhir, benar, salah, allQIdsJson).lastInsertRowid;

    for (const ev of evaluated) {
      insertJawab.run(sesiId, ev.soal_id, ev.jawaban, ev.skor, ev.isCorrect);
    }
  }

  console.log('Seed completed.');
}

// ============================================================================
// NATIVE OPENXML (.XLSX) GENERATOR
// ============================================================================
function xmlEscape(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function createZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const uncompressed = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data, 'utf8');
    const compressed = zlib.deflateRawSync(uncompressed);
    const crc = zlib.crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc >>> 0, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc >>> 0, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += 30 + nameBuf.length + compressed.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function generateDynamicXlsxBuffer({ title, subtitle, sheetName, columns, rows, includeSignature, kotaTanggal, kepalaSekolah }) {
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF1E1B4B"/><name val="Calibri"/></font>
    <font><i/><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF312E81"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  const colCount = Math.max(1, columns.length);
  const lastColLetter = colIndexToLetter(colCount - 1);

  const colWidths = columns.map((col, cIdx) => {
    let maxLen = (col.label || '').length + 4;
    for (const r of rows) {
      const val = String(r[cIdx] !== undefined && r[cIdx] !== null ? r[cIdx] : '');
      if (val.length + 3 > maxLen) maxLen = val.length + 3;
    }
    return Math.min(48, Math.max(8, maxLen));
  });

  const colsXml = `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;

  const sheetRowsXml = [];
  const merges = [];
  let rowIndex = 1;

  if (title) {
    sheetRowsXml.push(`<row r="${rowIndex}" ht="24" customHeight="1"><c r="A${rowIndex}" s="1" t="inlineStr"><is><t>${xmlEscape(title)}</t></is></c></row>`);
    if (colCount > 1) merges.push(`<mergeCell ref="A${rowIndex}:${lastColLetter}${rowIndex}"/>`);
    rowIndex++;
  }
  if (subtitle) {
    sheetRowsXml.push(`<row r="${rowIndex}" ht="18" customHeight="1"><c r="A${rowIndex}" s="2" t="inlineStr"><is><t>${xmlEscape(subtitle)}</t></is></c></row>`);
    if (colCount > 1) merges.push(`<mergeCell ref="A${rowIndex}:${lastColLetter}${rowIndex}"/>`);
    rowIndex++;
  }
  if (title || subtitle) {
    rowIndex++;
  }

  const headerCells = columns.map((col, cIdx) => {
    const ref = `${colIndexToLetter(cIdx)}${rowIndex}`;
    return `<c r="${ref}" s="3" t="inlineStr"><is><t>${xmlEscape(col.label)}</t></is></c>`;
  }).join('');
  sheetRowsXml.push(`<row r="${rowIndex}" ht="24" customHeight="1">${headerCells}</row>`);
  rowIndex++;

  for (const r of rows) {
    const cells = columns.map((col, cIdx) => {
      const ref = `${colIndexToLetter(cIdx)}${rowIndex}`;
      const val = r[cIdx] !== undefined && r[cIdx] !== null ? String(r[cIdx]) : '';
      const styleId = col.align === 'center' ? 5 : 4;
      return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
    }).join('');
    sheetRowsXml.push(`<row r="${rowIndex}" ht="20" customHeight="1">${cells}</row>`);
    rowIndex++;
  }

  if (includeSignature) {
    rowIndex += 2;
    const sigColLetter = colIndexToLetter(Math.max(0, colCount - 2));
    sheetRowsXml.push(`<row r="${rowIndex}"><c r="${sigColLetter}${rowIndex}" t="inlineStr"><is><t>${xmlEscape(kotaTanggal || 'Nusantara, ' + new Date().toLocaleDateString('id-ID'))}</t></is></c></row>`);
    rowIndex++;
    sheetRowsXml.push(`<row r="${rowIndex}"><c r="${sigColLetter}${rowIndex}" t="inlineStr"><is><t>Ketua Panitia Penyelenggara CBT,</t></is></c></row>`);
    rowIndex += 4;
    sheetRowsXml.push(`<row r="${rowIndex}"><c r="${sigColLetter}${rowIndex}" t="inlineStr"><is><t>${xmlEscape(kepalaSekolah || '( ............................................ )')}</t></is></c></row>`);
  }

  const mergeXml = merges.length > 0 ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : '';

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  <sheetData>${sheetRowsXml.join('')}</sheetData>
  ${mergeXml}
</worksheet>`;

  const safeSheetName = xmlEscape((sheetName || 'Data Siswa').slice(0, 31));

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  return createZipBuffer([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
  ]);
}

// ============================================================================
// NATIVE OPENXML (.DOCX) TEMPLATE GENERATOR & PARSER
// ============================================================================
function xmlUnescape(str) {
  if (!str) return '';
  return String(str)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function generateWordDocxBuffer({ title, subtitle, paragraphs }) {
  const bodyParas = [];
  const addPara = (text, opts = {}) => {
    const { bold = false, size = 22, color = '1E293B', spaceAfter = 80, bg = '' } = opts;
    const pPrParts = [`<w:spacing w:after="${spaceAfter}"/>`];
    if (bg) pPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>`);
    const rPrParts = [
      `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>`,
      `<w:sz w:val="${size}"/>`,
      `<w:color w:val="${color}"/>`
    ];
    if (bold) rPrParts.push('<w:b/>');
    bodyParas.push(
      `<w:p><w:pPr>${pPrParts.join('')}</w:pPr><w:r><w:rPr>${rPrParts.join('')}</w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`
    );
  };

  if (title) addPara(title, { bold: true, size: 30, color: '1E3A8A', spaceAfter: 60 });
  if (subtitle) addPara(subtitle, { size: 20, color: '475569', spaceAfter: 180 });

  for (const p of paragraphs) {
    if (typeof p === 'string') {
      if (p.startsWith('=== SOAL')) {
        addPara(p, { bold: true, size: 22, color: '1D4ED8', spaceAfter: 80, bg: 'EFF6FF' });
      } else if (/^(TIPE|PERNYATAAN|GAMBAR|SOAL|KUNCI|BOBOT|PEMBAHASAN):/i.test(p)) {
        addPara(p, { bold: true, size: 21, color: '0F172A', spaceAfter: 60 });
      } else {
        addPara(p, { size: 21, color: '1E293B', spaceAfter: 60 });
      }
    } else {
      addPara(p.text || '', p);
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParas.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  return createZipBuffer([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', data: docRelsXml },
    { name: 'word/document.xml', data: documentXml }
  ]);
}

function buildWordTemplateParagraphs() {
  return [
    'PANDUAN PENGISIAN TEMPLATE SOAL MS WORD SMARTCBT:',
    '1. Setiap soal diawali baris === SOAL ===',
    '2. Pilihan TIPE: PG | PG_KOMPLEKS | MENJODOHKAN | BS_3 (B-S Bertingkat 3 Pernyataan)',
    '3. Urutan bagian soal bergambar: PERNYATAAN -> GAMBAR (sisipkan gambar di bawah baris GAMBAR:) -> SOAL -> Pilihan Jawaban -> KUNCI -> BOBOT -> PEMBAHASAN',
    '4. Simpan file sebagai .docx lalu unggah melalui menu Impor MS Word di Bank Soal.',
    '',
    '=== SOAL ===',
    'TIPE: PG',
    'PERNYATAAN: Perhatikan konsep struktur data dasar pada pemrograman komputer berikut.',
    'GAMBAR: (Opsional - hapus teks ini dan sisipkan gambar dari Insert > Pictures jika soal bergambar)',
    'SOAL: Struktur data yang bekerja dengan prinsip LIFO (Last In First Out) adalah...',
    'A: Queue (Antrean)',
    'B: Stack (Tumpukan)',
    'C: Linked List',
    'D: Binary Tree',
    'E: Graph',
    'KUNCI: B',
    'BOBOT: 10',
    'PEMBAHASAN: Stack menggunakan prinsip LIFO (Last In First Out).',
    '',
    '=== SOAL ===',
    'TIPE: PG_KOMPLEKS',
    'PERNYATAAN: Dalam arsitektur jaringan TCP/IP terdapat beberapa lapisan protokol.',
    'SOAL: Manakah yang termasuk protokol pada Application Layer? (Pilih lebih dari 1 jawaban)',
    'A: HTTP / HTTPS',
    'B: IP (Internet Protocol)',
    'C: SSH (Secure Shell)',
    'D: TCP',
    'E: Ethernet',
    'KUNCI: A,C',
    'BOBOT: 10',
    'PEMBAHASAN: HTTP/HTTPS dan SSH bekerja pada Application Layer.',
    '',
    '=== SOAL ===',
    'TIPE: MENJODOHKAN',
    'PERNYATAAN: Setiap teknologi pengembangan web memiliki peran spesifik.',
    'SOAL: Jodohkanlah teknologi di sebelah kiri dengan fungsi utamanya di sebelah kanan!',
    '1: HTML | A: Mengatur tampilan dan gaya desain web',
    '2: CSS | B: Menyusun kerangka struktur halaman web',
    '3: SQL | C: Mengelola kueri basis data relasional',
    'KUNCI: 1:B,2:A,3:C',
    'BOBOT: 10',
    'PEMBAHASAN: 1-HTML->B, 2-CSS->A, 3-SQL->C.',
    '',
    '=== SOAL ===',
    'TIPE: BS_3',
    'PERNYATAAN: Evaluasi ketiga pernyataan mengenai basis data dan memori komputer di bawah ini.',
    'SOAL: Tentukan Benar (B) atau Salah (S) untuk setiap pernyataan berikut!',
    'P1: Foreign Key digunakan untuk membangun relasi antar tabel.',
    'P2: RAM bersifat Non-Volatile sehingga datanya tetap ada walau listrik mati.',
    'P3: Primary Key tidak boleh bernilai NULL dan harus unik.',
    'KUNCI: 1:B,2:S,3:B',
    'BOBOT: 10',
    'PEMBAHASAN: P1 Benar, P2 Salah (RAM bersifat Volatile), P3 Benar.'
  ];
}

function parseZipEntries(zipBuf) {
  const entries = new Map();
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('File bukan arsip .docx yang valid.');

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdOffset + 46 > zipBuf.length || zipBuf.readUInt32LE(cdOffset) !== 0x02014b50) break;
    const method = zipBuf.readUInt16LE(cdOffset + 10);
    const compSize = zipBuf.readUInt32LE(cdOffset + 20);
    const nameLen = zipBuf.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuf.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuf.readUInt16LE(cdOffset + 32);
    const localOffset = zipBuf.readUInt32LE(cdOffset + 42);
    const name = zipBuf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString('utf8');

    if (localOffset + 30 <= zipBuf.length && zipBuf.readUInt32LE(localOffset) === 0x04034b50) {
      const lNameLen = zipBuf.readUInt16LE(localOffset + 26);
      const lExtraLen = zipBuf.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const compData = zipBuf.subarray(dataStart, dataStart + compSize);
      let rawData = compData;
      if (method === 8) rawData = zlib.inflateRawSync(compData);
      entries.set(name, rawData);
    }

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function parseWordLinesToQuestions(items) {
  const blocks = [];
  let cur = null;
  for (const item of items) {
    const line = (item.text || '').trim();
    if (/^===\s*SOAL\s*===/i.test(line)) {
      if (cur) blocks.push(cur);
      cur = { lines: [], images: [] };
      continue;
    }
    if (cur) {
      if (line) cur.lines.push(line);
      if (item.images && item.images.length > 0) cur.images.push(...item.images);
    }
  }
  if (cur) blocks.push(cur);

  const parsed = [];
  for (const b of blocks) {
    let tipe = 'pg';
    let stimulus = '';
    let pertanyaan = '';
    let gambar = b.images[0] || '';
    const opsi = { A: '', B: '', C: '', D: '', E: '' };
    const premis = [];
    const pasangan = [];
    const pernyataanBS = [];
    let kunci = '';
    let bobot = 10;
    let pembahasan = '';
    let activeField = '';

    for (const rawLine of b.lines) {
      const mTipe = rawLine.match(/^TIPE\s*:\s*(.+)$/i);
      if (mTipe) {
        const t = mTipe[1].trim().toUpperCase().replace(/[\s-]+/g, '_');
        if (t.includes('KOMPLEKS')) tipe = 'pg_kompleks';
        else if (t.includes('JODOH')) tipe = 'menjodohkan';
        else if (t.includes('BS') || t.includes('BENAR')) tipe = 'bs_3';
        else tipe = 'pg';
        activeField = '';
        continue;
      }
      const mStim = rawLine.match(/^PERNYATAAN\s*:\s*(.*)$/i);
      if (mStim) {
        const val = mStim[1].trim();
        stimulus = /^\(Opsional/i.test(val) ? '' : val;
        activeField = 'stimulus';
        continue;
      }
      const mGam = rawLine.match(/^GAMBAR\s*:\s*(.*)$/i);
      if (mGam) {
        const val = mGam[1].trim();
        if (val && !/^\(Opsional/i.test(val) && (/^(https?:|data:image\/)/i.test(val))) {
          gambar = val;
        }
        activeField = '';
        continue;
      }
      const mSoal = rawLine.match(/^(?:SOAL|PERTANYAAN)\s*:\s*(.*)$/i);
      if (mSoal) {
        pertanyaan = mSoal[1].trim();
        activeField = 'pertanyaan';
        continue;
      }
      const mKunci = rawLine.match(/^KUNCI\s*:\s*(.+)$/i);
      if (mKunci) { kunci = mKunci[1].trim(); activeField = ''; continue; }
      const mBobot = rawLine.match(/^BOBOT\s*:\s*(\d+(?:\.\d+)?)/i);
      if (mBobot) { bobot = Number(mBobot[1]) || 10; activeField = ''; continue; }
      const mBah = rawLine.match(/^PEMBAHASAN\s*:\s*(.*)$/i);
      if (mBah) { pembahasan = mBah[1].trim(); activeField = 'pembahasan'; continue; }

      const mMatch = rawLine.match(/^(\d+)\s*[:.]\s*(.+?)\s*\|\s*([A-E])\s*[:.]\s*(.+)$/i);
      if (mMatch) {
        premis.push(mMatch[2].trim());
        pasangan.push(mMatch[4].trim());
        const letter = mMatch[3].toUpperCase();
        if (opsi[letter] !== undefined) opsi[letter] = mMatch[4].trim();
        activeField = '';
        continue;
      }

      const mBS = rawLine.match(/^P([1-3])\s*[:.]\s*(.+)$/i);
      if (mBS) {
        const idx = Number(mBS[1]) - 1;
        pernyataanBS[idx] = mBS[2].trim();
        if (idx === 0) opsi.A = mBS[2].trim();
        if (idx === 1) opsi.B = mBS[2].trim();
        if (idx === 2) opsi.C = mBS[2].trim();
        activeField = '';
        continue;
      }

      const mOpt = rawLine.match(/^([A-E])\s*[:.]\s*(.+)$/i);
      if (mOpt) {
        opsi[mOpt[1].toUpperCase()] = mOpt[2].trim();
        activeField = '';
        continue;
      }

      if (activeField === 'stimulus') stimulus = stimulus ? `${stimulus}\n${rawLine}` : rawLine;
      else if (activeField === 'pertanyaan') pertanyaan = pertanyaan ? `${pertanyaan}\n${rawLine}` : rawLine;
      else if (activeField === 'pembahasan') pembahasan = pembahasan ? `${pembahasan}\n${rawLine}` : rawLine;
    }

    if (!pertanyaan || !kunci) continue;

    let jumlahOpsi = 5;
    const extra = {};
    if (stimulus) extra.stimulus = stimulus;

    if (tipe === 'menjodohkan') {
      extra.premis = premis;
      extra.pasangan = pasangan;
      jumlahOpsi = Math.max(2, Math.min(5, pasangan.length || 3));
    } else if (tipe === 'bs_3') {
      extra.mode = 'pernyataan';
      extra.pernyataan = [
        pernyataanBS[0] || opsi.A || '',
        pernyataanBS[1] || opsi.B || '',
        pernyataanBS[2] || opsi.C || ''
      ];
      jumlahOpsi = 3;
    } else {
      const filled = ['A', 'B', 'C', 'D', 'E'].filter(k => Boolean(opsi[k])).length;
      jumlahOpsi = Math.max(3, Math.min(5, filled || 4));
    }

    parsed.push({
      tipe,
      jumlah_opsi: jumlahOpsi,
      pertanyaan,
      gambar,
      opsi_a: opsi.A,
      opsi_b: opsi.B,
      opsi_c: opsi.C,
      opsi_d: opsi.D,
      opsi_e: opsi.E,
      extra_data: extra,
      kunci_jawaban: normalizeAnswer(kunci, tipe),
      bobot,
      pembahasan
    });
  }
  return parsed;
}

function parseDocxQuestions(docxBuffer) {
  const entries = parseZipEntries(docxBuffer);
  const docEntry = entries.get('word/document.xml');
  if (!docEntry) throw new Error('word/document.xml tidak ditemukan di dalam file .docx.');

  const relsMap = new Map();
  const relsEntry = entries.get('word/_rels/document.xml.rels');
  if (relsEntry) {
    const relsXml = relsEntry.toString('utf8');
    const relMatches = relsXml.matchAll(/<Relationship\b[^>]*>/gi);
    for (const m of relMatches) {
      const tag = m[0];
      const idM = tag.match(/\bId="([^"]+)"/i);
      const tgtM = tag.match(/\bTarget="([^"]+)"/i);
      if (idM && tgtM) {
        const target = tgtM[1].replace(/^\/+/, '');
        relsMap.set(idM[1], target.startsWith('word/') ? target : `word/${target}`);
      }
    }
  }

  const mimeMap = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml'
  };

  const docXml = docEntry.toString('utf8');
  const items = [];
  const pMatches = docXml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi);
  for (const pm of pMatches) {
    const pXml = pm[1];
    const texts = [];
    for (const tm of pXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)) {
      texts.push(xmlUnescape(tm[1]));
    }
    const imgs = [];
    for (const im of pXml.matchAll(/\b(?:r:embed|r:id)="([^"]+)"/gi)) {
      const mediaPath = relsMap.get(im[1]);
      if (mediaPath && entries.has(mediaPath)) {
        const ext = path.extname(mediaPath).toLowerCase();
        const mime = mimeMap[ext];
        if (mime) {
          imgs.push(`data:${mime};base64,${entries.get(mediaPath).toString('base64')}`);
        }
      }
    }
    items.push({ text: texts.join(''), images: imgs });
  }

  return parseWordLinesToQuestions(items);
}

function normalizeAnswer(str, tipe = '') {
  if (!str) return '';
  const parts = String(str)
    .split(',')
    .map(s => s.trim().toUpperCase())
    .filter(Boolean);

  if (parts.some(p => p.includes(':'))) {
    return parts
      .sort((a, b) => {
        const na = parseInt(a.split(':')[0], 10) || 0;
        const nb = parseInt(b.split(':')[0], 10) || 0;
        return na - nb;
      })
      .join(',');
  }

  return parts.sort().join(',');
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 25 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function getAuthUser(req) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token || !sessions.has(token)) return null;
  const userId = sessions.get(token);
  const user = db.prepare('SELECT id, username, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama FROM users WHERE id = ?').get(userId);
  return user || null;
}

function recalculateSession(sesiId) {
  const sesi = db.prepare('SELECT * FROM sesi_ujian WHERE id = ?').get(sesiId);
  if (!sesi) return null;
  const soalList = db.prepare('SELECT * FROM soal WHERE jadwal_id = ?').all(sesi.jadwal_id);
  const jawabanList = db.prepare('SELECT * FROM jawaban_siswa WHERE sesi_id = ?').all(sesiId);
  const jawabMap = new Map(jawabanList.map(j => [j.soal_id, j]));

  let benar = 0;
  let salah = 0;
  let totalSkor = 0;
  let maxSkor = 0;

  const updateJawab = db.prepare('UPDATE jawaban_siswa SET skor = ?, is_correct = ? WHERE id = ?');

  for (const q of soalList) {
    maxSkor += Number(q.bobot || 1);
    const j = jawabMap.get(q.id);
    if (j && j.jawaban) {
      const isCorr = normalizeAnswer(j.jawaban, q.tipe) === normalizeAnswer(q.kunci_jawaban, q.tipe) ? 1 : 0;
      const skor = isCorr ? Number(q.bobot || 1) : 0;
      updateJawab.run(skor, isCorr, j.id);
      if (isCorr) benar++;
      else salah++;
      totalSkor += skor;
    } else {
      salah++;
    }
  }

  const nilaiAkhir = maxSkor > 0 ? Math.round((totalSkor / maxSkor) * 10000) / 100 : 0;
  db.prepare('UPDATE sesi_ujian SET nilai_akhir = ?, jumlah_benar = ?, jumlah_salah = ? WHERE id = ?')
    .run(nilaiAkhir, benar, salah, sesiId);

  return { nilaiAkhir, benar, salah, totalSoal: soalList.length };
}

function buildAnalysis(jadwalId) {
  const jadwal = db.prepare(`
    SELECT j.*, m.nama as mapel_nama, m.kode as mapel_kode, m.kkm, u.name as guru_nama
    FROM jadwal_tes j
    LEFT JOIN mapel m ON j.mapel_id = m.id
    LEFT JOIN users u ON j.guru_id = u.id
    WHERE j.id = ?
  `).get(jadwalId);

  if (!jadwal) return null;

  const soalList = db.prepare('SELECT * FROM soal WHERE jadwal_id = ? ORDER BY id ASC').all(jadwalId);
  const sesiList = db.prepare(`
    SELECT s.*, u.name as siswa_nama, u.nip_nis as nis, u.kelas
    FROM sesi_ujian s
    JOIN users u ON s.siswa_id = u.id
    WHERE s.jadwal_id = ? AND s.status = 'selesai'
    ORDER BY s.nilai_akhir DESC, s.waktu_selesai ASC
  `).all(jadwalId);

  const allJawaban = db.prepare(`
    SELECT js.*
    FROM jawaban_siswa js
    JOIN sesi_ujian s ON js.sesi_id = s.id
    WHERE s.jadwal_id = ? AND s.status = 'selesai'
  `).all(jadwalId);

  const answerMatrix = new Map();
  for (const jw of allJawaban) {
    answerMatrix.set(`${jw.sesi_id}_${jw.soal_id}`, jw);
  }

  const rekapSiswa = sesiList.map((s, idx) => {
    const detailJawaban = soalList.map((q, qIdx) => {
      const rec = answerMatrix.get(`${s.id}_${q.id}`);
      return {
        no: qIdx + 1,
        soal_id: q.id,
        jawaban: rec ? rec.jawaban : '-',
        is_correct: rec ? rec.is_correct : 0,
        skor: rec ? rec.skor : 0
      };
    });
    return {
      peringkat: idx + 1,
      sesi_id: s.id,
      siswa_id: s.siswa_id,
      nama: s.siswa_nama,
      nis: s.nis,
      kelas: s.kelas,
      waktu_mulai: s.waktu_mulai,
      waktu_selesai: s.waktu_selesai,
      jumlah_benar: s.jumlah_benar,
      jumlah_salah: s.jumlah_salah,
      nilai_akhir: s.nilai_akhir,
      tuntas: s.nilai_akhir >= (jadwal.kkm || 75),
      jumlah_pelanggaran: s.jumlah_pelanggaran || 0,
      is_locked: s.is_locked || 0,
      alasan_kunci: s.alasan_kunci || '',
      log_pelanggaran: s.log_pelanggaran || '[]',
      detail_jawaban: detailJawaban
    };
  });

  const nSiswa = rekapSiswa.length;
  const scores = rekapSiswa.map(r => r.nilai_akhir);
  const mean = nSiswa > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / nSiswa) * 100) / 100 : 0;
  const maxScore = nSiswa > 0 ? Math.max(...scores) : 0;
  const minScore = nSiswa > 0 ? Math.min(...scores) : 0;
  const variance = nSiswa > 0
    ? scores.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / nSiswa
    : 0;
  const stdDev = Math.round(Math.sqrt(variance) * 100) / 100;
  const jumlahTuntas = rekapSiswa.filter(r => r.tuntas).length;
  const persenTuntas = nSiswa > 0 ? Math.round((jumlahTuntas / nSiswa) * 1000) / 10 : 0;

  const groupSize = nSiswa >= 2 ? Math.max(1, Math.round(nSiswa * 0.33)) : nSiswa;
  const upperGroup = rekapSiswa.slice(0, groupSize);
  const lowerGroup = nSiswa >= 2 ? rekapSiswa.slice(nSiswa - groupSize) : [];

  const analisisButir = soalList.map((q, idx) => {
    let benarTotal = 0;
    let benarAtas = 0;
    let benarBawah = 0;

    let parsedExtra = {};
    try { parsedExtra = JSON.parse(q.extra_data || '{}'); } catch {}

    const opsiCounts = { A: 0, B: 0, C: 0, D: 0, E: 0, KOSONG: 0 };
    const subItemCorrect = {};

    const keyParts = normalizeAnswer(q.kunci_jawaban, q.tipe).split(',').filter(Boolean);
    const keyMap = {};
    for (const kp of keyParts) {
      if (kp.includes(':')) {
        const [kLeft, kRight] = kp.split(':');
        keyMap[kLeft] = kRight;
        subItemCorrect[kLeft] = 0;
      }
    }

    for (const s of rekapSiswa) {
      const rec = answerMatrix.get(`${s.sesi_id}_${q.id}`);
      const ans = rec && rec.jawaban ? rec.jawaban : '';
      const isCorr = rec ? rec.is_correct === 1 : false;

      if (isCorr) benarTotal++;

      if (!ans) {
        opsiCounts.KOSONG++;
      } else {
        const parts = ans.split(',');
        for (const p of parts) {
          if (p.includes(':')) {
            const [l, r] = p.split(':');
            if (keyMap[l] && keyMap[l] === r) {
              subItemCorrect[l] = (subItemCorrect[l] || 0) + 1;
            }
            if (opsiCounts[r] !== undefined) opsiCounts[r]++;
          } else if (opsiCounts[p] !== undefined) {
            opsiCounts[p]++;
          }
        }
      }
    }

    for (const u of upperGroup) {
      const rec = answerMatrix.get(`${u.sesi_id}_${q.id}`);
      if (rec && rec.is_correct === 1) benarAtas++;
    }
    for (const l of lowerGroup) {
      const rec = answerMatrix.get(`${l.sesi_id}_${q.id}`);
      if (rec && rec.is_correct === 1) benarBawah++;
    }

    const P = nSiswa > 0 ? Math.round((benarTotal / nSiswa) * 1000) / 1000 : 0;
    let kategoriP = 'Sedang';
    if (P < 0.30) kategoriP = 'Sukar';
    else if (P > 0.70) kategoriP = 'Mudah';

    const PA = upperGroup.length > 0 ? benarAtas / upperGroup.length : 0;
    const PB = lowerGroup.length > 0 ? benarBawah / lowerGroup.length : 0;
    const D = nSiswa >= 2 ? Math.round((PA - PB) * 1000) / 1000 : 0;

    let kategoriD = 'Cukup';
    if (D >= 0.40) kategoriD = 'Sangat Baik';
    else if (D >= 0.30) kategoriD = 'Baik';
    else if (D >= 0.20) kategoriD = 'Cukup';
    else if (D >= 0) kategoriD = 'Jelek';
    else kategoriD = 'Sangat Jelek (Negatif)';

    let rekomendasi = 'Diterima (Baik)';
    if (D < 0.15) rekomendasi = 'Ditolak / Ganti Soal';
    else if (D < 0.30 || P < 0.15 || P > 0.90) rekomendasi = 'Perlu Revisi';

    const distribusiOpsi = {};
    for (const k of ['A', 'B', 'C', 'D', 'E', 'KOSONG']) {
      distribusiOpsi[k] = {
        count: opsiCounts[k],
        persen: nSiswa > 0 ? Math.round((opsiCounts[k] / nSiswa) * 1000) / 10 : 0
      };
    }

    const distribusiSubItem = {};
    for (const k of Object.keys(subItemCorrect)) {
      distribusiSubItem[k] = {
        kunci: keyMap[k],
        benar: subItemCorrect[k],
        persen: nSiswa > 0 ? Math.round((subItemCorrect[k] / nSiswa) * 1000) / 10 : 0
      };
    }

    return {
      no: idx + 1,
      soal_id: q.id,
      tipe: q.tipe,
      jumlah_opsi: q.jumlah_opsi || 5,
      extra_data: parsedExtra,
      pertanyaan: q.pertanyaan,
      kunci_jawaban: q.kunci_jawaban,
      bobot: q.bobot,
      jumlah_benar: benarTotal,
      jumlah_salah: nSiswa - benarTotal,
      indeks_kesukaran: P,
      kategori_kesukaran: kategoriP,
      daya_pembeda: D,
      kategori_daya_pembeda: kategoriD,
      rekomendasi,
      distribusi_opsi: distribusiOpsi,
      distribusi_sub_item: distribusiSubItem
    };
  });

  return {
    jadwal,
    statistik: {
      jumlah_peserta: nSiswa,
      jumlah_soal: soalList.length,
      rata_rata: mean,
      nilai_tertinggi: maxScore,
      nilai_terendah: minScore,
      standar_deviasi: stdDev,
      jumlah_tuntas: jumlahTuntas,
      persen_tuntas: persenTuntas
    },
    rekap_siswa: rekapSiswa,
    analisis_butir: analisisButir,
    sesi_aktif: db.prepare(`
      SELECT s.*, u.name as siswa_nama, u.nip_nis as nis, u.kelas, u.ruang
      FROM sesi_ujian s
      JOIN users u ON s.siswa_id = u.id
      WHERE s.jadwal_id = ? AND s.status = 'sedang_mengerjakan'
      ORDER BY s.id DESC
    `).all(jadwalId).map(s => {
      let logs = [];
      try { logs = JSON.parse(s.log_pelanggaran || '[]'); } catch { logs = []; }
      return { ...s, log_parsed: logs };
    })
  };
}

function generateSqlBackup() {
  const tables = ['pengaturan', 'users', 'mapel', 'jadwal_tes', 'soal', 'sesi_ujian', 'jawaban_siswa'];
  const lines = [
    '-- ============================================================================',
    '-- SMART CBT DATABASE SQL BACKUP',
    `-- Generated at: ${new Date().toISOString()}`,
    '-- ============================================================================',
    'PRAGMA foreign_keys = OFF;',
    'BEGIN TRANSACTION;',
    ''
  ];

  for (const tbl of tables) {
    lines.push(`-- Table: ${tbl}`);
    lines.push(`DELETE FROM ${tbl};`);
    const rows = db.prepare(`SELECT * FROM ${tbl}`).all();
    for (const row of rows) {
      const cols = Object.keys(row);
      const vals = cols.map(c => {
        const v = row[c];
        if (v === null || v === undefined) return 'NULL';
        if (typeof v === 'number') return String(v);
        return `'${String(v).replace(/'/g, "''")}'`;
      });
      lines.push(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${vals.join(', ')});`);
    }
    lines.push('');
  }

  lines.push('COMMIT;');
  lines.push('PRAGMA foreign_keys = ON;');
  return lines.join('\n');
}

function generateJsonBackup() {
  const tables = ['pengaturan', 'users', 'mapel', 'jadwal_tes', 'soal', 'sesi_ujian', 'jawaban_siswa'];
  const data = {};
  for (const tbl of tables) {
    data[tbl] = db.prepare(`SELECT * FROM ${tbl}`).all();
  }
  return {
    app: 'Smart CBT Enterprise',
    version: '1.3.0',
    exported_at: new Date().toISOString(),
    tables: data
  };
}

function restoreFromJson(backupObj) {
  if (!backupObj || !backupObj.tables) {
    throw new Error('Format file backup JSON tidak valid.');
  }
  const tables = ['pengaturan', 'users', 'mapel', 'jadwal_tes', 'soal', 'sesi_ujian', 'jawaban_siswa'];
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN TRANSACTION;');
  try {
    for (const tbl of [...tables].reverse()) {
      if (backupObj.tables[tbl]) {
        db.exec(`DELETE FROM ${tbl};`);
      }
    }
    for (const tbl of tables) {
      const rows = backupObj.tables[tbl] || [];
      for (const row of rows) {
        const cols = Object.keys(row);
        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`);
        stmt.run(...cols.map(c => row[c]));
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

initDatabase();

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    if (!pathname.startsWith('/api/')) {
      let filePath = pathname === '/' ? '/index.html' : pathname;
      const fullPath = path.join(__dirname, 'public', filePath);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        const mimeTypes = {
          '.html': 'text/html; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.js': 'application/javascript; charset=utf-8',
          '.json': 'application/json; charset=utf-8',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.ico': 'image/x-icon'
        };
        res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
        fs.createReadStream(fullPath).pipe(res);
        return;
      }
      const indexHtml = path.join(__dirname, 'public', 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(indexHtml).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    // Publicly readable pengaturan so login page & cards always have institution config
    if (pathname === '/api/pengaturan' && method === 'GET') {
      const cfg = db.prepare('SELECT * FROM pengaturan WHERE id = 1').get();
      return sendJson(res, 200, { pengaturan: cfg, defaults: { logo_kiri: DEFAULT_LOGO_KIRI, logo_kanan: DEFAULT_LOGO_KANAN } });
    }

    if (pathname === '/api/login' && method === 'POST') {
      const { username, password, role } = await parseBody(req);
      const user = db.prepare('SELECT * FROM users WHERE username = ? AND password = ?').get(
        (username || '').trim(),
        (password || '').trim()
      );
      if (!user) {
        return sendJson(res, 401, { error: 'Username atau password salah!' });
      }
      if (role && user.role !== role) {
        return sendJson(res, 403, { error: `Akun ini terdaftar sebagai "${user.role.toUpperCase()}", bukan "${role.toUpperCase()}". Silakan pilih tab role yang sesuai.` });
      }
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, user.id);
      return sendJson(res, 200, {
        token,
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          role: user.role,
          nip_nis: user.nip_nis,
          jenis_kelamin: user.jenis_kelamin,
          kelas: user.kelas,
          ruang: user.ruang,
          mapel_utama: user.mapel_utama
        }
      });
    }

    if (pathname === '/api/demo-accounts' && method === 'GET') {
      const accounts = db.prepare('SELECT username, password, name, role, kelas, mapel_utama FROM users ORDER BY role, id LIMIT 15').all();
      return sendJson(res, 200, { accounts });
    }

    const currentUser = getAuthUser(req);
    if (!currentUser) {
      return sendJson(res, 401, { error: 'Sesi telah berakhir. Silakan login kembali.' });
    }

    if (pathname === '/api/me' && method === 'GET') {
      return sendJson(res, 200, { user: currentUser });
    }

    if (pathname === '/api/logout' && method === 'POST') {
      const authHeader = req.headers['authorization'] || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      sessions.delete(token);
      return sendJson(res, 200, { message: 'Logged out' });
    }

    // UPDATE PENGATURAN
    if (pathname === '/api/pengaturan' && method === 'PUT') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const {
        nama_sekolah,
        nama_tes,
        alamat_sekretariat,
        ketua_nama,
        ketua_nip,
        tahun_ajaran,
        semester,
        kota_tanggal,
        logo_kiri,
        logo_kanan,
        anti_cheat_aktif,
        force_fullscreen,
        block_tab_switch,
        max_violations,
        block_copy_paste,
        block_shortcuts,
        watermark_aktif,
        auto_lock_action
      } = await parseBody(req);

      db.prepare(`
        UPDATE pengaturan
        SET nama_sekolah = ?,
            nama_tes = ?,
            alamat_sekretariat = ?,
            ketua_nama = ?,
            ketua_nip = ?,
            tahun_ajaran = ?,
            semester = ?,
            kota_tanggal = ?,
            logo_kiri = ?,
            logo_kanan = ?,
            anti_cheat_aktif = ?,
            force_fullscreen = ?,
            block_tab_switch = ?,
            max_violations = ?,
            block_copy_paste = ?,
            block_shortcuts = ?,
            watermark_aktif = ?,
            auto_lock_action = ?
        WHERE id = 1
      `).run(
        (nama_sekolah || 'SMA NEGERI 1 NUSANTARA').trim(),
        (nama_tes || 'PENILAIAN TENGAH SEMESTER (PTS) BERBASIS KOMPUTER').trim(),
        (alamat_sekretariat || '').trim(),
        (ketua_nama || '').trim(),
        (ketua_nip || '').trim(),
        (tahun_ajaran || '2026/2027').trim(),
        (semester || 'Ganjil').trim(),
        (kota_tanggal || '').trim(),
        logo_kiri || DEFAULT_LOGO_KIRI,
        logo_kanan || DEFAULT_LOGO_KANAN,
        anti_cheat_aktif !== undefined ? (anti_cheat_aktif ? 1 : 0) : 1,
        force_fullscreen !== undefined ? (force_fullscreen ? 1 : 0) : 1,
        block_tab_switch !== undefined ? (block_tab_switch ? 1 : 0) : 1,
        Number(max_violations || 3),
        block_copy_paste !== undefined ? (block_copy_paste ? 1 : 0) : 1,
        block_shortcuts !== undefined ? (block_shortcuts ? 1 : 0) : 1,
        watermark_aktif !== undefined ? (watermark_aktif ? 1 : 0) : 1,
        auto_lock_action || 'kunci'
      );

      const updated = db.prepare('SELECT * FROM pengaturan WHERE id = 1').get();
      return sendJson(res, 200, { message: 'Pengaturan instansi & keamanan anti-cheat berhasil disimpan!', pengaturan: updated });
    }

    if (pathname === '/api/dashboard' && method === 'GET') {
      const totalGuru = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'guru'").get().c;
      const totalSiswa = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'siswa'").get().c;
      const totalMapel = db.prepare("SELECT COUNT(*) as c FROM mapel").get().c;
      const totalJadwal = db.prepare("SELECT COUNT(*) as c FROM jadwal_tes").get().c;
      const totalSoal = db.prepare("SELECT COUNT(*) as c FROM soal").get().c;
      const totalSesiSelesai = db.prepare("SELECT COUNT(*) as c FROM sesi_ujian WHERE status = 'selesai'").get().c;

      const recentSessions = db.prepare(`
        SELECT s.*, u.name as siswa_nama, u.kelas, j.nama_ujian, m.nama as mapel_nama
        FROM sesi_ujian s
        JOIN users u ON s.siswa_id = u.id
        JOIN jadwal_tes j ON s.jadwal_id = j.id
        JOIN mapel m ON j.mapel_id = m.id
        ORDER BY s.id DESC LIMIT 8
      `).all();

      return sendJson(res, 200, {
        stats: { totalGuru, totalSiswa, totalMapel, totalJadwal, totalSoal, totalSesiSelesai },
        recentSessions
      });
    }

    // USERS CRUD
    if (pathname === '/api/users' && method === 'GET') {
      const roleFilter = parsedUrl.searchParams.get('role');
      const rows = roleFilter
        ? db.prepare('SELECT id, username, password, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama, created_at FROM users WHERE role = ? ORDER BY id DESC').all(roleFilter)
        : db.prepare('SELECT id, username, password, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama, created_at FROM users ORDER BY id DESC').all();
      return sendJson(res, 200, { users: rows });
    }

    if (pathname === '/api/users' && method === 'POST') {
      if (currentUser.role !== 'admin') return sendJson(res, 403, { error: 'Hanya Admin yang dapat menambah data user.' });
      const { username, password, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama } = await parseBody(req);
      if (!username || !password || !name || !role) {
        return sendJson(res, 400, { error: 'Username, password, nama, dan role wajib diisi.' });
      }
      try {
        const result = db.prepare(`
          INSERT INTO users (username, password, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          username.trim(),
          password.trim(),
          name.trim(),
          role,
          nip_nis || '',
          jenis_kelamin || 'L',
          kelas || '',
          ruang || 'Lab Komputer 1',
          mapel_utama || ''
        );
        return sendJson(res, 201, { id: result.lastInsertRowid, message: 'User berhasil ditambahkan.' });
      } catch (e) {
        return sendJson(res, 400, { error: 'Username sudah digunakan, silakan pilih username lain.' });
      }
    }

    if (pathname.startsWith('/api/users/') && method === 'PUT') {
      if (currentUser.role !== 'admin') return sendJson(res, 403, { error: 'Hanya Admin yang dapat mengubah data user.' });
      const id = Number(pathname.split('/').pop());
      const { username, password, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama } = await parseBody(req);
      db.prepare(`
        UPDATE users SET username = ?, password = ?, name = ?, role = ?, nip_nis = ?, jenis_kelamin = ?, kelas = ?, ruang = ?, mapel_utama = ?
        WHERE id = ?
      `).run(
        username.trim(),
        password.trim(),
        name.trim(),
        role,
        nip_nis || '',
        jenis_kelamin || 'L',
        kelas || '',
        ruang || 'Lab Komputer 1',
        mapel_utama || '',
        id
      );
      return sendJson(res, 200, { message: 'Data user berhasil diperbarui.' });
    }

    if (pathname.startsWith('/api/users/') && method === 'DELETE') {
      if (currentUser.role !== 'admin') return sendJson(res, 403, { error: 'Hanya Admin yang dapat menghapus user.' });
      const id = Number(pathname.split('/').pop());
      if (id === currentUser.id) return sendJson(res, 400, { error: 'Tidak dapat menghapus akun sendiri.' });
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
      return sendJson(res, 200, { message: 'User berhasil dihapus.' });
    }

    // DYNAMIC EXCEL (.XLSX) EXPORT FOR DATA SISWA
    if (pathname === '/api/siswa/export-xlsx' && method === 'POST') {
      const payload = await parseBody(req);
      const xlsxBuf = generateDynamicXlsxBuffer({
        title: payload.title || 'DATA PESERTA UJIAN CBT',
        subtitle: payload.subtitle || '',
        sheetName: payload.sheetName || 'Data Siswa',
        columns: payload.columns || [],
        rows: payload.rows || [],
        includeSignature: Boolean(payload.includeSignature),
        kotaTanggal: payload.kotaTanggal || '',
        kepalaSekolah: payload.kepalaSekolah || ''
      });
      const filename = (payload.filename || 'Data_Siswa_CBT.xlsx').replace(/[^a-zA-Z0-9._-]/g, '_');
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': xlsxBuf.length
      });
      res.end(xlsxBuf);
      return;
    }

    // BULK IMPORT DATA SISWA
    if (pathname === '/api/siswa/import' && method === 'POST') {
      if (currentUser.role !== 'admin') return sendJson(res, 403, { error: 'Hanya Admin yang dapat mengimpor data siswa.' });
      const { siswa } = await parseBody(req);
      if (!Array.isArray(siswa) || siswa.length === 0) {
        return sendJson(res, 400, { error: 'Data siswa kosong atau tidak valid.' });
      }
      const stmt = db.prepare(`
        INSERT INTO users (username, password, name, role, nip_nis, jenis_kelamin, kelas, ruang, mapel_utama)
        VALUES (?, ?, ?, 'siswa', ?, ?, ?, ?, '')
        ON CONFLICT(username) DO UPDATE SET
          password = excluded.password,
          name = excluded.name,
          nip_nis = excluded.nip_nis,
          jenis_kelamin = excluded.jenis_kelamin,
          kelas = excluded.kelas,
          ruang = excluded.ruang
      `);
      let importedCount = 0;
      db.exec('BEGIN TRANSACTION;');
      try {
        for (const s of siswa) {
          if (!s.name || !s.username) continue;
          stmt.run(
            String(s.username).trim(),
            String(s.password || 'siswa123').trim(),
            String(s.name).trim(),
            String(s.nip_nis || '').trim(),
            String(s.jenis_kelamin || 'L').trim().toUpperCase(),
            String(s.kelas || 'XII IPA 1').trim(),
            String(s.ruang || 'Lab Komputer 1').trim()
          );
          importedCount++;
        }
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
      return sendJson(res, 200, { message: `Berhasil mengimpor/memperbarui ${importedCount} data siswa!` });
    }

    // MAPEL CRUD
    if (pathname === '/api/mapel' && method === 'GET') {
      const rows = db.prepare(`
        SELECT m.*, u.name as guru_nama
        FROM mapel m
        LEFT JOIN users u ON m.guru_id = u.id
        ORDER BY m.id DESC
      `).all();
      return sendJson(res, 200, { mapel: rows });
    }

    if (pathname === '/api/mapel' && method === 'POST') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const { kode, nama, guru_id, kkm, deskripsi } = await parseBody(req);
      if (!kode || !nama) return sendJson(res, 400, { error: 'Kode dan Nama Mapel wajib diisi.' });
      try {
        const resInsert = db.prepare(`
          INSERT INTO mapel (kode, nama, guru_id, kkm, deskripsi)
          VALUES (?, ?, ?, ?, ?)
        `).run(kode.trim().toUpperCase(), nama.trim(), guru_id || null, Number(kkm || 75), deskripsi || '');
        return sendJson(res, 201, { id: resInsert.lastInsertRowid, message: 'Mata pelajaran berhasil ditambahkan.' });
      } catch (e) {
        return sendJson(res, 400, { error: 'Kode Mapel sudah terdaftar.' });
      }
    }

    if (pathname.startsWith('/api/mapel/') && method === 'PUT') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const id = Number(pathname.split('/').pop());
      const { kode, nama, guru_id, kkm, deskripsi } = await parseBody(req);
      db.prepare(`
        UPDATE mapel SET kode = ?, nama = ?, guru_id = ?, kkm = ?, deskripsi = ?
        WHERE id = ?
      `).run(kode.trim().toUpperCase(), nama.trim(), guru_id || null, Number(kkm || 75), deskripsi || '', id);
      return sendJson(res, 200, { message: 'Mata pelajaran berhasil diperbarui.' });
    }

    if (pathname.startsWith('/api/mapel/') && method === 'DELETE') {
      if (currentUser.role !== 'admin') return sendJson(res, 403, { error: 'Hanya Admin yang dapat menghapus Mapel.' });
      const id = Number(pathname.split('/').pop());
      db.prepare('DELETE FROM mapel WHERE id = ?').run(id);
      return sendJson(res, 200, { message: 'Mata pelajaran berhasil dihapus.' });
    }

    // JADWAL TES CRUD
    if (pathname === '/api/jadwal' && method === 'GET') {
      const rows = db.prepare(`
        SELECT j.*, m.nama as mapel_nama, m.kode as mapel_kode, m.kkm, u.name as guru_nama,
          (SELECT COUNT(*) FROM soal s WHERE s.jadwal_id = j.id) as jumlah_soal,
          (SELECT COUNT(*) FROM sesi_ujian su WHERE su.jadwal_id = j.id AND su.status = 'selesai') as jumlah_peserta
        FROM jadwal_tes j
        LEFT JOIN mapel m ON j.mapel_id = m.id
        LEFT JOIN users u ON j.guru_id = u.id
        ORDER BY j.id DESC
      `).all();
      return sendJson(res, 200, { jadwal: rows });
    }

    if (pathname === '/api/jadwal' && method === 'POST') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const { nama_ujian, mapel_id, guru_id, kelas_target, tanggal_mulai, tanggal_selesai, durasi_menit, jumlah_opsi, token, acak_soal, status } = await parseBody(req);
      if (!nama_ujian || !mapel_id) return sendJson(res, 400, { error: 'Nama ujian dan Mapel wajib diisi.' });
      const finalToken = (token || crypto.randomBytes(3).toString('hex').toUpperCase()).trim().toUpperCase();
      const r = db.prepare(`
        INSERT INTO jadwal_tes (nama_ujian, mapel_id, guru_id, kelas_target, tanggal_mulai, tanggal_selesai, durasi_menit, jumlah_opsi, token, acak_soal, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        nama_ujian.trim(),
        Number(mapel_id),
        guru_id ? Number(guru_id) : currentUser.id,
        kelas_target || 'Semua',
        tanggal_mulai || '2026-10-05T07:00',
        tanggal_selesai || '2026-12-31T23:59',
        Number(durasi_menit || 60),
        Number(jumlah_opsi || 5),
        finalToken,
        acak_soal ? 1 : 0,
        status || 'aktif'
      );
      return sendJson(res, 201, { id: r.lastInsertRowid, message: 'Jadwal tes berhasil dibuat.' });
    }

    if (pathname.startsWith('/api/jadwal/') && method === 'PUT') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const id = Number(pathname.split('/').pop());
      const { nama_ujian, mapel_id, guru_id, kelas_target, tanggal_mulai, tanggal_selesai, durasi_menit, jumlah_opsi, token, acak_soal, status } = await parseBody(req);
      db.prepare(`
        UPDATE jadwal_tes
        SET nama_ujian = ?, mapel_id = ?, guru_id = ?, kelas_target = ?, tanggal_mulai = ?, tanggal_selesai = ?, durasi_menit = ?, jumlah_opsi = ?, token = ?, acak_soal = ?, status = ?
        WHERE id = ?
      `).run(
        nama_ujian.trim(),
        Number(mapel_id),
        guru_id ? Number(guru_id) : null,
        kelas_target || 'Semua',
        tanggal_mulai,
        tanggal_selesai,
        Number(durasi_menit || 60),
        Number(jumlah_opsi || 5),
        (token || 'CBT123').trim().toUpperCase(),
        acak_soal ? 1 : 0,
        status || 'aktif',
        id
      );
      return sendJson(res, 200, { message: 'Jadwal tes berhasil diperbarui.' });
    }

    if (pathname.startsWith('/api/jadwal/') && method === 'DELETE') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const id = Number(pathname.split('/').pop());
      db.prepare('DELETE FROM jadwal_tes WHERE id = ?').run(id);
      return sendJson(res, 200, { message: 'Jadwal tes berhasil dihapus.' });
    }

    // SOAL CRUD
    if (pathname === '/api/soal' && method === 'GET') {
      const jadwalId = Number(parsedUrl.searchParams.get('jadwal_id'));
      const rows = jadwalId
        ? db.prepare('SELECT * FROM soal WHERE jadwal_id = ? ORDER BY id ASC').all(jadwalId)
        : db.prepare('SELECT * FROM soal ORDER BY id DESC').all();
      const enriched = rows.map(r => {
        let extra = {};
        try { extra = JSON.parse(r.extra_data || '{}'); } catch {}
        return { ...r, extra_parsed: extra };
      });
      return sendJson(res, 200, { soal: enriched });
    }

    if (pathname === '/api/soal' && method === 'POST') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const { jadwal_id, tipe, jumlah_opsi, pertanyaan, gambar, opsi_a, opsi_b, opsi_c, opsi_d, opsi_e, extra_data, kunci_jawaban, bobot, pembahasan } = await parseBody(req);
      if (!jadwal_id || !pertanyaan || !kunci_jawaban) {
        return sendJson(res, 400, { error: 'Jadwal, pertanyaan, dan kunci jawaban wajib diisi.' });
      }
      const extraStr = typeof extra_data === 'object' ? JSON.stringify(extra_data) : (extra_data || '{}');
      const r = db.prepare(`
        INSERT INTO soal (jadwal_id, tipe, jumlah_opsi, pertanyaan, gambar, opsi_a, opsi_b, opsi_c, opsi_d, opsi_e, extra_data, kunci_jawaban, bobot, pembahasan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        Number(jadwal_id),
        tipe || 'pg',
        Number(jumlah_opsi || 5),
        pertanyaan,
        (gambar || '').trim(),
        opsi_a || '',
        opsi_b || '',
        opsi_c || '',
        opsi_d || '',
        opsi_e || '',
        extraStr,
        normalizeAnswer(kunci_jawaban, tipe),
        Number(bobot || 10),
        pembahasan || ''
      );
      return sendJson(res, 201, { id: r.lastInsertRowid, message: 'Butir soal berhasil ditambahkan.' });
    }

    if (pathname.startsWith('/api/soal/') && method === 'PUT') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const id = Number(pathname.split('/').pop());
      const { tipe, jumlah_opsi, pertanyaan, gambar, opsi_a, opsi_b, opsi_c, opsi_d, opsi_e, extra_data, kunci_jawaban, bobot, pembahasan } = await parseBody(req);
      const existing = db.prepare('SELECT jadwal_id FROM soal WHERE id = ?').get(id);
      const extraStr = typeof extra_data === 'object' ? JSON.stringify(extra_data) : (extra_data || '{}');
      db.prepare(`
        UPDATE soal
        SET tipe = ?, jumlah_opsi = ?, pertanyaan = ?, gambar = ?, opsi_a = ?, opsi_b = ?, opsi_c = ?, opsi_d = ?, opsi_e = ?, extra_data = ?, kunci_jawaban = ?, bobot = ?, pembahasan = ?
        WHERE id = ?
      `).run(
        tipe || 'pg',
        Number(jumlah_opsi || 5),
        pertanyaan,
        (gambar || '').trim(),
        opsi_a || '',
        opsi_b || '',
        opsi_c || '',
        opsi_d || '',
        opsi_e || '',
        extraStr,
        normalizeAnswer(kunci_jawaban, tipe),
        Number(bobot || 10),
        pembahasan || '',
        id
      );
      if (existing) {
        const sessionsToUpdate = db.prepare('SELECT id FROM sesi_ujian WHERE jadwal_id = ?').all(existing.jadwal_id);
        for (const s of sessionsToUpdate) recalculateSession(s.id);
      }
      return sendJson(res, 200, { message: 'Butir soal berhasil diperbarui.' });
    }

    if (pathname.startsWith('/api/soal/') && method === 'DELETE') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const id = Number(pathname.split('/').pop());
      db.prepare('DELETE FROM soal WHERE id = ?').run(id);
      return sendJson(res, 200, { message: 'Butir soal berhasil dihapus.' });
    }

    // TEMPLATE & EXPORT/IMPORT MS WORD (.DOCX) UNTUK BANK SOAL
    if (pathname === '/api/soal/template-word' && method === 'GET') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const cfg = db.prepare('SELECT * FROM pengaturan WHERE id = 1').get() || {};
      const docxBuf = generateWordDocxBuffer({
        title: `TEMPLATE BANK SOAL MS WORD - ${cfg.nama_sekolah || 'SMARTCBT'}`,
        subtitle: 'Mendukung PG, PG Kompleks, Menjodohkan, B-S Bertingkat (3 Pernyataan), & Stimulus Gambar',
        paragraphs: buildWordTemplateParagraphs()
      });
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': 'attachment; filename="Template_Soal_SmartCBT.docx"',
        'Content-Length': docxBuf.length
      });
      res.end(docxBuf);
      return;
    }

    if (pathname === '/api/soal/export-word' && method === 'GET') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const jadwalId = Number(parsedUrl.searchParams.get('jadwal_id'));
      if (!jadwalId) return sendJson(res, 400, { error: 'Parameter jadwal_id wajib diisi.' });
      const jadwal = db.prepare('SELECT * FROM jadwal_tes WHERE id = ?').get(jadwalId);
      if (!jadwal) return sendJson(res, 404, { error: 'Jadwal tidak ditemukan.' });
      const rows = db.prepare('SELECT * FROM soal WHERE jadwal_id = ? ORDER BY id ASC').all(jadwalId);
      const paragraphs = [];
      rows.forEach((q, idx) => {
        let extra = {};
        try { extra = JSON.parse(q.extra_data || '{}'); } catch {}
        paragraphs.push(`=== SOAL ===`);
        paragraphs.push(`TIPE: ${q.tipe.toUpperCase()}`);
        if (extra.stimulus) paragraphs.push(`PERNYATAAN: ${extra.stimulus}`);
        if (q.gambar) paragraphs.push(`GAMBAR: ${q.gambar.startsWith('data:') ? '(Lampiran gambar tersimpan di sistem)' : q.gambar}`);
        paragraphs.push(`SOAL: ${q.pertanyaan}`);
        if (q.tipe === 'menjodohkan' && Array.isArray(extra.premis)) {
          extra.premis.forEach((pr, i) => {
            const letter = String.fromCharCode(65 + i);
            const ps = (extra.pasangan && extra.pasangan[i]) || '';
            paragraphs.push(`${i + 1}: ${pr} | ${letter}: ${ps}`);
          });
        } else if (q.tipe === 'bs_3' && extra.mode === 'pernyataan' && Array.isArray(extra.pernyataan)) {
          extra.pernyataan.forEach((st, i) => {
            paragraphs.push(`P${i + 1}: ${st}`);
          });
        } else {
          ['A', 'B', 'C', 'D', 'E'].slice(0, q.jumlah_opsi || 5).forEach(l => {
            const val = q['opsi_' + l.toLowerCase()];
            if (val) paragraphs.push(`${l}: ${val}`);
          });
        }
        paragraphs.push(`KUNCI: ${q.kunci_jawaban}`);
        paragraphs.push(`BOBOT: ${q.bobot}`);
        if (q.pembahasan) paragraphs.push(`PEMBAHASAN: ${q.pembahasan}`);
        if (idx < rows.length - 1) paragraphs.push('');
      });

      const docxBuf = generateWordDocxBuffer({
        title: `BANK SOAL: ${jadwal.nama_ujian}`,
        subtitle: `Total ${rows.length} Butir Soal`,
        paragraphs: paragraphs.length > 0 ? paragraphs : ['Belum ada soal pada jadwal ini.']
      });
      const safeName = (jadwal.nama_ujian || 'Bank_Soal').replace(/[^a-zA-Z0-9._-]/g, '_');
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="Bank_Soal_${safeName}.docx"`,
        'Content-Length': docxBuf.length
      });
      res.end(docxBuf);
      return;
    }

    if (pathname === '/api/soal/import-word' && method === 'POST') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const { jadwal_id, fileBase64, text } = await parseBody(req);
      if (!jadwal_id) return sendJson(res, 400, { error: 'Jadwal ujian tujuan wajib dipilih.' });

      let questions = [];
      if (fileBase64) {
        const cleanB64 = String(fileBase64).replace(/^data:[^;]+;base64,/, '');
        const buf = Buffer.from(cleanB64, 'base64');
        questions = parseDocxQuestions(buf);
      } else if (text) {
        const items = String(text).split(/\r?\n/).map(line => ({ text: line, images: [] }));
        questions = parseWordLinesToQuestions(items);
      } else {
        return sendJson(res, 400, { error: 'Silakan unggah file .docx atau tempel teks template Word.' });
      }

      if (questions.length === 0) {
        return sendJson(res, 400, { error: 'Tidak ditemukan blok soal valid (pastikan diawali baris === SOAL ===, SOAL:, dan KUNCI:).' });
      }

      const stmt = db.prepare(`
        INSERT INTO soal (jadwal_id, tipe, jumlah_opsi, pertanyaan, gambar, opsi_a, opsi_b, opsi_c, opsi_d, opsi_e, extra_data, kunci_jawaban, bobot, pembahasan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      db.exec('BEGIN TRANSACTION;');
      try {
        for (const q of questions) {
          stmt.run(
            Number(jadwal_id),
            q.tipe,
            q.jumlah_opsi,
            q.pertanyaan,
            q.gambar || '',
            q.opsi_a || '',
            q.opsi_b || '',
            q.opsi_c || '',
            q.opsi_d || '',
            q.opsi_e || '',
            JSON.stringify(q.extra_data || {}),
            q.kunci_jawaban,
            Number(q.bobot || 10),
            q.pembahasan || ''
          );
        }
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
      return sendJson(res, 200, {
        importedCount: questions.length,
        message: `Berhasil mengimpor ${questions.length} butir soal dari MS Word!`
      });
    }

    // SISWA EXAM PORTAL ENDPOINTS
    if (pathname === '/api/ujian/tersedia' && method === 'GET') {
      const jadwalRows = db.prepare(`
        SELECT j.*, m.nama as mapel_nama, m.kode as mapel_kode, m.kkm, u.name as guru_nama,
          (SELECT COUNT(*) FROM soal s WHERE s.jadwal_id = j.id) as jumlah_soal
        FROM jadwal_tes j
        LEFT JOIN mapel m ON j.mapel_id = m.id
        LEFT JOIN users u ON j.guru_id = u.id
        WHERE j.status = 'aktif'
        ORDER BY j.id DESC
      `).all();

      const filtered = jadwalRows.filter(j => {
        if (!currentUser.kelas || j.kelas_target === 'Semua') return true;
        return j.kelas_target.toLowerCase() === currentUser.kelas.toLowerCase();
      });

      const enriched = filtered.map(j => {
        const sesi = db.prepare('SELECT * FROM sesi_ujian WHERE jadwal_id = ? AND siswa_id = ? ORDER BY id DESC LIMIT 1').get(j.id, currentUser.id);
        return {
          ...j,
          sesi_status: sesi ? sesi.status : 'belum_mulai',
          nilai_akhir: sesi ? sesi.nilai_akhir : null,
          waktu_selesai: sesi ? sesi.waktu_selesai : null,
          sesi_id: sesi ? sesi.id : null
        };
      });

      return sendJson(res, 200, { ujian: enriched });
    }

    if (pathname === '/api/ujian/mulai' && method === 'POST') {
      const { jadwal_id, token } = await parseBody(req);
      const jadwal = db.prepare(`
        SELECT j.*, m.nama as mapel_nama, m.kode as mapel_kode
        FROM jadwal_tes j
        LEFT JOIN mapel m ON j.mapel_id = m.id
        WHERE j.id = ?
      `).get(Number(jadwal_id));

      if (!jadwal) return sendJson(res, 404, { error: 'Jadwal ujian tidak ditemukan.' });

      let sesi = db.prepare('SELECT * FROM sesi_ujian WHERE jadwal_id = ? AND siswa_id = ? ORDER BY id DESC LIMIT 1').get(jadwal.id, currentUser.id);

      if (sesi && sesi.status === 'selesai') {
        return sendJson(res, 400, { error: 'Anda sudah menyelesaikan ujian ini.' });
      }

      if (!sesi) {
        if ((token || '').trim().toUpperCase() !== jadwal.token.toUpperCase()) {
          return sendJson(res, 400, { error: 'Token ujian tidak sesuai! Hubungi pengawas/guru untuk token yang benar.' });
        }
        const allSoalIds = db.prepare('SELECT id FROM soal WHERE jadwal_id = ? ORDER BY id ASC').all(jadwal.id).map(r => r.id);
        if (allSoalIds.length === 0) {
          return sendJson(res, 400, { error: 'Belum ada soal pada jadwal ujian ini.' });
        }
        if (jadwal.acak_soal) {
          for (let i = allSoalIds.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [allSoalIds[i], allSoalIds[j]] = [allSoalIds[j], allSoalIds[i]];
          }
        }
        const nowIso = new Date().toISOString();
        const r = db.prepare(`
          INSERT INTO sesi_ujian (jadwal_id, siswa_id, waktu_mulai, status, urutan_soal)
          VALUES (?, ?, ?, 'sedang_mengerjakan', ?)
        `).run(jadwal.id, currentUser.id, nowIso, JSON.stringify(allSoalIds));
        sesi = db.prepare('SELECT * FROM sesi_ujian WHERE id = ?').get(r.lastInsertRowid);
      }

      const soalRows = db.prepare('SELECT id, jadwal_id, tipe, jumlah_opsi, pertanyaan, gambar, opsi_a, opsi_b, opsi_c, opsi_d, opsi_e, extra_data, bobot FROM soal WHERE jadwal_id = ?').all(jadwal.id).map(r => {
        let extra = {};
        try { extra = JSON.parse(r.extra_data || '{}'); } catch {}
        return { ...r, extra_parsed: extra };
      });
      const soalMap = new Map(soalRows.map(s => [s.id, s]));
      let orderedIds = [];
      try {
        orderedIds = JSON.parse(sesi.urutan_soal || '[]');
      } catch {
        orderedIds = soalRows.map(s => s.id);
      }
      const orderedSoal = orderedIds.map(id => soalMap.get(id)).filter(Boolean);
      for (const s of soalRows) {
        if (!orderedIds.includes(s.id)) orderedSoal.push(s);
      }

      const savedAnswers = db.prepare('SELECT soal_id, jawaban, ragu_ragu FROM jawaban_siswa WHERE sesi_id = ?').all(sesi.id);
      const cfg = db.prepare('SELECT * FROM pengaturan WHERE id = 1').get() || {};

      return sendJson(res, 200, {
        jadwal: {
          id: jadwal.id,
          nama_ujian: jadwal.nama_ujian,
          mapel_nama: jadwal.mapel_nama,
          durasi_menit: jadwal.durasi_menit,
          jumlah_opsi: jadwal.jumlah_opsi
        },
        sesi,
        soal: orderedSoal,
        jawaban: savedAnswers,
        pengaturan: cfg
      });
    }

    if (pathname === '/api/ujian/jawab' && method === 'POST') {
      const { sesi_id, soal_id, jawaban, ragu_ragu } = await parseBody(req);
      const sesi = db.prepare('SELECT * FROM sesi_ujian WHERE id = ? AND siswa_id = ?').get(Number(sesi_id), currentUser.id);
      if (!sesi || sesi.status === 'selesai') {
        return sendJson(res, 400, { error: 'Sesi ujian sudah berakhir.' });
      }
      if (sesi.is_locked) {
        return sendJson(res, 403, { error: 'Sesi ujian Anda telah dibekukan karena melanggar aturan Anti-Cheat. Silakan hubungi Pengawas Ruang untuk membuka kunci.' });
      }
      const soal = db.prepare('SELECT * FROM soal WHERE id = ?').get(Number(soal_id));
      if (!soal) return sendJson(res, 404, { error: 'Soal tidak ditemukan.' });

      const normAns = normalizeAnswer(jawaban, soal.tipe);
      const isCorr = normAns && normAns === normalizeAnswer(soal.kunci_jawaban, soal.tipe) ? 1 : 0;
      const skor = isCorr ? Number(soal.bobot || 10) : 0;

      db.prepare(`
        INSERT INTO jawaban_siswa (sesi_id, soal_id, jawaban, ragu_ragu, skor, is_correct)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(sesi_id, soal_id) DO UPDATE SET
          jawaban = excluded.jawaban,
          ragu_ragu = excluded.ragu_ragu,
          skor = excluded.skor,
          is_correct = excluded.is_correct
      `).run(sesi.id, soal.id, normAns, ragu_ragu ? 1 : 0, skor, isCorr);

      return sendJson(res, 200, { saved: true });
    }

    // CATAT PELANGGARAN ANTI-CHEAT SISWA
    if (pathname === '/api/ujian/pelanggaran' && method === 'POST') {
      const { sesi_id, jenis, detail } = await parseBody(req);
      const sesi = db.prepare('SELECT * FROM sesi_ujian WHERE id = ? AND siswa_id = ?').get(Number(sesi_id), currentUser.id);
      if (!sesi) return sendJson(res, 404, { error: 'Sesi ujian tidak ditemukan.' });
      if (sesi.status === 'selesai') return sendJson(res, 400, { error: 'Sesi ujian sudah selesai.' });

      const cfg = db.prepare('SELECT * FROM pengaturan WHERE id = 1').get() || {};
      const maxViolations = Number(cfg.max_violations || 3);
      const autoLock = (cfg.auto_lock_action || 'kunci') === 'kunci';

      let logs = [];
      try { logs = JSON.parse(sesi.log_pelanggaran || '[]'); } catch { logs = []; }
      const newIncident = {
        waktu: new Date().toISOString(),
        jenis: jenis || 'Pindah Tab / Keluar Layar Penuh',
        detail: detail || 'Terdeteksi meninggalkan fokus ujian'
      };
      logs.push(newIncident);

      const newCount = (sesi.jumlah_pelanggaran || 0) + 1;
      let isLocked = sesi.is_locked || 0;
      let alasanKunci = sesi.alasan_kunci || '';

      if (newCount >= maxViolations && autoLock) {
        isLocked = 1;
        alasanKunci = `Batas toleransi pelanggaran terlampaui (${newCount}/${maxViolations}): ${newIncident.jenis}`;
      }

      db.prepare(`
        UPDATE sesi_ujian
        SET jumlah_pelanggaran = ?, is_locked = ?, alasan_kunci = ?, log_pelanggaran = ?
        WHERE id = ?
      `).run(newCount, isLocked, alasanKunci, JSON.stringify(logs), sesi.id);

      return sendJson(res, 200, {
        jumlah_pelanggaran: newCount,
        max_violations: maxViolations,
        is_locked: isLocked === 1,
        alasan_kunci: alasanKunci,
        sisa_toleransi: Math.max(0, maxViolations - newCount),
        incident: newIncident
      });
    }

    // BUKA KUNCI SESI UJIAN SISWA (GURU / ADMIN)
    if (pathname === '/api/ujian/unlock' && method === 'POST') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const { sesi_id } = await parseBody(req);
      const sesi = db.prepare('SELECT * FROM sesi_ujian WHERE id = ?').get(Number(sesi_id));
      if (!sesi) return sendJson(res, 404, { error: 'Sesi ujian tidak ditemukan.' });

      let logs = [];
      try { logs = JSON.parse(sesi.log_pelanggaran || '[]'); } catch { logs = []; }
      logs.push({
        waktu: new Date().toISOString(),
        jenis: 'Kunci Dibuka oleh Pengawas',
        detail: `Akses dipulihkan oleh ${currentUser.name} (${currentUser.role.toUpperCase()})`
      });

      db.prepare(`
        UPDATE sesi_ujian
        SET is_locked = 0, alasan_kunci = '', log_pelanggaran = ?
        WHERE id = ?
      `).run(JSON.stringify(logs), sesi.id);

      return sendJson(res, 200, { message: 'Kunci ujian berhasil dibuka! Siswa kini dapat melanjutkan ujian.' });
    }

    if (pathname === '/api/ujian/selesai' && method === 'POST') {
      const { sesi_id } = await parseBody(req);
      const sesi = db.prepare('SELECT * FROM sesi_ujian WHERE id = ?').get(Number(sesi_id));
      if (!sesi) return sendJson(res, 404, { error: 'Sesi tidak ditemukan.' });

      const result = recalculateSession(sesi.id);
      const nowIso = new Date().toISOString();
      db.prepare("UPDATE sesi_ujian SET status = 'selesai', waktu_selesai = ? WHERE id = ?").run(nowIso, sesi.id);

      return sendJson(res, 200, {
        message: 'Ujian berhasil dikumpulkan!',
        hasil: result
      });
    }

    if (pathname === '/api/ujian/reset' && method === 'POST') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const { sesi_id } = await parseBody(req);
      db.prepare('DELETE FROM sesi_ujian WHERE id = ?').run(Number(sesi_id));
      return sendJson(res, 200, { message: 'Sesi ujian siswa berhasil di-reset.' });
    }

    if (pathname.startsWith('/api/analisis/') && method === 'GET') {
      if (currentUser.role === 'siswa') return sendJson(res, 403, { error: 'Akses ditolak.' });
      const jadwalId = Number(pathname.split('/').pop());
      const data = buildAnalysis(jadwalId);
      if (!data) return sendJson(res, 404, { error: 'Jadwal tidak ditemukan.' });
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/backup/json' && method === 'GET') {
      if (currentUser.role !== 'admin' && currentUser.role !== 'guru') {
        return sendJson(res, 403, { error: 'Akses ditolak.' });
      }
      const data = generateJsonBackup();
      const body = JSON.stringify(data, null, 2);
      const filename = `backup_cbt_${new Date().toISOString().slice(0, 10)}.json`;
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`
      });
      res.end(body);
      return;
    }

    if (pathname === '/api/backup/sql' && method === 'GET') {
      if (currentUser.role !== 'admin' && currentUser.role !== 'guru') {
        return sendJson(res, 403, { error: 'Akses ditolak.' });
      }
      const sqlDump = generateSqlBackup();
      const filename = `backup_cbt_${new Date().toISOString().slice(0, 10)}.sql`;
      res.writeHead(200, {
        'Content-Type': 'application/sql; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`
      });
      res.end(sqlDump);
      return;
    }

    if (pathname === '/api/restore/json' && method === 'POST') {
      if (currentUser.role !== 'admin') return sendJson(res, 403, { error: 'Hanya Admin yang dapat melakukan restore database.' });
      const body = await parseBody(req);
      restoreFromJson(body);
      return sendJson(res, 200, { message: 'Database berhasil di-restore dari file JSON!' });
    }

    if (pathname === '/api/restore/sql' && method === 'POST') {
      if (currentUser.role !== 'admin') return sendJson(res, 403, { error: 'Hanya Admin yang dapat melakukan restore database.' });
      const { sql } = await parseBody(req);
      if (!sql || typeof sql !== 'string') return sendJson(res, 400, { error: 'Konten SQL kosong.' });
      db.exec(sql);
      return sendJson(res, 200, { message: 'Database berhasil dieksekusi dari script SQL!' });
    }

    sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err.message || 'Terjadi kesalahan pada server.' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Smart CBT Server berjalan di http://0.0.0.0:${PORT}`);
});
