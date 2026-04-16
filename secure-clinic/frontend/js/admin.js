/**
 * admin.js — Admin Dashboard Logic
 *
 * All content rendered with textContent (XSS prevention — OWASP A03).
 * All API calls authenticated via Authorization: Bearer header.
 */

'use strict';

const Auth = window.SecureClinicAuth;

document.addEventListener('DOMContentLoaded', () => {
  if (!Auth.init()) return;

  const user = Auth.getUser();
  if (document.getElementById('sidebar-name'))
    document.getElementById('sidebar-name').textContent = user.fullName;
  if (document.getElementById('sidebar-role'))
    document.getElementById('sidebar-role').textContent = user.role;
  if (document.getElementById('sidebar-initials'))
    document.getElementById('sidebar-initials').textContent = user.fullName.charAt(0).toUpperCase();

  showSection('users');
  loadStats();
  loadUsers();
});

document.getElementById('btn-logout')?.addEventListener('click', () => Auth.logout());

// ── Stats ──────────────────────────────────────────────────
async function loadStats() {
  const res  = await Auth.authFetch(`${API}/admin/stats`);
  if (!res) return;
  const data = await res.json();
  setStatText('stat-users',    data.activeUsers);
  setStatText('stat-today',    data.appointmentsToday);
  setStatText('stat-pending',  data.pendingApprovals);
}
function setStatText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val ?? '—';
}

// ── Section Navigation ─────────────────────────────────────
function showSection(id) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
  const sec = document.getElementById(`section-${id}`);
  const lnk = document.getElementById(`nav-${id}`);
  if (sec) sec.classList.add('active');
  if (lnk) lnk.classList.add('active');
}

document.querySelectorAll('.nav-link[data-section]').forEach(link => {
  link.addEventListener('click', () => {
    const id = link.getAttribute('data-section');
    showSection(id);
    if (id === 'users')        loadUsers();
    if (id === 'appointments') loadAppointments();
    if (id === 'logs')         loadAuditLogs();
  });
});

// ── Users ──────────────────────────────────────────────────
let userPage = 1;

async function loadUsers(page = 1) {
  userPage = page;
  const tbody  = document.getElementById('users-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const q   = document.getElementById('user-search')?.value || '';
  const res = await Auth.authFetch(`${API}/admin/users?page=${page}&limit=15&q=${encodeURIComponent(q)}`);
  if (!res) return;
  const data = await res.json();

  // Re-show stat
  const totalEl = document.getElementById('total-users-count');
  if (totalEl) totalEl.textContent = data.pagination?.total ?? '';

  if (!data.users || data.users.length === 0) {
    const r = tbody.insertRow();
    const c = r.insertCell();
    c.colSpan = 7;
    c.style.textAlign = 'center';
    c.style.padding   = '2rem';
    c.textContent = 'No users found.';
    return;
  }

  for (const u of data.users) {
    const r = tbody.insertRow();
    addCell(r, u.UserID);
    addCell(r, u.FullName);
    addCell(r, u.Email);

    const roleCell = r.insertCell();
    const rb = document.createElement('span');
    rb.className = `badge badge-${u.Role}`;
    rb.textContent = u.Role;
    roleCell.appendChild(rb);

    const statusCell = r.insertCell();
    const sb = document.createElement('span');
    sb.className = u.IsActive ? 'badge badge-active' : 'badge badge-inactive';
    sb.textContent = u.IsActive ? 'Active' : 'Inactive';
    statusCell.appendChild(sb);

    addCell(r, formatDate(u.CreatedAt));

    const actionCell = r.insertCell();
    const toggle = document.createElement('label');
    toggle.className = 'toggle-switch';
    toggle.title = u.IsActive ? 'Deactivate user' : 'Activate user';

    const input = document.createElement('input');
    input.type    = 'checkbox';
    input.checked = !!u.IsActive;
    input.addEventListener('change', () => toggleUserStatus(u.UserID, input.checked, sb));

    const slider = document.createElement('span');
    slider.className = 'toggle-slider';

    toggle.appendChild(input);
    toggle.appendChild(slider);
    actionCell.appendChild(toggle);
  }

  renderPagination('users-pagination', data.pagination, (p) => loadUsers(p));
}

async function toggleUserStatus(userID, isActive, badgeEl) {
  const res  = await Auth.authFetch(`${API}/admin/users/${userID}/status`, {
    method: 'PUT',
    body:   JSON.stringify({ isActive }),
  });
  if (!res) return;
  const data = await res.json();
  if (res.ok) {
    badgeEl.className = isActive ? 'badge badge-active' : 'badge badge-inactive';
    badgeEl.textContent = isActive ? 'Active' : 'Inactive';
    showToast(data.message, 'success');
    loadStats();
  } else {
    showToast(data.error || 'Update failed.', 'error');
  }
}

document.getElementById('btn-search-users')?.addEventListener('click', () => loadUsers(1));
document.getElementById('user-search')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadUsers(1);
});

