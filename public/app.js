(function () {
  'use strict';

  const state = {
    token: localStorage.getItem('cbt_token') || '',
    user: null,
    pengaturan: {},
    defaults: {},
    demoAccounts: [],
    loginRole: 'admin',
    activeTab: 'dashboard',
    theme: localStorage.getItem('cbt_theme') || 'light',
    // Cached admin/guru data
    dashboard: null,
    users: [],
    mapel: [],
    jadwal: [],
    selectedJadwalId: '',
    soalList: [],
    analisisData: null,
    // Siswa data
    ujianTersedia: [],
    exam: null // { jadwal, sesi, soal, answers: Map, ragu: Map, currentIdx, fontSize, timerId, remainingSec }
  };

  document.documentElement.setAttribute('data-theme', state.theme);

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3600);
  }

  function openModal(title, bodyHtml, onMount) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box" role="dialog" aria-modal="true">
          <div class="card-header">
            <h3 class="card-title">${esc(title)}</h3>
            <button class="btn btn-sm" id="modal-close-btn">Tutup</button>
          </div>
          <div id="modal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
    document.getElementById('modal-close-btn').onclick = closeModal;
    document.getElementById('modal-backdrop').onclick = (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    };
    if (onMount) onMount(document.getElementById('modal-body'));
  }

  function closeModal() {
    document.getElementById('modal-root').innerHTML = '';
  }

  function confirmModal(message, onConfirm) {
    openModal('Konfirmasi', `
      <p>${esc(message)}</p>
      <div class="flex-row mt-3" style="justify-content:flex-end;">
        <button class="btn" id="cfm-cancel">Batal</button>
        <button class="btn btn-danger" id="cfm-ok">Ya, Lanjutkan</button>
      </div>
    `, (body) => {
      body.querySelector('#cfm-cancel').onclick = closeModal;
      body.querySelector('#cfm-ok').onclick = () => {
        closeModal();
        onConfirm();
      };
    });
  }

  async function api(url, opts = {}) {
    const headers = Object.assign({}, opts.headers || {});
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    if (opts.body && !(opts.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, Object.assign({}, opts, { headers }));
    if (opts.raw) {
      if (!res.ok) {
        let errText = 'Gagal memproses permintaan';
        try { const j = await res.json(); errText = j.error || errText; } catch {}
        throw new Error(errText);
      }
      return res;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && state.user) {
        state.token = '';
        state.user = null;
        localStorage.removeItem('cbt_token');
        render();
      }
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  async function loadPublicConfig() {
    try {
      const cfg = await api('/api/pengaturan');
      state.pengaturan = cfg.pengaturan || {};
      state.defaults = cfg.defaults || {};
    } catch {}
  }

  async function bootstrap() {
    await loadPublicConfig();
    if (state.token) {
      try {
        const me = await api('/api/me');
        state.user = me.user;
        state.activeTab = state.user.role === 'siswa' ? 'ujian' : 'dashboard';
        await loadTabData();
        render();
        return;
      } catch {
        state.token = '';
        localStorage.removeItem('cbt_token');
      }
    }
    try {
      const demo = await api('/api/demo-accounts');
      state.demoAccounts = demo.accounts || [];
    } catch {}
    render();
  }

  async function loadTabData() {
    if (!state.user) return;
    if (state.user.role === 'siswa') {
      const res = await api('/api/ujian/tersedia');
      state.ujianTersedia = res.ujian || [];
      return;
    }

    const tab = state.activeTab;
    if (tab === 'dashboard') {
      state.dashboard = await api('/api/dashboard');
    } else if (tab === 'users') {
      const res = await api('/api/users');
      state.users = res.users || [];
    } else if (tab === 'mapel') {
      const [mRes, uRes] = await Promise.all([api('/api/mapel'), api('/api/users?role=guru')]);
      state.mapel = mRes.mapel || [];
      state.users = uRes.users || [];
    } else if (tab === 'jadwal') {
      const [jRes, mRes, uRes] = await Promise.all([api('/api/jadwal'), api('/api/mapel'), api('/api/users?role=guru')]);
      state.jadwal = jRes.jadwal || [];
      state.mapel = mRes.mapel || [];
      state.users = uRes.users || [];
    } else if (tab === 'soal') {
      const jRes = await api('/api/jadwal');
      state.jadwal = jRes.jadwal || [];
      if (!state.selectedJadwalId && state.jadwal.length > 0) {
        state.selectedJadwalId = String(state.jadwal[0].id);
      }
      const sRes = await api(`/api/soal${state.selectedJadwalId ? `?jadwal_id=${state.selectedJadwalId}` : ''}`);
      state.soalList = sRes.soal || [];
    } else if (tab === 'analisis') {
      const jRes = await api('/api/jadwal');
      state.jadwal = jRes.jadwal || [];
      if (!state.selectedJadwalId && state.jadwal.length > 0) {
        state.selectedJadwalId = String(state.jadwal[0].id);
      }
      if (state.selectedJadwalId) {
        state.analisisData = await api(`/api/analisis/${state.selectedJadwalId}`);
      } else {
        state.analisisData = null;
      }
    } else if (tab === 'pengaturan') {
      await loadPublicConfig();
    }
  }

  function toggleTheme() {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    localStorage.setItem('cbt_theme', state.theme);
    document.documentElement.setAttribute('data-theme', state.theme);
    render();
  }

  async function logout() {
    cleanupExamListeners();
    try { await api('/api/logout', { method: 'POST' }); } catch {}
    state.token = '';
    state.user = null;
    state.exam = null;
    localStorage.removeItem('cbt_token');
    const demo = await api('/api/demo-accounts').catch(() => ({ accounts: [] }));
    state.demoAccounts = demo.accounts || [];
    render();
  }

  // ============================================================================
  // RENDER LOGIN
  // ============================================================================
  function renderLogin() {
    const cfg = state.pengaturan;
    const logoKiri = cfg.logo_kiri || state.defaults.logo_kiri || '';
    const logoKanan = cfg.logo_kanan || state.defaults.logo_kanan || '';
    const demos = state.demoAccounts.filter(a => a.role === state.loginRole).slice(0, 4);

    return `
      <div class="login-page">
        <div class="login-wrapper">
          <div class="login-brand">
            <div>
              <div class="login-logos">
                ${logoKiri ? `<img src="${esc(logoKiri)}" alt="Logo Pemda" title="Logo Pemda" />` : '<span></span>'}
                ${logoKanan ? `<img src="${esc(logoKanan)}" alt="Logo Sekolah" title="Logo Sekolah" />` : '<span></span>'}
              </div>
              <h1 style="margin:0 0 8px;font-size:1.55rem;">${esc(cfg.nama_sekolah || 'SmartCBT Enterprise')}</h1>
              <p style="margin:0;opacity:0.9;font-size:0.95rem;">${esc(cfg.nama_tes || 'Computer Based Test & Analisis Butir Soal')}</p>
            </div>
            <div style="margin-top:28px;font-size:0.84rem;opacity:0.85;">
              <div>Tahun Ajaran: <strong>${esc(cfg.tahun_ajaran || '2026/2027')}</strong> (${esc(cfg.semester || 'Ganjil')})</div>
              <div style="margin-top:4px;">${esc(cfg.alamat_sekretariat || '')}</div>
            </div>
          </div>
          <div class="login-form-side">
            <h2 style="margin:0 0 6px;">Masuk ke Portal CBT</h2>
            <p class="text-muted text-sm" style="margin:0 0 18px;">Pilih peran Anda dan masukkan username serta password.</p>
            <div class="role-tabs">
              ${['admin', 'guru', 'siswa'].map(r => `
                <button type="button" class="role-tab ${state.loginRole === r ? 'active' : ''}" data-role="${r}">
                  ${r === 'admin' ? 'Admin' : r === 'guru' ? 'Guru' : 'Siswa'}
                </button>
              `).join('')}
            </div>
            <form id="login-form">
              <div class="form-group">
                <label>Username</label>
                <input class="form-control" id="login-user" required placeholder="Masukkan username..." />
              </div>
              <div class="form-group">
                <label>Password</label>
                <input class="form-control" id="login-pass" type="password" required placeholder="Masukkan password..." />
              </div>
              <button class="btn btn-primary" style="width:100%;padding:10px;" type="submit">Masuk Sekarang</button>
            </form>
            ${demos.length > 0 ? `
              <div class="demo-box">
                <div class="text-sm text-muted"><strong>1-Klik Demo Login (${esc(state.loginRole.toUpperCase())}):</strong></div>
                <div class="demo-grid">
                  ${demos.map(d => `
                    <button type="button" class="btn btn-sm demo-login-btn" data-u="${esc(d.username)}" data-p="${esc(d.password)}">
                      ${esc(d.username)}
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function bindLoginEvents() {
    document.querySelectorAll('.role-tab').forEach(btn => {
      btn.onclick = () => {
        state.loginRole = btn.dataset.role;
        render();
      };
    });

    const doLogin = async (username, password) => {
      try {
        const res = await api('/api/login', {
          method: 'POST',
          body: JSON.stringify({ username, password, role: state.loginRole })
        });
        state.token = res.token;
        state.user = res.user;
        localStorage.setItem('cbt_token', res.token);
        state.activeTab = res.user.role === 'siswa' ? 'ujian' : 'dashboard';
        await loadTabData();
        toast(`Selamat datang, ${res.user.name}!`, 'success');
        render();
      } catch (err) {
        toast(err.message, 'error');
      }
    };

    document.getElementById('login-form').onsubmit = (e) => {
      e.preventDefault();
      doLogin(
        document.getElementById('login-user').value,
        document.getElementById('login-pass').value
      );
    };

    document.querySelectorAll('.demo-login-btn').forEach(btn => {
      btn.onclick = () => doLogin(btn.dataset.u, btn.dataset.p);
    });
  }

  // ============================================================================
  // APP SHELL
  // ============================================================================
  function getNavItems() {
    if (state.user.role === 'siswa') {
      return [{ id: 'ujian', label: 'Portal Ujian' }];
    }
    const items = [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'soal', label: 'Bank Soal' },
      { id: 'jadwal', label: 'Jadwal & Token' },
      { id: 'mapel', label: 'Mata Pelajaran' },
      { id: 'analisis', label: 'Rekap & Analisis' }
    ];
    if (state.user.role === 'admin') {
      items.push({ id: 'users', label: 'Data Siswa & Guru' });
    }
    items.push({ id: 'pengaturan', label: 'Pengaturan & Anti-Cheat' });
    items.push({ id: 'backup', label: 'Backup & Restore' });
    return items;
  }

  function renderAppShell(contentHtml) {
    const cfg = state.pengaturan;
    const logoPemda = cfg.logo_kiri || state.defaults.logo_kiri || '';
    const logoSekolah = cfg.logo_kanan || state.defaults.logo_kanan || '';
    const navItems = getNavItems();

    return `
      <div class="app-shell">
        <header class="topbar no-print">
          <div class="topbar-left">
            ${logoPemda ? `<img class="topbar-logo" src="${esc(logoPemda)}" alt="Logo Pemda" title="Logo Pemda" />` : ''}
            <div>
              <div class="topbar-title">${esc(cfg.nama_sekolah || 'SmartCBT Enterprise')}</div>
              <div class="topbar-sub">${esc(state.user.name)} &bull; ${esc(state.user.role.toUpperCase())}${state.user.kelas ? ` (${esc(state.user.kelas)})` : ''}</div>
            </div>
            ${logoSekolah ? `<img class="topbar-logo" src="${esc(logoSekolah)}" alt="Logo Sekolah" title="Logo Sekolah" />` : ''}
          </div>
          <div class="topbar-right">
            <button class="btn btn-sm" id="theme-toggle-btn">${state.theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}</button>
            <button class="btn btn-sm btn-danger" id="logout-btn">Keluar</button>
          </div>
        </header>
        <div class="shell-body">
          ${state.exam ? '' : `
            <aside class="sidebar no-print">
              ${navItems.map(item => `
                <button class="nav-item ${state.activeTab === item.id ? 'active' : ''}" data-tab="${item.id}">
                  ${esc(item.label)}
                </button>
              `).join('')}
            </aside>
          `}
          <main class="main-content">${contentHtml}</main>
        </div>
      </div>
    `;
  }

  function bindShellEvents() {
    const themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) themeBtn.onclick = toggleTheme;
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.onclick = logout;

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.onclick = async () => {
        state.activeTab = btn.dataset.tab;
        try {
          await loadTabData();
        } catch (err) {
          toast(err.message, 'error');
        }
        render();
      };
    });
  }

  // ============================================================================
  // DASHBOARD
  // ============================================================================
  function renderDashboard() {
    const d = state.dashboard || { stats: {}, recentSessions: [] };
    const s = d.stats || {};
    return `
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-label">Total Guru</div><div class="stat-value">${s.totalGuru || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Total Siswa</div><div class="stat-value">${s.totalSiswa || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Mata Pelajaran</div><div class="stat-value">${s.totalMapel || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Jadwal Tes</div><div class="stat-value">${s.totalJadwal || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Total Butir Soal</div><div class="stat-value">${s.totalSoal || 0}</div></div>
        <div class="stat-card"><div class="stat-label">Ujian Selesai</div><div class="stat-value">${s.totalSesiSelesai || 0}</div></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Aktivitas Sesi Ujian Terbaru</h2>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Siswa</th><th>Kelas</th><th>Ujian</th><th>Mapel</th><th>Status</th><th>Nilai</th></tr>
            </thead>
            <tbody>
              ${(d.recentSessions || []).length === 0 ? `<tr><td colspan="6" class="text-muted">Belum ada aktivitas sesi ujian.</td></tr>` :
                d.recentSessions.map(r => `
                  <tr>
                    <td><strong>${esc(r.siswa_nama)}</strong></td>
                    <td>${esc(r.kelas || '-')}</td>
                    <td>${esc(r.nama_ujian)}</td>
                    <td>${esc(r.mapel_nama)}</td>
                    <td><span class="badge ${r.status === 'selesai' ? 'badge-success' : 'badge-warning'}">${esc(r.status)}</span></td>
                    <td><strong>${r.nilai_akhir ?? 0}</strong></td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // ============================================================================
  // USERS CRUD + IMPORT + XLSX + KARTU PESERTA
  // ============================================================================
  function renderUsers() {
    const roleFilter = state.userRoleFilter || 'all';
    const filtered = roleFilter === 'all' ? state.users : state.users.filter(u => u.role === roleFilter);

    return `
      <div class="card no-print">
        <div class="card-header">
          <h2 class="card-title">Manajemen Pengguna (Admin, Guru, Siswa)</h2>
          <div class="flex-row">
            <select class="form-control" style="width:auto;" id="user-role-filter">
              <option value="all" ${roleFilter === 'all' ? 'selected' : ''}>Semua Role (${state.users.length})</option>
              <option value="siswa" ${roleFilter === 'siswa' ? 'selected' : ''}>Siswa</option>
              <option value="guru" ${roleFilter === 'guru' ? 'selected' : ''}>Guru</option>
              <option value="admin" ${roleFilter === 'admin' ? 'selected' : ''}>Admin</option>
            </select>
            <button class="btn btn-primary" id="btn-add-user">+ Tambah User</button>
            <button class="btn" id="btn-import-siswa">Impor Siswa (CSV)</button>
            <button class="btn btn-success" id="btn-export-xlsx">Export Excel (.xlsx)</button>
            <button class="btn" id="btn-print-cards">Cetak Kartu Peserta</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Nama</th><th>Username</th><th>Role</th><th>NIP / NIS</th><th>L/P</th><th>Kelas / Mapel</th><th>Ruang</th><th>Aksi</th></tr>
            </thead>
            <tbody>
              ${filtered.map(u => `
                <tr>
                  <td><strong>${esc(u.name)}</strong></td>
                  <td><code>${esc(u.username)}</code></td>
                  <td><span class="badge badge-primary">${esc(u.role.toUpperCase())}</span></td>
                  <td>${esc(u.nip_nis || '-')}</td>
                  <td>${esc(u.jenis_kelamin || 'L')}</td>
                  <td>${esc(u.role === 'siswa' ? (u.kelas || '-') : (u.mapel_utama || '-'))}</td>
                  <td>${esc(u.ruang || '-')}</td>
                  <td>
                    <div class="flex-row">
                      <button class="btn btn-sm btn-edit-user" data-id="${u.id}">Edit</button>
                      <button class="btn btn-sm btn-danger btn-del-user" data-id="${u.id}">Hapus</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function showUserModal(existing = null) {
    openModal(existing ? 'Edit User' : 'Tambah User Baru', `
      <form id="user-form">
        <div class="form-grid">
          <div class="form-group"><label>Nama Lengkap</label><input class="form-control" name="name" required value="${esc(existing?.name || '')}" /></div>
          <div class="form-group"><label>Username</label><input class="form-control" name="username" required value="${esc(existing?.username || '')}" /></div>
          <div class="form-group"><label>Password</label><input class="form-control" name="password" required value="${esc(existing?.password || '')}" /></div>
          <div class="form-group">
            <label>Role</label>
            <select class="form-control" name="role">
              ${['siswa', 'guru', 'admin'].map(r => `<option value="${r}" ${existing?.role === r ? 'selected' : ''}>${r.toUpperCase()}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>NIP / NIS</label><input class="form-control" name="nip_nis" value="${esc(existing?.nip_nis || '')}" /></div>
          <div class="form-group">
            <label>Jenis Kelamin</label>
            <select class="form-control" name="jenis_kelamin">
              <option value="L" ${existing?.jenis_kelamin !== 'P' ? 'selected' : ''}>Laki-laki (L)</option>
              <option value="P" ${existing?.jenis_kelamin === 'P' ? 'selected' : ''}>Perempuan (P)</option>
            </select>
          </div>
          <div class="form-group"><label>Kelas (untuk Siswa)</label><input class="form-control" name="kelas" value="${esc(existing?.kelas || '')}" placeholder="XII IPA 1" /></div>
          <div class="form-group"><label>Ruang Ujian</label><input class="form-control" name="ruang" value="${esc(existing?.ruang || 'Lab Komputer 1')}" /></div>
          <div class="form-group"><label>Bidang Mapel (untuk Guru)</label><input class="form-control" name="mapel_utama" value="${esc(existing?.mapel_utama || '')}" /></div>
        </div>
        <div class="flex-row" style="justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">Simpan</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#user-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        try {
          if (existing) {
            await api(`/api/users/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
            toast('User diperbarui.', 'success');
          } else {
            await api('/api/users', { method: 'POST', body: JSON.stringify(payload) });
            toast('User ditambahkan.', 'success');
          }
          closeModal();
          await loadTabData();
          render();
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    });
  }

  function bindUsersEvents() {
    document.getElementById('user-role-filter').onchange = (e) => {
      state.userRoleFilter = e.target.value;
      render();
    };
    document.getElementById('btn-add-user').onclick = () => showUserModal();
    document.querySelectorAll('.btn-edit-user').forEach(btn => {
      btn.onclick = () => {
        const u = state.users.find(x => x.id === Number(btn.dataset.id));
        if (u) showUserModal(u);
      };
    });
    document.querySelectorAll('.btn-del-user').forEach(btn => {
      btn.onclick = () => {
        confirmModal('Hapus pengguna ini?', async () => {
          try {
            await api(`/api/users/${btn.dataset.id}`, { method: 'DELETE' });
            toast('User dihapus.', 'success');
            await loadTabData();
            render();
          } catch (err) { toast(err.message, 'error'); }
        });
      };
    });
    document.getElementById('btn-import-siswa').onclick = () => {
      openModal('Impor Data Siswa Massal (CSV)', `
        <p class="text-sm text-muted">Tempel baris CSV dengan urutan: <code>nama,username,password,nis,jk,kelas,ruang</code></p>
        <textarea class="form-control" id="csv-siswa-input" rows="8" placeholder="Budi Santoso,budi01,siswa123,2026099,L,XII IPA 1,Lab Komputer 1"></textarea>
        <div class="flex-row mt-3" style="justify-content:flex-end;">
          <button class="btn btn-primary" id="btn-run-import">Impor Sekarang</button>
        </div>
      `, (body) => {
        body.querySelector('#btn-run-import').onclick = async () => {
          const raw = body.querySelector('#csv-siswa-input').value.trim();
          const lines = raw.split(/\r?\n/).filter(Boolean);
          const siswa = lines.map(line => {
            const cols = line.split(/[,;\t]/).map(s => s.trim());
            return {
              name: cols[0], username: cols[1], password: cols[2] || 'siswa123',
              nip_nis: cols[3] || '', jenis_kelamin: cols[4] || 'L',
              kelas: cols[5] || 'XII IPA 1', ruang: cols[6] || 'Lab Komputer 1'
            };
          }).filter(s => s.name && s.username);
          try {
            const res = await api('/api/siswa/import', { method: 'POST', body: JSON.stringify({ siswa }) });
            toast(res.message, 'success');
            closeModal();
            await loadTabData();
            render();
          } catch (err) { toast(err.message, 'error'); }
        };
      });
    };
    document.getElementById('btn-export-xlsx').onclick = async () => {
      const siswaList = state.users.filter(u => u.role === 'siswa');
      const cfg = state.pengaturan;
      try {
        const res = await api('/api/siswa/export-xlsx', {
          method: 'POST',
          raw: true,
          body: JSON.stringify({
            title: `DATA PESERTA CBT - ${cfg.nama_sekolah || 'SMAN 1'}`,
            subtitle: cfg.nama_tes || '',
            sheetName: 'Data Siswa',
            columns: [
              { label: 'No', align: 'center' },
              { label: 'NIS', align: 'center' },
              { label: 'Nama Lengkap', align: 'left' },
              { label: 'L/P', align: 'center' },
              { label: 'Kelas', align: 'center' },
              { label: 'Ruang', align: 'center' },
              { label: 'Username', align: 'left' }
            ],
            rows: siswaList.map((s, i) => [i + 1, s.nip_nis, s.name, s.jenis_kelamin, s.kelas, s.ruang, s.username]),
            includeSignature: true,
            kotaTanggal: cfg.kota_tanggal,
            kepalaSekolah: cfg.ketua_nama,
            filename: 'Data_Siswa_CBT.xlsx'
          })
        });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Data_Siswa_CBT.xlsx';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { toast(err.message, 'error'); }
    };
    document.getElementById('btn-print-cards').onclick = () => {
      const siswaList = state.users.filter(u => u.role === 'siswa');
      const cfg = state.pengaturan;
      const logoPemda = cfg.logo_kiri || state.defaults.logo_kiri || '';
      const logoSekolah = cfg.logo_kanan || state.defaults.logo_kanan || '';
      openModal('Kartu Peserta Ujian CBT', `
        <div class="no-print mb-2 flex-row" style="justify-content:space-between;">
          <span class="text-sm text-muted">Total ${siswaList.length} kartu peserta</span>
          <button class="btn btn-primary btn-sm" id="btn-do-print-cards">Cetak / Simpan PDF</button>
        </div>
        <div class="cards-print-grid">
          ${siswaList.map(s => `
            <div class="peserta-card">
              <div style="border-bottom:1.5px solid #0f172a;padding-bottom:6px;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:center;">
                ${logoPemda ? `<img src="${esc(logoPemda)}" alt="Logo Pemda" style="width:36px;height:36px;object-fit:contain;" />` : '<span></span>'}
                <div>
                  <strong>${esc(cfg.nama_sekolah || 'SEKOLAH')}</strong><br/>
                  <span style="font-size:0.75rem;">KARTU PESERTA UJIAN CBT</span>
                </div>
                ${logoSekolah ? `<img src="${esc(logoSekolah)}" alt="Logo Sekolah" style="width:36px;height:36px;object-fit:contain;" />` : '<span></span>'}
              </div>
              <div><strong>Nama:</strong> ${esc(s.name)}</div>
              <div><strong>NIS:</strong> ${esc(s.nip_nis || '-')} &bull; <strong>Kelas:</strong> ${esc(s.kelas || '-')}</div>
              <div><strong>Ruang:</strong> ${esc(s.ruang || '-')}</div>
              <div><strong>Username:</strong> <code>${esc(s.username)}</code> &bull; <strong>Password:</strong> <code>${esc(s.password)}</code></div>
            </div>
          `).join('')}
        </div>
      `, (body) => {
        body.querySelector('#btn-do-print-cards').onclick = () => window.print();
      });
    };
  }

  // ============================================================================
  // MAPEL
  // ============================================================================
  function renderMapel() {
    return `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Daftar Mata Pelajaran</h2>
          <button class="btn btn-primary" id="btn-add-mapel">+ Tambah Mapel</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kode</th><th>Nama Mapel</th><th>Guru Pengampu</th><th>KKM</th><th>Deskripsi</th><th>Aksi</th></tr></thead>
            <tbody>
              ${state.mapel.map(m => `
                <tr>
                  <td><strong>${esc(m.kode)}</strong></td>
                  <td>${esc(m.nama)}</td>
                  <td>${esc(m.guru_nama || '-')}</td>
                  <td><span class="badge badge-primary">${m.kkm}</span></td>
                  <td class="text-sm text-muted">${esc(m.deskripsi || '-')}</td>
                  <td>
                    <div class="flex-row">
                      <button class="btn btn-sm btn-edit-mapel" data-id="${m.id}">Edit</button>
                      ${state.user.role === 'admin' ? `<button class="btn btn-sm btn-danger btn-del-mapel" data-id="${m.id}">Hapus</button>` : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function showMapelModal(existing = null) {
    openModal(existing ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran', `
      <form id="mapel-form">
        <div class="form-grid">
          <div class="form-group"><label>Kode Mapel</label><input class="form-control" name="kode" required value="${esc(existing?.kode || '')}" placeholder="INF-12" /></div>
          <div class="form-group"><label>Nama Mapel</label><input class="form-control" name="nama" required value="${esc(existing?.nama || '')}" /></div>
          <div class="form-group">
            <label>Guru Pengampu</label>
            <select class="form-control" name="guru_id">
              <option value="">-- Pilih Guru --</option>
              ${state.users.map(g => `<option value="${g.id}" ${Number(existing?.guru_id) === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>KKM</label><input class="form-control" type="number" name="kkm" value="${existing?.kkm ?? 75}" /></div>
        </div>
        <div class="form-group"><label>Deskripsi</label><textarea class="form-control" name="deskripsi">${esc(existing?.deskripsi || '')}</textarea></div>
        <div class="flex-row" style="justify-content:flex-end;"><button class="btn btn-primary" type="submit">Simpan</button></div>
      </form>
    `, (body) => {
      body.querySelector('#mapel-form').onsubmit = async (e) => {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(e.target).entries());
        try {
          if (existing) await api(`/api/mapel/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
          else await api('/api/mapel', { method: 'POST', body: JSON.stringify(payload) });
          toast('Mata pelajaran disimpan.', 'success');
          closeModal();
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  }

  function bindMapelEvents() {
    document.getElementById('btn-add-mapel').onclick = () => showMapelModal();
    document.querySelectorAll('.btn-edit-mapel').forEach(btn => {
      btn.onclick = () => showMapelModal(state.mapel.find(x => x.id === Number(btn.dataset.id)));
    });
    document.querySelectorAll('.btn-del-mapel').forEach(btn => {
      btn.onclick = () => confirmModal('Hapus mata pelajaran ini?', async () => {
        try {
          await api(`/api/mapel/${btn.dataset.id}`, { method: 'DELETE' });
          toast('Mapel dihapus.', 'success');
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  // ============================================================================
  // JADWAL TES
  // ============================================================================
  function renderJadwal() {
    return `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Jadwal Tes & Token Ujian</h2>
          <button class="btn btn-primary" id="btn-add-jadwal">+ Buat Jadwal Tes</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Nama Ujian</th><th>Mapel</th><th>Kelas</th><th>Durasi</th><th>Token</th><th>Soal</th><th>Peserta</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              ${state.jadwal.map(j => `
                <tr>
                  <td><strong>${esc(j.nama_ujian)}</strong></td>
                  <td>${esc(j.mapel_nama || '-')}</td>
                  <td>${esc(j.kelas_target)}</td>
                  <td>${j.durasi_menit} menit</td>
                  <td><span class="badge badge-warning">${esc(j.token)}</span></td>
                  <td>${j.jumlah_soal || 0}</td>
                  <td>${j.jumlah_peserta || 0}</td>
                  <td><span class="badge ${j.status === 'aktif' ? 'badge-success' : 'badge-danger'}">${esc(j.status)}</span></td>
                  <td>
                    <div class="flex-row">
                      <button class="btn btn-sm btn-edit-jadwal" data-id="${j.id}">Edit</button>
                      <button class="btn btn-sm btn-danger btn-del-jadwal" data-id="${j.id}">Hapus</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function showJadwalModal(existing = null) {
    openModal(existing ? 'Edit Jadwal Tes' : 'Buat Jadwal Tes Baru', `
      <form id="jadwal-form">
        <div class="form-grid">
          <div class="form-group"><label>Nama Ujian</label><input class="form-control" name="nama_ujian" required value="${esc(existing?.nama_ujian || '')}" /></div>
          <div class="form-group">
            <label>Mata Pelajaran</label>
            <select class="form-control" name="mapel_id" required>
              ${state.mapel.map(m => `<option value="${m.id}" ${Number(existing?.mapel_id) === m.id ? 'selected' : ''}>${esc(m.nama)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>Kelas Target</label><input class="form-control" name="kelas_target" value="${esc(existing?.kelas_target || 'Semua')}" /></div>
          <div class="form-group"><label>Durasi (menit)</label><input class="form-control" type="number" name="durasi_menit" value="${existing?.durasi_menit ?? 60}" /></div>
          <div class="form-group"><label>Mulai</label><input class="form-control" type="datetime-local" name="tanggal_mulai" value="${esc((existing?.tanggal_mulai || '2026-10-05T07:00').slice(0, 16))}" /></div>
          <div class="form-group"><label>Selesai</label><input class="form-control" type="datetime-local" name="tanggal_selesai" value="${esc((existing?.tanggal_selesai || '2026-12-31T23:59').slice(0, 16))}" /></div>
          <div class="form-group"><label>Token Ujian</label><input class="form-control" name="token" value="${esc(existing?.token || '')}" placeholder="Otomatis jika kosong" /></div>
          <div class="form-group">
            <label>Status</label>
            <select class="form-control" name="status">
              <option value="aktif" ${existing?.status !== 'nonaktif' ? 'selected' : ''}>Aktif</option>
              <option value="nonaktif" ${existing?.status === 'nonaktif' ? 'selected' : ''}>Nonaktif</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label><input type="checkbox" name="acak_soal" ${!existing || existing.acak_soal ? 'checked' : ''} /> Acak Urutan Soal untuk Setiap Siswa</label>
        </div>
        <div class="flex-row" style="justify-content:flex-end;"><button class="btn btn-primary" type="submit">Simpan</button></div>
      </form>
    `, (body) => {
      body.querySelector('#jadwal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        payload.acak_soal = fd.get('acak_soal') === 'on';
        try {
          if (existing) await api(`/api/jadwal/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
          else await api('/api/jadwal', { method: 'POST', body: JSON.stringify(payload) });
          toast('Jadwal berhasil disimpan.', 'success');
          closeModal();
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  }

  function bindJadwalEvents() {
    document.getElementById('btn-add-jadwal').onclick = () => showJadwalModal();
    document.querySelectorAll('.btn-edit-jadwal').forEach(btn => {
      btn.onclick = () => showJadwalModal(state.jadwal.find(x => x.id === Number(btn.dataset.id)));
    });
    document.querySelectorAll('.btn-del-jadwal').forEach(btn => {
      btn.onclick = () => confirmModal('Hapus jadwal beserta seluruh soalnya?', async () => {
        try {
          await api(`/api/jadwal/${btn.dataset.id}`, { method: 'DELETE' });
          toast('Jadwal dihapus.', 'success');
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  // ============================================================================
  // BANK SOAL
  // ============================================================================
  function getTipeLabel(tipe) {
    if (tipe === 'pg_kompleks') return 'PG KOMPLEKS (>1 JAWABAN)';
    if (tipe === 'menjodohkan') return 'MENJODOHKAN';
    if (tipe === 'bs_3') return 'B-S BERTINGKAT (3 PERNYATAAN)';
    return 'PILIHAN GANDA';
  }

  function renderSoal() {
    return `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Bank Soal</h2>
          <div class="flex-row">
            <select class="form-control" style="width:auto;max-width:300px;" id="soal-jadwal-select">
              ${state.jadwal.map(j => `<option value="${j.id}" ${String(j.id) === String(state.selectedJadwalId) ? 'selected' : ''}>${esc(j.nama_ujian)}</option>`).join('')}
            </select>
            <button class="btn" id="btn-dl-word-tpl">Template MS Word (.docx)</button>
            <button class="btn btn-success" id="btn-import-word">Impor MS Word (.docx)</button>
            <button class="btn" id="btn-export-word">Export Word (.docx)</button>
            <button class="btn btn-primary" id="btn-add-soal">+ Tambah Butir Soal</button>
          </div>
        </div>
        ${state.soalList.length === 0 ? `<p class="text-muted">Belum ada butir soal pada jadwal ini.</p>` :
          state.soalList.map((q, idx) => `
            <div style="border:1px solid var(--border);border-radius:8px;padding:14px;margin-bottom:12px;">
              <div class="card-header" style="margin-bottom:8px;">
                <div class="flex-row">
                  <strong>No. ${idx + 1}</strong>
                  <span class="badge badge-primary">${esc(getTipeLabel(q.tipe))}</span>
                  <span class="badge badge-success">Kunci: ${esc(q.kunci_jawaban)}</span>
                  <span class="text-sm text-muted">Bobot: ${q.bobot}</span>
                </div>
                <div class="flex-row">
                  <button class="btn btn-sm btn-edit-soal" data-id="${q.id}">Edit</button>
                  <button class="btn btn-sm btn-danger btn-del-soal" data-id="${q.id}">Hapus</button>
                </div>
              </div>
              ${q.extra_parsed?.stimulus ? `<div class="stimulus-box text-sm"><strong>Pernyataan:</strong><br/>${esc(q.extra_parsed.stimulus)}</div>` : ''}
              ${q.gambar ? `<img src="${esc(q.gambar)}" alt="Gambar Soal" style="max-width:340px;border-radius:6px;margin-bottom:8px;display:block;" />` : ''}
              <div style="margin-bottom:8px;font-weight:500;">${esc(q.pertanyaan)}</div>
              <div class="text-sm text-muted">
                ${q.tipe === 'menjodohkan' && q.extra_parsed?.premis ? `
                  <div><strong>Premis:</strong> ${q.extra_parsed.premis.map((p, i) => `${i + 1}. ${esc(p)}`).join(' | ')}</div>
                  <div><strong>Pasangan:</strong> ${(q.extra_parsed.pasangan || []).map((p, i) => `${String.fromCharCode(65 + i)}. ${esc(p)}`).join(' | ')}</div>
                ` : q.tipe === 'bs_3' && q.extra_parsed?.mode === 'pernyataan' ? `
                  ${(q.extra_parsed.pernyataan || []).map((p, i) => `<div><strong>P${i + 1}.</strong> ${esc(p)}</div>`).join('')}
                ` : `
                  ${['a', 'b', 'c', 'd', 'e'].slice(0, q.jumlah_opsi || 5).map(l => q['opsi_' + l] ? `<div><strong>${l.toUpperCase()}.</strong> ${esc(q['opsi_' + l])}</div>` : '').join('')}
                `}
              </div>
            </div>
          `).join('')}
      </div>
    `;
  }

  function showSoalModal(existing = null) {
    const extra = existing?.extra_parsed || {};
    const draft = {
      tipe: existing?.tipe || 'pg',
      jumlah_opsi: existing?.jumlah_opsi || 5,
      bobot: existing?.bobot ?? 10,
      stimulus: extra.stimulus || '',
      gambar: existing?.gambar || '',
      pertanyaan: existing?.pertanyaan || '',
      pembahasan: existing?.pembahasan || '',
      opsi: {
        A: existing?.opsi_a || '',
        B: existing?.opsi_b || '',
        C: existing?.opsi_c || '',
        D: existing?.opsi_d || '',
        E: existing?.opsi_e || ''
      },
      kunci: existing?.kunci_jawaban || 'A',
      bsMode: extra.mode || 'pernyataan',
      bsPernyataan: [
        (extra.pernyataan && extra.pernyataan[0]) || existing?.opsi_a || '',
        (extra.pernyataan && extra.pernyataan[1]) || existing?.opsi_b || '',
        (extra.pernyataan && extra.pernyataan[2]) || existing?.opsi_c || ''
      ],
      bsKunci: ['B', 'S', 'B'],
      matchRows: []
    };

    if (draft.tipe === 'bs_3' && draft.bsMode === 'pernyataan') {
      const kMap = {};
      String(draft.kunci).split(',').forEach(p => {
        const [k, v] = p.split(':');
        if (k && v) kMap[Number(k) - 1] = v.trim().toUpperCase();
      });
      draft.bsKunci = [kMap[0] || 'B', kMap[1] || 'B', kMap[2] || 'B'];
    }

    if (Array.isArray(extra.premis) && extra.premis.length > 0) {
      const kMap = {};
      String(draft.kunci).split(',').forEach(p => {
        const [k, v] = p.split(':');
        if (k && v) kMap[Number(k) - 1] = v.trim().toUpperCase();
      });
      draft.matchRows = extra.premis.map((pr, idx) => ({
        premis: pr,
        pasangan: (extra.pasangan && extra.pasangan[idx]) || '',
        kunci: kMap[idx] || String.fromCharCode(65 + idx)
      }));
    } else {
      draft.matchRows = [
        { premis: '', pasangan: '', kunci: 'A' },
        { premis: '', pasangan: '', kunci: 'B' },
        { premis: '', pasangan: '', kunci: 'C' }
      ];
    }

    openModal(existing ? 'Edit Butir Soal' : 'Tambah Butir Soal', `
      <form id="soal-form">
        <div class="form-grid">
          <div class="form-group">
            <label>Jenis / Tipe Soal</label>
            <select class="form-control" name="tipe" id="soal-tipe-sel">
              <option value="pg" ${draft.tipe === 'pg' ? 'selected' : ''}>Pilihan Ganda (PG)</option>
              <option value="pg_kompleks" ${draft.tipe === 'pg_kompleks' ? 'selected' : ''}>PG Kompleks (Lebih dari 1 Jawaban)</option>
              <option value="menjodohkan" ${draft.tipe === 'menjodohkan' ? 'selected' : ''}>Menjodohkan</option>
              <option value="bs_3" ${draft.tipe === 'bs_3' ? 'selected' : ''}>B-S Bertingkat (1 Soal 3 Pernyataan B-S)</option>
            </select>
          </div>
          <div class="form-group" id="wrap-jumlah-opsi">
            <label>Jumlah Opsi (3 - 5)</label>
            <select class="form-control" id="soal-jml-opsi">
              ${[3, 4, 5].map(n => `<option value="${n}" ${Number(draft.jumlah_opsi) === n ? 'selected' : ''}>${n} Opsi</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Bobot Nilai</label>
            <input class="form-control" type="number" id="soal-bobot" value="${draft.bobot}" />
          </div>
        </div>

        <div class="form-group">
          <label>1. Pernyataan / Stimulus (Opsional — tampil di atas gambar)</label>
          <textarea class="form-control" id="soal-stimulus" placeholder="Tulis wacana, stimulus, atau pernyataan pengantar di sini...">${esc(draft.stimulus)}</textarea>
        </div>

        <div class="img-upload-box">
          <label style="display:block;font-weight:600;font-size:0.84rem;margin-bottom:6px;">2. Gambar Soal (Upload File atau URL — tampil setelah pernyataan)</label>
          <div class="flex-row">
            <input type="file" accept="image/*" id="soal-img-file" />
            <button type="button" class="btn btn-sm btn-danger" id="soal-img-clear" style="${draft.gambar ? '' : 'display:none;'}">Hapus Gambar</button>
          </div>
          <input class="form-control mt-2" id="soal-img-url" value="${esc(draft.gambar)}" placeholder="Atau tempel URL / Data URI gambar..." />
          <div id="soal-img-preview-wrap">
            ${draft.gambar ? `<img src="${esc(draft.gambar)}" class="img-preview" alt="Preview Gambar" />` : ''}
          </div>
        </div>

        <div class="form-group">
          <label>3. Soal / Pertanyaan Inti</label>
          <textarea class="form-control" id="soal-pertanyaan" required placeholder="Tulis pertanyaan inti di sini...">${esc(draft.pertanyaan)}</textarea>
        </div>

        <div class="form-group">
          <label>4. Pilihan Jawaban & Kunci Jawaban</label>
          <div id="soal-dynamic-options" style="border:1px solid var(--border);border-radius:8px;padding:12px;background:var(--surface-2);"></div>
        </div>

        <div class="form-group">
          <label>Pembahasan (Opsional)</label>
          <textarea class="form-control" id="soal-pembahasan">${esc(draft.pembahasan)}</textarea>
        </div>

        <div class="flex-row" style="justify-content:flex-end;">
          <button class="btn btn-primary" type="submit">Simpan Butir Soal</button>
        </div>
      </form>
    `, (body) => {
      const tipeSel = body.querySelector('#soal-tipe-sel');
      const jmlOpsiWrap = body.querySelector('#wrap-jumlah-opsi');
      const jmlOpsiSel = body.querySelector('#soal-jml-opsi');
      const dynArea = body.querySelector('#soal-dynamic-options');
      const imgFile = body.querySelector('#soal-img-file');
      const imgUrl = body.querySelector('#soal-img-url');
      const imgClear = body.querySelector('#soal-img-clear');
      const imgPreviewWrap = body.querySelector('#soal-img-preview-wrap');

      const updateImgPreview = (val) => {
        draft.gambar = val.trim();
        imgUrl.value = draft.gambar;
        imgClear.style.display = draft.gambar ? '' : 'none';
        imgPreviewWrap.innerHTML = draft.gambar ? `<img src="${esc(draft.gambar)}" class="img-preview" alt="Preview Gambar" />` : '';
      };

      imgFile.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => updateImgPreview(String(reader.result || ''));
        reader.readAsDataURL(file);
      };
      imgUrl.oninput = (e) => updateImgPreview(e.target.value);
      imgClear.onclick = () => {
        imgFile.value = '';
        updateImgPreview('');
      };

      const renderDynamicOptions = () => {
        const tipe = tipeSel.value;
        draft.tipe = tipe;
        jmlOpsiWrap.style.display = (tipe === 'pg' || tipe === 'pg_kompleks') ? '' : 'none';

        if (tipe === 'pg' || tipe === 'pg_kompleks') {
          const count = Number(jmlOpsiSel.value || 5);
          draft.jumlah_opsi = count;
          const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, count);
          const chosenKeys = new Set(String(draft.kunci || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean));
          if (tipe === 'pg' && chosenKeys.size === 0) chosenKeys.add('A');

          dynArea.innerHTML = `
            <div class="text-sm text-muted mb-2">
              ${tipe === 'pg' ? 'Pilih 1 kunci jawaban benar.' : 'Centang semua kunci jawaban benar (bisa lebih dari 1).'}
            </div>
            ${letters.map(l => `
              <div class="flex-row mb-2" style="align-items:center;">
                <label style="min-width:74px;margin:0;display:flex;align-items:center;gap:6px;cursor:pointer;">
                  <input type="${tipe === 'pg' ? 'radio' : 'checkbox'}" name="dyn_kunci" class="dyn-kunci-input" value="${l}" ${chosenKeys.has(l) ? 'checked' : ''} />
                  <strong>Opsi ${l}</strong>
                </label>
                <input class="form-control dyn-opsi-input" style="flex:1;" data-letter="${l}" value="${esc(draft.opsi[l] || '')}" placeholder="Isi teks pilihan ${l}..." />
              </div>
            `).join('')}
          `;
          dynArea.querySelectorAll('.dyn-opsi-input').forEach(inp => {
            inp.oninput = () => { draft.opsi[inp.dataset.letter] = inp.value; };
          });
          dynArea.querySelectorAll('.dyn-kunci-input').forEach(inp => {
            inp.onchange = () => {
              const checked = [...dynArea.querySelectorAll('.dyn-kunci-input:checked')].map(c => c.value);
              draft.kunci = checked.join(',');
            };
          });
          return;
        }

        if (tipe === 'menjodohkan') {
          const letters = draft.matchRows.map((_, i) => String.fromCharCode(65 + i));
          dynArea.innerHTML = `
            <div class="flex-row mb-2" style="justify-content:space-between;">
              <span class="text-sm text-muted">Isi Premis (kiri), Pasangan (kanan), dan Kunci pasangannya.</span>
              <button type="button" class="btn btn-sm" id="btn-add-match-row" ${draft.matchRows.length >= 5 ? 'disabled' : ''}>+ Tambah Pasangan</button>
            </div>
            ${draft.matchRows.map((row, idx) => `
              <div class="dynamic-row">
                <input class="form-control match-premis" data-idx="${idx}" value="${esc(row.premis)}" placeholder="Premis ${idx + 1}" />
                <input class="form-control match-pasangan" data-idx="${idx}" value="${esc(row.pasangan)}" placeholder="Pasangan ${String.fromCharCode(65 + idx)}" />
                <select class="form-control match-kunci" data-idx="${idx}">
                  ${letters.map(l => `<option value="${l}" ${row.kunci === l ? 'selected' : ''}>${idx + 1} &rarr; ${l}</option>`).join('')}
                </select>
                <button type="button" class="btn btn-sm btn-danger match-del" data-idx="${idx}" ${draft.matchRows.length <= 2 ? 'disabled' : ''}>Hapus</button>
              </div>
            `).join('')}
          `;
          dynArea.querySelectorAll('.match-premis').forEach(inp => {
            inp.oninput = () => { draft.matchRows[Number(inp.dataset.idx)].premis = inp.value; };
          });
          dynArea.querySelectorAll('.match-pasangan').forEach(inp => {
            inp.oninput = () => { draft.matchRows[Number(inp.dataset.idx)].pasangan = inp.value; };
          });
          dynArea.querySelectorAll('.match-kunci').forEach(sel => {
            sel.onchange = () => { draft.matchRows[Number(sel.dataset.idx)].kunci = sel.value; };
          });
          dynArea.querySelectorAll('.match-del').forEach(btn => {
            btn.onclick = () => {
              draft.matchRows.splice(Number(btn.dataset.idx), 1);
              renderDynamicOptions();
            };
          });
          const addBtn = dynArea.querySelector('#btn-add-match-row');
          if (addBtn) {
            addBtn.onclick = () => {
              const nextLetter = String.fromCharCode(65 + draft.matchRows.length);
              draft.matchRows.push({ premis: '', pasangan: '', kunci: nextLetter });
              renderDynamicOptions();
            };
          }
          return;
        }

        if (tipe === 'bs_3') {
          dynArea.innerHTML = `
            <div class="text-sm text-muted mb-2">B-S Bertingkat: 1 soal terdiri dari 3 pernyataan, masing-masing bernilai Benar (B) atau Salah (S).</div>
            ${[0, 1, 2].map(idx => `
              <div class="bs-editor-row">
                <strong>P${idx + 1}.</strong>
                <input class="form-control bs-stmt-input" data-idx="${idx}" value="${esc(draft.bsPernyataan[idx] || '')}" placeholder="Tulis pernyataan ke-${idx + 1}..." required />
                <div class="flex-row">
                  <label style="cursor:pointer;"><input type="radio" name="bs_kunci_${idx}" class="bs-kunci-radio" data-idx="${idx}" value="B" ${draft.bsKunci[idx] !== 'S' ? 'checked' : ''} /> Benar (B)</label>
                  <label style="cursor:pointer;"><input type="radio" name="bs_kunci_${idx}" class="bs-kunci-radio" data-idx="${idx}" value="S" ${draft.bsKunci[idx] === 'S' ? 'checked' : ''} /> Salah (S)</label>
                </div>
              </div>
            `).join('')}
          `;
          dynArea.querySelectorAll('.bs-stmt-input').forEach(inp => {
            inp.oninput = () => { draft.bsPernyataan[Number(inp.dataset.idx)] = inp.value; };
          });
          dynArea.querySelectorAll('.bs-kunci-radio').forEach(r => {
            r.onchange = () => { draft.bsKunci[Number(r.dataset.idx)] = r.value; };
          });
        }
      };

      tipeSel.onchange = renderDynamicOptions;
      jmlOpsiSel.onchange = renderDynamicOptions;
      renderDynamicOptions();

      body.querySelector('#soal-form').onsubmit = async (e) => {
        e.preventDefault();
        const tipe = tipeSel.value;
        const stimulus = body.querySelector('#soal-stimulus').value.trim();
        const pertanyaan = body.querySelector('#soal-pertanyaan').value.trim();
        const pembahasan = body.querySelector('#soal-pembahasan').value.trim();
        const bobot = Number(body.querySelector('#soal-bobot').value || 10);

        const extra_data = {};
        if (stimulus) extra_data.stimulus = stimulus;

        let jumlah_opsi = Number(jmlOpsiSel.value || 5);
        let opsi_a = '', opsi_b = '', opsi_c = '', opsi_d = '', opsi_e = '';
        let kunci_jawaban = '';

        if (tipe === 'pg' || tipe === 'pg_kompleks') {
          opsi_a = draft.opsi.A || '';
          opsi_b = draft.opsi.B || '';
          opsi_c = draft.opsi.C || '';
          opsi_d = draft.opsi.D || '';
          opsi_e = draft.opsi.E || '';
          const checked = [...dynArea.querySelectorAll('.dyn-kunci-input:checked')].map(c => c.value);
          kunci_jawaban = checked.join(',');
          if (!kunci_jawaban) return toast('Pilih minimal 1 kunci jawaban!', 'error');
        } else if (tipe === 'menjodohkan') {
          extra_data.premis = draft.matchRows.map(r => r.premis.trim());
          extra_data.pasangan = draft.matchRows.map(r => r.pasangan.trim());
          if (extra_data.premis.some(x => !x) || extra_data.pasangan.some(x => !x)) {
            return toast('Semua premis dan pasangan menjodohkan wajib diisi!', 'error');
          }
          jumlah_opsi = draft.matchRows.length;
          opsi_a = extra_data.pasangan[0] || '';
          opsi_b = extra_data.pasangan[1] || '';
          opsi_c = extra_data.pasangan[2] || '';
          opsi_d = extra_data.pasangan[3] || '';
          opsi_e = extra_data.pasangan[4] || '';
          kunci_jawaban = draft.matchRows.map((r, i) => `${i + 1}:${r.kunci}`).join(',');
        } else if (tipe === 'bs_3') {
          extra_data.mode = 'pernyataan';
          extra_data.pernyataan = draft.bsPernyataan.map(s => s.trim());
          if (extra_data.pernyataan.some(x => !x)) {
            return toast('Ketiga pernyataan B-S bertingkat wajib diisi!', 'error');
          }
          jumlah_opsi = 3;
          opsi_a = extra_data.pernyataan[0];
          opsi_b = extra_data.pernyataan[1];
          opsi_c = extra_data.pernyataan[2];
          kunci_jawaban = `1:${draft.bsKunci[0] || 'B'},2:${draft.bsKunci[1] || 'B'},3:${draft.bsKunci[2] || 'B'}`;
        }

        const payload = {
          jadwal_id: Number(state.selectedJadwalId),
          tipe,
          jumlah_opsi,
          pertanyaan,
          gambar: draft.gambar,
          opsi_a, opsi_b, opsi_c, opsi_d, opsi_e,
          extra_data,
          kunci_jawaban,
          bobot,
          pembahasan
        };

        try {
          if (existing) await api(`/api/soal/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
          else await api('/api/soal', { method: 'POST', body: JSON.stringify(payload) });
          toast('Soal berhasil disimpan.', 'success');
          closeModal();
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  }

  function showImportWordModal() {
    if (!state.selectedJadwalId) {
      return toast('Buat/pilih jadwal ujian terlebih dahulu.', 'warning');
    }
    openModal('Impor Soal dari MS Word (.docx)', `
      <p class="text-sm text-muted">Unggah file <code>.docx</code> yang telah diisi sesuai <strong>Template MS Word SmartCBT</strong> (termasuk gambar di dalamnya), atau tempel teks format template secara langsung.</p>
      <div class="form-group">
        <label>Unggah File MS Word (.docx)</label>
        <input type="file" accept=".docx" class="form-control" id="word-docx-file" />
      </div>
      <div class="form-group">
        <label>Atau Tempel Teks Format Template Word</label>
        <textarea class="form-control" id="word-raw-text" rows="7" placeholder="=== SOAL ===&#10;TIPE: PG&#10;PERNYATAAN: ...&#10;SOAL: ...&#10;A: ...&#10;B: ...&#10;KUNCI: A"></textarea>
      </div>
      <div class="flex-row" style="justify-content:flex-end;">
        <button class="btn btn-primary" id="btn-run-word-import">Impor ke Bank Soal</button>
      </div>
    `, (body) => {
      let fileBase64 = '';
      body.querySelector('#word-docx-file').onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => { fileBase64 = String(reader.result || ''); };
        reader.readAsDataURL(f);
      };
      body.querySelector('#btn-run-word-import').onclick = async () => {
        const text = body.querySelector('#word-raw-text').value.trim();
        if (!fileBase64 && !text) {
          return toast('Pilih file .docx atau tempel teks soal terlebih dahulu.', 'warning');
        }
        try {
          const res = await api('/api/soal/import-word', {
            method: 'POST',
            body: JSON.stringify({
              jadwal_id: Number(state.selectedJadwalId),
              fileBase64: fileBase64 || undefined,
              text: fileBase64 ? undefined : text
            })
          });
          toast(res.message, 'success');
          closeModal();
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  }

  function bindSoalEvents() {
    document.getElementById('soal-jadwal-select').onchange = async (e) => {
      state.selectedJadwalId = e.target.value;
      await loadTabData();
      render();
    };
    document.getElementById('btn-add-soal').onclick = () => showSoalModal();
    document.getElementById('btn-import-word').onclick = () => showImportWordModal();
    document.getElementById('btn-dl-word-tpl').onclick = async () => {
      try {
        const res = await api('/api/soal/template-word', { raw: true });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Template_Soal_SmartCBT.docx';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { toast(err.message, 'error'); }
    };
    document.getElementById('btn-export-word').onclick = async () => {
      if (!state.selectedJadwalId) return toast('Pilih jadwal terlebih dahulu.', 'warning');
      try {
        const res = await api(`/api/soal/export-word?jadwal_id=${state.selectedJadwalId}`, { raw: true });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Bank_Soal_Jadwal_${state.selectedJadwalId}.docx`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { toast(err.message, 'error'); }
    };
    document.querySelectorAll('.btn-edit-soal').forEach(btn => {
      btn.onclick = () => showSoalModal(state.soalList.find(x => x.id === Number(btn.dataset.id)));
    });
    document.querySelectorAll('.btn-del-soal').forEach(btn => {
      btn.onclick = () => confirmModal('Hapus butir soal ini?', async () => {
        try {
          await api(`/api/soal/${btn.dataset.id}`, { method: 'DELETE' });
          toast('Soal dihapus.', 'success');
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  // ============================================================================
  // ANALISIS BUTIR SOAL & REKAP NILAI
  // ============================================================================
  function renderAnalisis() {
    const data = state.analisisData;
    const st = data?.statistik || {};
    return `
      <div class="card no-print">
        <div class="card-header">
          <h2 class="card-title">Rekap Nilai, Monitoring & Analisis Butir Soal</h2>
          <div class="flex-row">
            <select class="form-control" style="width:auto;max-width:340px;" id="analisis-jadwal-select">
              ${state.jadwal.map(j => `<option value="${j.id}" ${String(j.id) === String(state.selectedJadwalId) ? 'selected' : ''}>${esc(j.nama_ujian)}</option>`).join('')}
            </select>
            <button class="btn" id="btn-refresh-analisis">Refresh</button>
            <button class="btn btn-success" id="btn-export-nilai-xlsx">Export Excel</button>
            <button class="btn btn-primary" id="btn-print-analisis">Cetak PDF</button>
          </div>
        </div>
      </div>
      ${!data ? '<div class="card">Pilih jadwal tes untuk melihat analisis.</div>' : `
        <div class="stats-grid">
          <div class="stat-card"><div class="stat-label">Peserta Selesai</div><div class="stat-value">${st.jumlah_peserta}</div></div>
          <div class="stat-card"><div class="stat-label">Rata-rata (Mean)</div><div class="stat-value">${st.rata_rata}</div></div>
          <div class="stat-card"><div class="stat-label">Tertinggi / Terendah</div><div class="stat-value">${st.nilai_tertinggi} / ${st.nilai_terendah}</div></div>
          <div class="stat-card"><div class="stat-label">Simpangan Baku</div><div class="stat-value">${st.standar_deviasi}</div></div>
          <div class="stat-card"><div class="stat-label">Ketuntasan KKM</div><div class="stat-value">${st.persen_tuntas}%</div></div>
        </div>

        ${(data.sesi_aktif || []).length > 0 ? `
          <div class="card no-print">
            <h3 class="card-title mb-2">Monitoring Peserta Sedang Mengerjakan (${data.sesi_aktif.length})</h3>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Nama</th><th>Kelas / Ruang</th><th>Pelanggaran</th><th>Status Kunci</th><th>Aksi</th></tr></thead>
                <tbody>
                  ${data.sesi_aktif.map(sa => `
                    <tr>
                      <td><strong>${esc(sa.siswa_nama)}</strong></td>
                      <td>${esc(sa.kelas)} / ${esc(sa.ruang)}</td>
                      <td><span class="badge ${sa.jumlah_pelanggaran > 0 ? 'badge-warning' : 'badge-success'}">${sa.jumlah_pelanggaran}x</span></td>
                      <td>${sa.is_locked ? `<span class="badge badge-danger">TERKUNCI: ${esc(sa.alasan_kunci)}</span>` : '<span class="badge badge-success">Aktif</span>'}</td>
                      <td>
                        <div class="flex-row">
                          ${sa.is_locked ? `<button class="btn btn-sm btn-warning btn-unlock-sesi" data-id="${sa.sesi_id || sa.id}">Buka Kunci</button>` : ''}
                          <button class="btn btn-sm btn-danger btn-reset-sesi" data-id="${sa.sesi_id || sa.id}">Reset Sesi</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : ''}

        <div class="card">
          <h3 class="card-title mb-2">Rekap Nilai & Matriks Jawaban Siswa</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Peringkat</th><th>NIS</th><th>Nama Siswa</th><th>Kelas</th><th>Benar</th><th>Salah</th><th>Nilai Akhir</th><th>Status</th><th class="no-print">Aksi</th></tr></thead>
              <tbody>
                ${data.rekap_siswa.length === 0 ? '<tr><td colspan="9" class="text-muted">Belum ada peserta selesai.</td></tr>' :
                  data.rekap_siswa.map(r => `
                    <tr>
                      <td>#${r.peringkat}</td>
                      <td>${esc(r.nis || '-')}</td>
                      <td><strong>${esc(r.nama)}</strong></td>
                      <td>${esc(r.kelas || '-')}</td>
                      <td>${r.jumlah_benar}</td>
                      <td>${r.jumlah_salah}</td>
                      <td><strong>${r.nilai_akhir}</strong></td>
                      <td><span class="badge ${r.tuntas ? 'badge-success' : 'badge-danger'}">${r.tuntas ? 'Tuntas' : 'Belum Tuntas'}</span></td>
                      <td class="no-print"><button class="btn btn-sm btn-danger btn-reset-sesi" data-id="${r.sesi_id}">Reset</button></td>
                    </tr>
                  `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <h3 class="card-title mb-2">Analisis Butir Soal (Tingkat Kesukaran & Daya Pembeda)</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>No</th><th>Tipe</th><th>Kunci</th><th>Kesukaran (P)</th><th>Daya Pembeda (D)</th><th>Distribusi Opsi</th><th>Rekomendasi</th></tr></thead>
              <tbody>
                ${data.analisis_butir.map(b => `
                  <tr>
                    <td><strong>${b.no}</strong></td>
                    <td>${esc(b.tipe)}</td>
                    <td><code>${esc(b.kunci_jawaban)}</code></td>
                    <td>${b.indeks_kesukaran} <span class="badge badge-primary">${esc(b.kategori_kesukaran)}</span></td>
                    <td>${b.daya_pembeda} <span class="badge badge-warning">${esc(b.kategori_daya_pembeda)}</span></td>
                    <td class="text-sm">${['A', 'B', 'C', 'D', 'E'].slice(0, b.jumlah_opsi).map(k => `${k}:${b.distribusi_opsi[k]?.count || 0}`).join(' | ')}</td>
                    <td><span class="badge ${b.rekomendasi.includes('Diterima') ? 'badge-success' : b.rekomendasi.includes('Revisi') ? 'badge-warning' : 'badge-danger'}">${esc(b.rekomendasi)}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;
  }

  function bindAnalisisEvents() {
    document.getElementById('analisis-jadwal-select').onchange = async (e) => {
      state.selectedJadwalId = e.target.value;
      await loadTabData();
      render();
    };
    document.getElementById('btn-refresh-analisis').onclick = async () => {
      await loadTabData();
      render();
    };
    document.getElementById('btn-print-analisis').onclick = () => window.print();
    document.getElementById('btn-export-nilai-xlsx').onclick = async () => {
      if (!state.analisisData) return;
      const cfg = state.pengaturan;
      try {
        const res = await api('/api/siswa/export-xlsx', {
          method: 'POST',
          raw: true,
          body: JSON.stringify({
            title: `REKAP NILAI - ${state.analisisData.jadwal.nama_ujian}`,
            subtitle: cfg.nama_sekolah || '',
            sheetName: 'Rekap Nilai',
            columns: [
              { label: 'Peringkat', align: 'center' },
              { label: 'NIS', align: 'center' },
              { label: 'Nama Siswa', align: 'left' },
              { label: 'Kelas', align: 'center' },
              { label: 'Benar', align: 'center' },
              { label: 'Salah', align: 'center' },
              { label: 'Nilai Akhir', align: 'center' },
              { label: 'Ketuntasan', align: 'center' }
            ],
            rows: state.analisisData.rekap_siswa.map(r => [r.peringkat, r.nis, r.nama, r.kelas, r.jumlah_benar, r.jumlah_salah, r.nilai_akhir, r.tuntas ? 'Tuntas' : 'Belum Tuntas']),
            includeSignature: true,
            kotaTanggal: cfg.kota_tanggal,
            kepalaSekolah: cfg.ketua_nama,
            filename: 'Rekap_Nilai_CBT.xlsx'
          })
        });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Rekap_Nilai_CBT.xlsx';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { toast(err.message, 'error'); }
    };
    document.querySelectorAll('.btn-unlock-sesi').forEach(btn => {
      btn.onclick = async () => {
        try {
          const res = await api('/api/ujian/unlock', { method: 'POST', body: JSON.stringify({ sesi_id: Number(btn.dataset.id) }) });
          toast(res.message, 'success');
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    });
    document.querySelectorAll('.btn-reset-sesi').forEach(btn => {
      btn.onclick = () => confirmModal('Reset sesi ujian siswa ini? Semua jawaban siswa pada sesi ini akan dihapus.', async () => {
        try {
          const res = await api('/api/ujian/reset', { method: 'POST', body: JSON.stringify({ sesi_id: Number(btn.dataset.id) }) });
          toast(res.message, 'success');
          await loadTabData();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  // ============================================================================
  // PENGATURAN & ANTI-CHEAT
  // ============================================================================
  function renderPengaturan() {
    const c = state.pengaturan;
    const logoKiri = c.logo_kiri || state.defaults.logo_kiri || '';
    const logoKanan = c.logo_kanan || state.defaults.logo_kanan || '';
    return `
      <div class="card">
        <h2 class="card-title mb-2">Pengaturan Instansi, Logo & Keamanan Anti-Cheat</h2>
        <div class="kop-preview">
          <img id="kop-prev-kiri" src="${esc(logoKiri)}" alt="Logo Pemda (Kiri)" />
          <div>
            <div style="font-weight:800;font-size:1.05rem;">${esc(c.nama_sekolah || 'NAMA SEKOLAH')}</div>
            <div class="text-sm">${esc(c.nama_tes || 'NAMA PENILAIAN')}</div>
            <div class="text-sm text-muted">${esc(c.alamat_sekretariat || '')}</div>
          </div>
          <img id="kop-prev-kanan" src="${esc(logoKanan)}" alt="Logo Sekolah (Kanan)" />
        </div>
        <form id="pengaturan-form">
          <div class="form-grid">
            <div class="img-upload-box">
              <label style="display:block;font-weight:700;font-size:0.86rem;margin-bottom:6px;">Logo Pemda (Kiri)</label>
              <div class="flex-row">
                <input type="file" accept="image/*" id="upload-logo-kiri" />
                <button type="button" class="btn btn-sm" id="reset-logo-kiri">Reset Default</button>
              </div>
              <input class="form-control mt-2" name="logo_kiri" id="input-logo-kiri" value="${esc(logoKiri)}" placeholder="URL atau Data URI Logo Pemda..." />
              <img id="prev-logo-kiri" src="${esc(logoKiri)}" class="img-preview" style="max-height:90px;" alt="Preview Logo Pemda" />
            </div>
            <div class="img-upload-box">
              <label style="display:block;font-weight:700;font-size:0.86rem;margin-bottom:6px;">Logo Sekolah (Kanan)</label>
              <div class="flex-row">
                <input type="file" accept="image/*" id="upload-logo-kanan" />
                <button type="button" class="btn btn-sm" id="reset-logo-kanan">Reset Default</button>
              </div>
              <input class="form-control mt-2" name="logo_kanan" id="input-logo-kanan" value="${esc(logoKanan)}" placeholder="URL atau Data URI Logo Sekolah..." />
              <img id="prev-logo-kanan" src="${esc(logoKanan)}" class="img-preview" style="max-height:90px;" alt="Preview Logo Sekolah" />
            </div>
          </div>
          <div class="form-grid">
            <div class="form-group"><label>Nama Sekolah / Instansi</label><input class="form-control" name="nama_sekolah" value="${esc(c.nama_sekolah || '')}" /></div>
            <div class="form-group"><label>Nama Penilaian / Tes</label><input class="form-control" name="nama_tes" value="${esc(c.nama_tes || '')}" /></div>
            <div class="form-group"><label>Tahun Ajaran</label><input class="form-control" name="tahun_ajaran" value="${esc(c.tahun_ajaran || '')}" /></div>
            <div class="form-group"><label>Semester</label><input class="form-control" name="semester" value="${esc(c.semester || '')}" /></div>
            <div class="form-group"><label>Ketua Panitia</label><input class="form-control" name="ketua_nama" value="${esc(c.ketua_nama || '')}" /></div>
            <div class="form-group"><label>NIP Ketua</label><input class="form-control" name="ketua_nip" value="${esc(c.ketua_nip || '')}" /></div>
            <div class="form-group"><label>Kota & Tanggal</label><input class="form-control" name="kota_tanggal" value="${esc(c.kota_tanggal || '')}" /></div>
            <div class="form-group"><label>Maksimal Toleransi Pelanggaran</label><input class="form-control" type="number" min="1" max="20" name="max_violations" value="${c.max_violations ?? 3}" /></div>
          </div>
          <div class="form-group"><label>Alamat Sekretariat</label><input class="form-control" name="alamat_sekretariat" value="${esc(c.alamat_sekretariat || '')}" /></div>
          <div class="form-grid">
            <label><input type="checkbox" name="anti_cheat_aktif" ${c.anti_cheat_aktif ? 'checked' : ''} /> Aktifkan Anti-Cheat Engine</label>
            <label><input type="checkbox" name="block_tab_switch" ${c.block_tab_switch ? 'checked' : ''} /> Deteksi Pindah Tab / Kehilangan Fokus</label>
            <label><input type="checkbox" name="block_copy_paste" ${c.block_copy_paste ? 'checked' : ''} /> Blokir Copy / Paste / Klik Kanan</label>
            <label><input type="checkbox" name="block_shortcuts" ${c.block_shortcuts ? 'checked' : ''} /> Blokir Shortcut Browser</label>
            <label><input type="checkbox" name="watermark_aktif" ${c.watermark_aktif ? 'checked' : ''} /> Tampilkan Watermark Identitas Siswa</label>
          </div>
          <div class="flex-row mt-3" style="justify-content:flex-end;"><button class="btn btn-primary" type="submit">Simpan Pengaturan</button></div>
        </form>
      </div>
    `;
  }

  function bindPengaturanEvents() {
    const wireLogo = (fileId, inputId, prevId, kopPrevId, resetId, defaultVal) => {
      const fileEl = document.getElementById(fileId);
      const inputEl = document.getElementById(inputId);
      const prevEl = document.getElementById(prevId);
      const kopPrevEl = document.getElementById(kopPrevId);
      const resetEl = document.getElementById(resetId);

      const syncPreview = (val) => {
        inputEl.value = val;
        if (prevEl) prevEl.src = val || defaultVal;
        if (kopPrevEl) kopPrevEl.src = val || defaultVal;
      };

      fileEl.onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => syncPreview(String(reader.result || ''));
        reader.readAsDataURL(f);
      };
      inputEl.oninput = (e) => syncPreview(e.target.value.trim());
      resetEl.onclick = () => {
        fileEl.value = '';
        syncPreview(defaultVal);
      };
    };

    wireLogo('upload-logo-kiri', 'input-logo-kiri', 'prev-logo-kiri', 'kop-prev-kiri', 'reset-logo-kiri', state.defaults.logo_kiri || '');
    wireLogo('upload-logo-kanan', 'input-logo-kanan', 'prev-logo-kanan', 'kop-prev-kanan', 'reset-logo-kanan', state.defaults.logo_kanan || '');

    document.getElementById('pengaturan-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.assign({}, state.pengaturan, Object.fromEntries(fd.entries()));
      ['anti_cheat_aktif', 'block_tab_switch', 'block_copy_paste', 'block_shortcuts', 'watermark_aktif'].forEach(k => {
        payload[k] = fd.get(k) === 'on' ? 1 : 0;
      });
      try {
        const res = await api('/api/pengaturan', { method: 'PUT', body: JSON.stringify(payload) });
        state.pengaturan = res.pengaturan;
        toast(res.message, 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  // ============================================================================
  // BACKUP & RESTORE
  // ============================================================================
  function renderBackup() {
    return `
      <div class="card">
        <h2 class="card-title mb-2">Backup & Restore Database (JSON & SQL)</h2>
        <div class="flex-row mb-2">
          <button class="btn btn-primary" id="btn-dl-json">Unduh Backup .JSON</button>
          <button class="btn btn-success" id="btn-dl-sql">Unduh Backup .SQL</button>
          <button class="btn" id="btn-preview-sql">Preview SQL Dump</button>
        </div>
        ${state.user.role === 'admin' ? `
          <hr style="border:none;border-top:1px solid var(--border);margin:18px 0;" />
          <div class="form-grid">
            <div class="form-group">
              <label>Restore dari File JSON</label>
              <input type="file" accept=".json" class="form-control" id="restore-json-file" />
            </div>
            <div class="form-group">
              <label>Restore dari File SQL</label>
              <input type="file" accept=".sql" class="form-control" id="restore-sql-file" />
            </div>
          </div>
        ` : '<p class="text-sm text-muted">Hanya Admin yang dapat melakukan Restore database.</p>'}
        <div id="backup-preview-box"></div>
      </div>
    `;
  }

  function bindBackupEvents() {
    const downloadAuthFile = async (endpoint, filename) => {
      try {
        const res = await api(endpoint, { raw: true });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { toast(err.message, 'error'); }
    };
    document.getElementById('btn-dl-json').onclick = () => downloadAuthFile('/api/backup/json', `backup_cbt_${new Date().toISOString().slice(0, 10)}.json`);
    document.getElementById('btn-dl-sql').onclick = () => downloadAuthFile('/api/backup/sql', `backup_cbt_${new Date().toISOString().slice(0, 10)}.sql`);
    document.getElementById('btn-preview-sql').onclick = async () => {
      try {
        const res = await api('/api/backup/sql', { raw: true });
        const text = await res.text();
        document.getElementById('backup-preview-box').innerHTML = `<pre style="max-height:360px;overflow:auto;padding:12px;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;font-size:0.8rem;">${esc(text)}</pre>`;
      } catch (err) { toast(err.message, 'error'); }
    };
    const jsonInput = document.getElementById('restore-json-file');
    if (jsonInput) {
      jsonInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const text = await file.text();
        confirmModal(`Restore database dari ${file.name}? Data saat ini akan ditimpa.`, async () => {
          try {
            const res = await api('/api/restore/json', { method: 'POST', body: text });
            toast(res.message, 'success');
          } catch (err) { toast(err.message, 'error'); }
        });
      };
    }
    const sqlInput = document.getElementById('restore-sql-file');
    if (sqlInput) {
      sqlInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const text = await file.text();
        confirmModal(`Eksekusi script SQL dari ${file.name}?`, async () => {
          try {
            const res = await api('/api/restore/sql', { method: 'POST', body: JSON.stringify({ sql: text }) });
            toast(res.message, 'success');
          } catch (err) { toast(err.message, 'error'); }
        });
      };
    }
  }

  // ============================================================================
  // SISWA PORTAL & RUANG UJIAN
  // ============================================================================
  function renderSiswaPortal() {
    if (state.exam) return renderExamRoom();
    return `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Daftar Ujian Tersedia untuk Anda</h2>
          <button class="btn btn-sm" id="btn-refresh-ujian">Refresh Daftar</button>
        </div>
        ${state.ujianTersedia.length === 0 ? '<p class="text-muted">Belum ada jadwal ujian aktif untuk kelas Anda.</p>' : `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Nama Ujian</th><th>Mapel</th><th>Guru</th><th>Soal / Durasi</th><th>Status</th><th>Nilai</th><th>Aksi</th></tr></thead>
              <tbody>
                ${state.ujianTersedia.map(u => `
                  <tr>
                    <td><strong>${esc(u.nama_ujian)}</strong></td>
                    <td>${esc(u.mapel_nama)}</td>
                    <td>${esc(u.guru_nama || '-')}</td>
                    <td>${u.jumlah_soal} soal / ${u.durasi_menit} mnt</td>
                    <td><span class="badge ${u.sesi_status === 'selesai' ? 'badge-success' : u.sesi_status === 'sedang_mengerjakan' ? 'badge-warning' : 'badge-primary'}">${esc(u.sesi_status)}</span></td>
                    <td><strong>${u.sesi_status === 'selesai' ? (u.nilai_akhir ?? 0) : '-'}</strong></td>
                    <td>
                      ${u.sesi_status === 'selesai' ? '<span class="text-sm text-muted">Selesai</span>' :
                        `<button class="btn btn-sm btn-primary btn-start-exam" data-id="${u.id}" data-resume="${u.sesi_status === 'sedang_mengerjakan' ? '1' : '0'}">${u.sesi_status === 'sedang_mengerjakan' ? 'Lanjutkan Ujian' : 'Mulai Ujian'}</button>`}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  function bindSiswaPortalEvents() {
    if (state.exam) {
      bindExamEvents();
      return;
    }
    const refBtn = document.getElementById('btn-refresh-ujian');
    if (refBtn) refBtn.onclick = async () => { await loadTabData(); render(); };

    document.querySelectorAll('.btn-start-exam').forEach(btn => {
      btn.onclick = () => {
        const jadwalId = Number(btn.dataset.id);
        const isResume = btn.dataset.resume === '1';
        if (isResume) {
          startExamSession(jadwalId, '');
        } else {
          openModal('Masukkan Token Ujian', `
            <form id="token-form">
              <div class="form-group">
                <label>Token Ujian (diberikan oleh pengawas/guru)</label>
                <input class="form-control" id="exam-token-input" required placeholder="Contoh: INF2026" style="text-transform:uppercase;" />
              </div>
              <div class="flex-row" style="justify-content:flex-end;">
                <button class="btn btn-primary" type="submit">Verifikasi & Mulai</button>
              </div>
            </form>
          `, (body) => {
            body.querySelector('#token-form').onsubmit = (e) => {
              e.preventDefault();
              const tk = body.querySelector('#exam-token-input').value;
              closeModal();
              startExamSession(jadwalId, tk);
            };
          });
        }
      };
    });
  }

  async function startExamSession(jadwal_id, token) {
    try {
      const res = await api('/api/ujian/mulai', {
        method: 'POST',
        body: JSON.stringify({ jadwal_id, token })
      });
      const answers = new Map();
      const ragu = new Map();
      for (const j of (res.jawaban || [])) {
        answers.set(j.soal_id, j.jawaban || '');
        ragu.set(j.soal_id, j.ragu_ragu === 1);
      }
      const startMs = new Date(res.sesi.waktu_mulai).getTime();
      const endMs = startMs + (res.jadwal.durasi_menit * 60 * 1000);
      const remainingSec = Math.max(0, Math.floor((endMs - Date.now()) / 1000));

      state.exam = {
        jadwal: res.jadwal,
        sesi: res.sesi,
        soal: res.soal || [],
        pengaturan: res.pengaturan || state.pengaturan,
        answers,
        ragu,
        currentIdx: 0,
        fontSize: 16,
        remainingSec,
        timerId: null
      };
      setupExamListeners();
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  let examBlurHandler = null;
  let examContextHandler = null;
  let examKeyHandler = null;

  function cleanupExamListeners() {
    if (state.exam?.timerId) clearInterval(state.exam.timerId);
    if (examBlurHandler) document.removeEventListener('visibilitychange', examBlurHandler);
    if (examContextHandler) document.removeEventListener('contextmenu', examContextHandler);
    if (examKeyHandler) document.removeEventListener('keydown', examKeyHandler);
    examBlurHandler = null;
    examContextHandler = null;
    examKeyHandler = null;
  }

  function setupExamListeners() {
    cleanupExamListeners();
    const ex = state.exam;
    if (!ex) return;

    ex.timerId = setInterval(() => {
      if (!state.exam) return;
      state.exam.remainingSec = Math.max(0, state.exam.remainingSec - 1);
      const timerEl = document.getElementById('exam-timer-val');
      if (timerEl) {
        timerEl.textContent = formatSec(state.exam.remainingSec);
        if (state.exam.remainingSec <= 300) timerEl.classList.add('danger');
      }
      if (state.exam.remainingSec === 0) {
        submitExam(true);
      }
    }, 1000);

    const cfg = ex.pengaturan || {};
    if (cfg.anti_cheat_aktif) {
      if (cfg.block_tab_switch) {
        examBlurHandler = () => {
          if (document.hidden && state.exam && !state.exam.sesi.is_locked) {
            reportViolation('Pindah Tab / Minimize', 'Siswa meninggalkan tab ujian');
          }
        };
        document.addEventListener('visibilitychange', examBlurHandler);
      }
      if (cfg.block_copy_paste) {
        examContextHandler = (e) => e.preventDefault();
        document.addEventListener('contextmenu', examContextHandler);
      }
      if (cfg.block_shortcuts) {
        examKeyHandler = (e) => {
          if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'u', 'p'].includes(e.key.toLowerCase())) {
            e.preventDefault();
          }
        };
        document.addEventListener('keydown', examKeyHandler);
      }
    }
  }

  async function reportViolation(jenis, detail) {
    if (!state.exam) return;
    try {
      const res = await api('/api/ujian/pelanggaran', {
        method: 'POST',
        body: JSON.stringify({ sesi_id: state.exam.sesi.id, jenis, detail })
      });
      state.exam.sesi.jumlah_pelanggaran = res.jumlah_pelanggaran;
      if (res.is_locked) {
        state.exam.sesi.is_locked = 1;
        state.exam.sesi.alasan_kunci = res.alasan_kunci;
        render();
      } else {
        toast(`Peringatan Anti-Cheat (${res.jumlah_pelanggaran}/${res.max_violations}): ${jenis}`, 'warning');
      }
    } catch {}
  }

  function formatSec(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderQuestionBody(q, savedVal) {
    if (q.tipe === 'pg') {
      const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, q.jumlah_opsi || 5);
      return letters.map(l => {
        const text = q['opsi_' + l.toLowerCase()];
        if (!text) return '';
        const selected = savedVal === l;
        return `
          <label class="option-item ${selected ? 'selected' : ''}">
            <input type="radio" name="ans_pg" value="${l}" ${selected ? 'checked' : ''} />
            <span><strong>${l}.</strong> ${esc(text)}</span>
          </label>
        `;
      }).join('');
    }
    if (q.tipe === 'pg_kompleks') {
      const chosen = new Set(savedVal ? savedVal.split(',') : []);
      const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, q.jumlah_opsi || 5);
      return letters.map(l => {
        const text = q['opsi_' + l.toLowerCase()];
        if (!text) return '';
        const selected = chosen.has(l);
        return `
          <label class="option-item ${selected ? 'selected' : ''}">
            <input type="checkbox" class="ans-pg-kompleks" value="${l}" ${selected ? 'checked' : ''} />
            <span><strong>${l}.</strong> ${esc(text)}</span>
          </label>
        `;
      }).join('');
    }
    if (q.tipe === 'menjodohkan') {
      const premis = q.extra_parsed?.premis || [];
      const pasangan = q.extra_parsed?.pasangan || [];
      const pairMap = {};
      (savedVal ? savedVal.split(',') : []).forEach(p => {
        const [k, v] = p.split(':');
        if (k && v) pairMap[k] = v;
      });
      return `
        <div class="table-wrap">
          <table>
            <thead><tr><th>No</th><th>Premis / Pernyataan</th><th>Pasangan Jawaban</th></tr></thead>
            <tbody>
              ${premis.map((pr, i) => {
                const idx = String(i + 1);
                return `
                  <tr>
                    <td>${idx}</td>
                    <td>${esc(pr)}</td>
                    <td>
                      <select class="form-control ans-match-sel" data-idx="${idx}">
                        <option value="">-- Pilih --</option>
                        ${pasangan.map((ps, pi) => {
                          const letter = String.fromCharCode(65 + pi);
                          return `<option value="${letter}" ${pairMap[idx] === letter ? 'selected' : ''}>${letter}. ${esc(ps)}</option>`;
                        }).join('')}
                      </select>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
    if (q.tipe === 'bs_3') {
      if (q.extra_parsed?.mode === 'pernyataan') {
        const items = q.extra_parsed.pernyataan || [];
        const bsMap = {};
        (savedVal ? savedVal.split(',') : []).forEach(p => {
          const [k, v] = p.split(':');
          if (k && v) bsMap[k] = v;
        });
        return `
          <div class="table-wrap">
            <table>
              <thead><tr><th>No</th><th>Pernyataan</th><th>Benar</th><th>Salah</th></tr></thead>
              <tbody>
                ${items.map((st, i) => {
                  const idx = String(i + 1);
                  return `
                    <tr>
                      <td>${idx}</td>
                      <td>${esc(st)}</td>
                      <td><input type="radio" name="bs_${idx}" class="ans-bs3-radio" data-idx="${idx}" value="B" ${bsMap[idx] === 'B' ? 'checked' : ''} /></td>
                      <td><input type="radio" name="bs_${idx}" class="ans-bs3-radio" data-idx="${idx}" value="S" ${bsMap[idx] === 'S' ? 'checked' : ''} /></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      }
      return ['A', 'B', 'C'].map(l => {
        const text = q['opsi_' + l.toLowerCase()];
        if (!text) return '';
        const selected = savedVal === l;
        return `
          <label class="option-item ${selected ? 'selected' : ''}">
            <input type="radio" name="ans_pg" value="${l}" ${selected ? 'checked' : ''} />
            <span><strong>${l}.</strong> ${esc(text)}</span>
          </label>
        `;
      }).join('');
    }
    return '';
  }

  function renderExamRoom() {
    const ex = state.exam;
    const q = ex.soal[ex.currentIdx];
    const savedVal = ex.answers.get(q.id) || '';
    const isRagu = ex.ragu.get(q.id) || false;
    const cfg = ex.pengaturan || {};

    return `
      ${cfg.watermark_aktif ? `<div class="watermark-overlay">${esc(state.user.name)} &bull; ${esc(state.user.nip_nis || state.user.username)}</div>` : ''}
      ${ex.sesi.is_locked ? `
        <div class="lock-overlay">
          <div class="lock-card">
            <h2 style="color:var(--danger);margin-top:0;">Sesi Ujian Terkunci</h2>
            <p>${esc(ex.sesi.alasan_kunci || 'Pelanggaran Anti-Cheat terdeteksi.')}</p>
            <p class="text-sm text-muted">Silakan hubungi Pengawas Ruang untuk membuka kunci akses Anda.</p>
            <button class="btn btn-primary mt-2" id="btn-check-unlock">Cek Status Kunci</button>
          </div>
        </div>
      ` : ''}
      <div class="exam-header">
        <div>
          <strong style="font-size:1.05rem;">${esc(ex.jadwal.nama_ujian)}</strong>
          <div class="text-sm text-muted">${esc(ex.jadwal.mapel_nama)} &bull; Soal ${ex.currentIdx + 1} dari ${ex.soal.length}</div>
        </div>
        <div class="flex-row">
          <button class="btn btn-sm" id="font-dec">A-</button>
          <button class="btn btn-sm" id="font-reset">A</button>
          <button class="btn btn-sm" id="font-inc">A+</button>
          <div class="timer-box ${ex.remainingSec <= 300 ? 'danger' : ''}" id="exam-timer-val">${formatSec(ex.remainingSec)}</div>
        </div>
      </div>

      <div class="exam-layout">
        <div class="card" style="font-size:${ex.fontSize}px;">
          <div class="card-header">
            <span class="badge badge-primary">Soal No. ${ex.currentIdx + 1} (${esc(getTipeLabel(q.tipe))})</span>
            <label class="flex-row" style="cursor:pointer;">
              <input type="checkbox" id="ragu-checkbox" ${isRagu ? 'checked' : ''} />
              <span class="badge badge-warning">Ragu-ragu</span>
            </label>
          </div>
          ${q.extra_parsed?.stimulus ? `<div class="stimulus-box">${esc(q.extra_parsed.stimulus)}</div>` : ''}
          ${q.gambar ? `<img src="${esc(q.gambar)}" alt="Lampiran Soal" style="max-width:100%;max-height:280px;border-radius:8px;margin-bottom:14px;display:block;" />` : ''}
          <div style="margin-bottom:18px;font-weight:500;">${esc(q.pertanyaan)}</div>
          <div id="exam-options-area">${renderQuestionBody(q, savedVal)}</div>
          <div class="flex-row mt-3" style="justify-content:space-between;padding-top:14px;border-top:1px solid var(--border);">
            <button class="btn" id="btn-prev-q" ${ex.currentIdx === 0 ? 'disabled' : ''}>&larr; Sebelumnya</button>
            ${ex.currentIdx < ex.soal.length - 1 ?
              `<button class="btn btn-primary" id="btn-next-q">Selanjutnya &rarr;</button>` :
              `<button class="btn btn-success" id="btn-finish-exam">Selesai & Kumpulkan</button>`}
          </div>
        </div>

        <div class="card">
          <h3 class="card-title mb-2">Navigasi Nomor Soal</h3>
          <div class="question-nav-grid">
            ${ex.soal.map((sq, idx) => {
              const hasAns = Boolean(ex.answers.get(sq.id));
              const rg = ex.ragu.get(sq.id);
              const cls = rg ? 'ragu' : (hasAns ? 'answered' : '');
              return `<button class="q-num-btn ${cls} ${idx === ex.currentIdx ? 'current' : ''}" data-qidx="${idx}">${idx + 1}</button>`;
            }).join('')}
          </div>
          <button class="btn btn-success mt-3" style="width:100%;" id="btn-finish-exam-side">Selesai & Kumpulkan Ujian</button>
        </div>
      </div>
    `;
  }

  async function saveCurrentAnswer(jawabanStr) {
    const ex = state.exam;
    if (!ex) return;
    const q = ex.soal[ex.currentIdx];
    ex.answers.set(q.id, jawabanStr);
    const ragu = ex.ragu.get(q.id) || false;
    try {
      await api('/api/ujian/jawab', {
        method: 'POST',
        body: JSON.stringify({
          sesi_id: ex.sesi.id,
          soal_id: q.id,
          jawaban: jawabanStr,
          ragu_ragu: ragu
        })
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function submitExam(auto = false) {
    const ex = state.exam;
    if (!ex) return;
    const sesiId = ex.sesi.id;
    try {
      const res = await api('/api/ujian/selesai', { method: 'POST', body: JSON.stringify({ sesi_id: sesiId }) });
      cleanupExamListeners();
      state.exam = null;
      await loadTabData();
      render();
      openModal(auto ? 'Waktu Habis — Ujian Dikumpulkan' : 'Ujian Selesai', `
        <div style="text-align:center;padding:12px 0;">
          <div style="font-size:2.4rem;font-weight:800;color:var(--primary);">${res.hasil?.nilaiAkhir ?? 0}</div>
          <p>Benar: <strong>${res.hasil?.benar ?? 0}</strong> &bull; Salah: <strong>${res.hasil?.salah ?? 0}</strong> dari ${res.hasil?.totalSoal ?? 0} soal</p>
        </div>
      `);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function bindExamEvents() {
    const ex = state.exam;
    if (!ex) return;
    const q = ex.soal[ex.currentIdx];

    const unlockBtn = document.getElementById('btn-check-unlock');
    if (unlockBtn) {
      unlockBtn.onclick = async () => {
        try {
          const res = await api('/api/ujian/mulai', { method: 'POST', body: JSON.stringify({ jadwal_id: ex.jadwal.id, token: '' }) });
          ex.sesi = res.sesi;
          render();
        } catch (err) { toast(err.message, 'error'); }
      };
    }

    document.getElementById('font-dec').onclick = () => { ex.fontSize = Math.max(12, ex.fontSize - 2); render(); };
    document.getElementById('font-reset').onclick = () => { ex.fontSize = 16; render(); };
    document.getElementById('font-inc').onclick = () => { ex.fontSize = Math.min(24, ex.fontSize + 2); render(); };

    document.getElementById('ragu-checkbox').onchange = async (e) => {
      ex.ragu.set(q.id, e.target.checked);
      await saveCurrentAnswer(ex.answers.get(q.id) || '');
      render();
    };

    document.querySelectorAll('input[name="ans_pg"]').forEach(inp => {
      inp.onchange = async () => {
        await saveCurrentAnswer(inp.value);
        render();
      };
    });

    document.querySelectorAll('.ans-pg-kompleks').forEach(inp => {
      inp.onchange = async () => {
        const vals = [...document.querySelectorAll('.ans-pg-kompleks:checked')].map(c => c.value);
        await saveCurrentAnswer(vals.join(','));
        render();
      };
    });

    document.querySelectorAll('.ans-match-sel').forEach(sel => {
      sel.onchange = async () => {
        const pairs = [...document.querySelectorAll('.ans-match-sel')]
          .filter(s => s.value)
          .map(s => `${s.dataset.idx}:${s.value}`);
        await saveCurrentAnswer(pairs.join(','));
        render();
      };
    });

    document.querySelectorAll('.ans-bs3-radio').forEach(inp => {
      inp.onchange = async () => {
        const checked = [...document.querySelectorAll('.ans-bs3-radio:checked')]
          .map(r => `${r.dataset.idx}:${r.value}`);
        await saveCurrentAnswer(checked.join(','));
        render();
      };
    });

    const prevBtn = document.getElementById('btn-prev-q');
    if (prevBtn) prevBtn.onclick = () => { ex.currentIdx = Math.max(0, ex.currentIdx - 1); render(); };
    const nextBtn = document.getElementById('btn-next-q');
    if (nextBtn) nextBtn.onclick = () => { ex.currentIdx = Math.min(ex.soal.length - 1, ex.currentIdx + 1); render(); };

    document.querySelectorAll('.q-num-btn').forEach(btn => {
      btn.onclick = () => { ex.currentIdx = Number(btn.dataset.qidx); render(); };
    });

    const finishHandler = () => confirmModal('Yakin ingin menyelesaikan dan mengumpulkan ujian sekarang?', () => submitExam(false));
    const f1 = document.getElementById('btn-finish-exam');
    const f2 = document.getElementById('btn-finish-exam-side');
    if (f1) f1.onclick = finishHandler;
    if (f2) f2.onclick = finishHandler;
  }

  // ============================================================================
  // MAIN RENDER ROUTER
  // ============================================================================
  function render() {
    const app = document.getElementById('app');
    if (!state.user) {
      app.innerHTML = renderLogin();
      bindLoginEvents();
      return;
    }

    let bodyHtml = '';
    if (state.user.role === 'siswa') {
      bodyHtml = renderSiswaPortal();
    } else {
      if (state.activeTab === 'dashboard') bodyHtml = renderDashboard();
      else if (state.activeTab === 'users') bodyHtml = renderUsers();
      else if (state.activeTab === 'mapel') bodyHtml = renderMapel();
      else if (state.activeTab === 'jadwal') bodyHtml = renderJadwal();
      else if (state.activeTab === 'soal') bodyHtml = renderSoal();
      else if (state.activeTab === 'analisis') bodyHtml = renderAnalisis();
      else if (state.activeTab === 'pengaturan') bodyHtml = renderPengaturan();
      else if (state.activeTab === 'backup') bodyHtml = renderBackup();
    }

    app.innerHTML = renderAppShell(bodyHtml);
    bindShellEvents();

    if (state.user.role === 'siswa') {
      bindSiswaPortalEvents();
    } else {
      if (state.activeTab === 'users') bindUsersEvents();
      else if (state.activeTab === 'mapel') bindMapelEvents();
      else if (state.activeTab === 'jadwal') bindJadwalEvents();
      else if (state.activeTab === 'soal') bindSoalEvents();
      else if (state.activeTab === 'analisis') bindAnalisisEvents();
      else if (state.activeTab === 'pengaturan') bindPengaturanEvents();
      else if (state.activeTab === 'backup') bindBackupEvents();
    }
  }

  bootstrap();
})();