// ── Create User Modal ──────────────────────────────────────
document.getElementById('btn-create-user')?.addEventListener('click', () => {
  document.getElementById('modal-create-user')?.classList.remove('hidden');
});
document.getElementById('modal-close-user')?.addEventListener('click', () => {
  document.getElementById('modal-create-user')?.classList.add('hidden');
});

document.getElementById('form-create-user')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btn-submit-create');
  btn.disabled = true;
  btn.textContent = 'Creating…';

  const body = {
    fullName:      document.getElementById('cu-name')?.value,
    email:         document.getElementById('cu-email')?.value,
    password:      document.getElementById('cu-password')?.value,
    role:          document.getElementById('cu-role')?.value,
    specialty:     document.getElementById('cu-specialty')?.value,
    availableDays: document.getElementById('cu-days')?.value,
  };

  const res  = await Auth.authFetch(`${API}/admin/users`, {
    method: 'POST',
    body:   JSON.stringify(body),
  });
  btn.disabled = false;
  btn.textContent = 'Create User';

  if (!res) return;
  const data = await res.json();
  if (res.ok) {
    showToast('User created successfully.', 'success');
    document.getElementById('form-create-user').reset();
    document.getElementById('modal-create-user').classList.add('hidden');
    loadUsers();
  } else {
    showToast(data.error || 'Failed to create user.', 'error');
  }
});

// Show/hide specialty field based on role
document.getElementById('cu-role')?.addEventListener('change', (e) => {
  const specRow = document.getElementById('specialty-row');
  if (specRow) specRow.style.display = e.target.value === 'doctor' ? 'block' : 'none';
});

// ── Appointments ───────────────────────────────────────────
async function loadAppointments() {
  const tbody = document.getElementById('admin-appts-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const status = document.getElementById('appt-filter-status')?.value || '';
  let url = `${API}/admin/appointments?limit=20`;
  if (status) url += `&status=${encodeURIComponent(status)}`;

  const res  = await Auth.authFetch(url);
  if (!res) return;
  const data = await res.json();

  if (!data.appointments || data.appointments.length === 0) {
    const r = tbody.insertRow();
    const c = r.insertCell();
    c.colSpan = 7;
    c.style.textAlign = 'center';
    c.style.padding   = '2rem';
    c.textContent = 'No appointments found.';
    return;
  }

  for (const appt of data.appointments) {
    const r = tbody.insertRow();
    addCell(r, appt.AppointmentID);
    addCell(r, appt.PatientName);
    addCell(r, appt.DoctorName);
    addCell(r, formatDate(appt.AppointmentDate) + ' ' + (appt.TimeSlot || ''));

    const statusCell = r.insertCell();
    statusCell.appendChild(makeBadge(appt.Status));

    const actionCell = r.insertCell();

    const statusSelect = document.createElement('select');
    statusSelect.className = 'form-control';
    statusSelect.style.cssText = 'width:auto;padding:.3rem .6rem;font-size:.82rem;';
    ['pending','confirmed','cancelled','completed'].forEach(s => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      if (s === appt.Status) opt.selected = true;
      statusSelect.appendChild(opt);
    });

    const applyBtn = document.createElement('button');
    applyBtn.className = 'btn btn-primary btn-sm';
    applyBtn.style.marginLeft = '.5rem';
    applyBtn.textContent = 'Apply';
    applyBtn.addEventListener('click', async () => {
      applyBtn.disabled = true;
      const res2 = await Auth.authFetch(`${API}/admin/appointments/${appt.AppointmentID}/status`, {
        method: 'PUT',
        body:   JSON.stringify({ status: statusSelect.value }),
      });
      applyBtn.disabled = false;
      if (!res2) return;
      const d2 = await res2.json();
      if (res2.ok) { showToast(d2.message, 'success'); loadAppointments(); loadStats(); }
      else showToast(d2.error || 'Update failed.', 'error');
    });

    actionCell.appendChild(statusSelect);
    actionCell.appendChild(applyBtn);
  }
}

document.getElementById('appt-filter-status')?.addEventListener('change', loadAppointments);

// ── Audit Logs ─────────────────────────────────────────────
let logPage = 1;

async function loadAuditLogs(page = 1) {
  logPage = page;
  const tbody = document.getElementById('logs-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const res  = await Auth.authFetch(`${API}/admin/logs?page=${page}&limit=25`);
  if (!res) return;
  const data = await res.json();

  if (!data.logs || data.logs.length === 0) {
    const r = tbody.insertRow();
    const c = r.insertCell();
    c.colSpan = 6;
    c.style.textAlign = 'center';
    c.style.padding   = '2rem';
    c.textContent = 'No logs found.';
    return;
  }

  for (const log of data.logs) {
    const r   = tbody.insertRow();
    addCell(r, log.LogID);
    addCell(r, formatDateTime(log.Timestamp));
    addCell(r, log.UserName || 'Anonymous');
    addCell(r, log.Action);
    addCell(r, log.IPAddress || '—');
    addCell(r, (log.UserAgent || '').substring(0, 60));
  }

  renderPagination('logs-pagination', data.pagination, (p) => loadAuditLogs(p));
}

// ── Helpers ────────────────────────────────────────────────
function addCell(row, text) {
  const c = row.insertCell();
  c.textContent = text ?? '—';
  return c;
}

function makeBadge(status) {
  const span = document.createElement('span');
  span.className = `badge badge-${status}`;
  span.textContent = status;
  return span;
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-CA');
}

function formatDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-CA', { hour12: false });
}

function renderPagination(containerId, pagination, onPage) {
  const container = document.getElementById(containerId);
  if (!container || !pagination) return;
  container.innerHTML = '';

  const { page, pages } = pagination;

  const prevBtn = document.createElement('button');
  prevBtn.className = 'page-btn';
  prevBtn.textContent = '‹';
  prevBtn.disabled = page <= 1;
  prevBtn.addEventListener('click', () => onPage(page - 1));
  container.appendChild(prevBtn);

  for (let p = Math.max(1, page - 2); p <= Math.min(pages, page + 2); p++) {
    const btn = document.createElement('button');
    btn.className = `page-btn${p === page ? ' active' : ''}`;
    btn.textContent = p;
    btn.addEventListener('click', () => onPage(p));
    container.appendChild(btn);
  }

  const nextBtn = document.createElement('button');
  nextBtn.className = 'page-btn';
  nextBtn.textContent = '›';
  nextBtn.disabled = page >= pages;
  nextBtn.addEventListener('click', () => onPage(page + 1));
  container.appendChild(nextBtn);
}

function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = 'position:fixed;bottom:1.5rem;right:1.5rem;z-index:9999;display:flex;flex-direction:column;gap:.5rem;';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `alert alert-${type}`;
  toast.style.cssText = 'min-width:260px;box-shadow:0 4px 12px rgba(0,0,0,.15);';
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}
