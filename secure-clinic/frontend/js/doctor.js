/**
 * doctor.js — Doctor Dashboard Logic
 *
 * All content rendered with textContent (XSS prevention).
 * All API calls authenticated via Authorization: Bearer header.
 */

'use strict';

const Auth = window.SecureClinicAuth;

document.addEventListener('DOMContentLoaded', () => {
  if (!Auth.init()) return;

  const user = Auth.getUser();
  const nameEl = document.getElementById('sidebar-name');
  const roleEl = document.getElementById('sidebar-role');
  const initEl = document.getElementById('sidebar-initials');
  if (nameEl) nameEl.textContent = user.fullName;
  if (roleEl) roleEl.textContent = user.role;
  if (initEl) initEl.textContent = user.fullName.charAt(0).toUpperCase();

  showSection('schedule');
  loadTodaySchedule();
});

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
    if (id === 'schedule')     loadTodaySchedule();
    if (id === 'appointments') loadAllAppointments();
    if (id === 'documents')    loadPatientDocuments();
  });
});

document.getElementById('btn-logout')?.addEventListener('click', () => Auth.logout());

// ── Today's Schedule ────────────────────────────────────────
async function loadTodaySchedule() {
  const container = document.getElementById('schedule-list');
  if (!container) return;
  container.textContent = '';

  const today = new Date().toISOString().split('T')[0];
  const res   = await Auth.authFetch(`${API}/appointments?date=${today}`);
  if (!res) return;
  const data  = await res.json();

  // Update today stat
  const todayCt = document.getElementById('stat-today');
  if (todayCt) todayCt.textContent = data.appointments?.length || 0;

  if (!data.appointments || data.appointments.length === 0) {
    const p = document.createElement('div');
    p.className = 'empty-state';
    const icon = document.createElement('div');
    icon.className = 'empty-state-icon';
    icon.textContent = '📅';
    const h4 = document.createElement('h4');
    h4.textContent = 'No appointments today';
    p.appendChild(icon);
    p.appendChild(h4);
    container.appendChild(p);
    return;
  }

  for (const appt of data.appointments) {
    const card = document.createElement('div');
    card.className = 'card';
    card.style.cssText = 'margin-bottom:1rem;border-left:4px solid #1a73e8;';

    const body = document.createElement('div');
    body.className = 'card-body';
    body.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1rem;';

    const info = document.createElement('div');

    const patient = document.createElement('div');
    patient.style.fontWeight = '600';
    patient.style.color = '#0d2b55';
    patient.textContent = appt.PatientName;

    const details = document.createElement('div');
    details.style.fontSize = '.875rem';
    details.style.color = '#6c757d';
    details.textContent = `${appt.TimeSlot} · ${appt.Notes || 'No notes'}`;

    info.appendChild(patient);
    info.appendChild(details);

    const action = document.createElement('div');
    action.style.display = 'flex';
    action.style.gap = '.5rem';

    if (appt.Status === 'pending' || appt.Status === 'confirmed') {
      const completeBtn = document.createElement('button');
      completeBtn.className = 'btn btn-success btn-sm';
      completeBtn.textContent = '✓ Complete';
      completeBtn.addEventListener('click', () =>
        updateStatus(appt.AppointmentID, 'completed', completeBtn));

      const confirmBtn = document.createElement('button');
      confirmBtn.className = 'btn btn-primary btn-sm';
      confirmBtn.textContent = 'Confirm';
      confirmBtn.addEventListener('click', () =>
        updateStatus(appt.AppointmentID, 'confirmed', confirmBtn));

      if (appt.Status === 'pending') action.appendChild(confirmBtn);
      action.appendChild(completeBtn);
    }

    const badge = makeBadge(appt.Status);
    action.insertBefore(badge, action.firstChild);

    body.appendChild(info);
    body.appendChild(action);
    card.appendChild(body);
    container.appendChild(card);
  }
}

// ── All Appointments ────────────────────────────────────────
async function loadAllAppointments(statusFilter) {
  const tbody = document.getElementById('all-appts-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  let url = `${API}/appointments`;
  if (statusFilter) url += `?status=${encodeURIComponent(statusFilter)}`;

  const res  = await Auth.authFetch(url);
  if (!res) return;
  const data = await res.json();

  // Update stat
  const totalEl = document.getElementById('stat-total');
  if (totalEl) totalEl.textContent = data.appointments?.length || 0;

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
    addCell(r, formatDate(appt.AppointmentDate));
    addCell(r, appt.TimeSlot);
    const statusCell = r.insertCell();
    statusCell.appendChild(makeBadge(appt.Status));
    const actionCell = r.insertCell();

    if (appt.Status === 'pending') {
      const confirmBtn = document.createElement('button');
      confirmBtn.className = 'btn btn-success btn-sm';
      confirmBtn.textContent = 'Confirm';
      confirmBtn.addEventListener('click', () =>
        updateStatus(appt.AppointmentID, 'confirmed', confirmBtn));
      actionCell.appendChild(confirmBtn);
    }
    if (appt.Status === 'confirmed') {
      const complBtn = document.createElement('button');
      complBtn.className = 'btn btn-primary btn-sm';
      complBtn.textContent = 'Mark Complete';
      complBtn.addEventListener('click', () =>
        updateStatus(appt.AppointmentID, 'completed', complBtn));
      actionCell.appendChild(complBtn);
    }
  }
}

async function updateStatus(id, status, btn) {
  btn.disabled = true;
  const res  = await Auth.authFetch(`${API}/appointments/${id}/status`, {
    method: 'PUT',
    body:   JSON.stringify({ status }),
  });
  if (!res) return;
  const data = await res.json();
  if (res.ok) {
    showToast(`Appointment ${status}.`, 'success');
    loadTodaySchedule();
    loadAllAppointments();
  } else {
    showToast(data.error || 'Update failed.', 'error');
    btn.disabled = false;
  }
}

document.getElementById('filter-status')?.addEventListener('change', (e) => {
  loadAllAppointments(e.target.value || undefined);
});

// ── Patient Documents ──────────────────────────────────────
async function loadPatientDocuments() {
  const tbody = document.getElementById('docs-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const res  = await Auth.authFetch(`${API}/files`);
  if (!res) return;
  const data = await res.json();

  if (!data.documents || data.documents.length === 0) {
    const r = tbody.insertRow();
    const c = r.insertCell();
    c.colSpan = 5;
    c.style.textAlign = 'center';
    c.style.padding   = '2rem';
    c.textContent = 'No documents found.';
    return;
  }

  for (const doc of data.documents) {
    const r = tbody.insertRow();
    addCell(r, doc.DocumentID);
    addCell(r, doc.UploaderName);
    addCell(r, doc.OriginalFileName);
    addCell(r, doc.MimeType);
    const actionCell = r.insertCell();

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn btn-outline btn-sm';
    dlBtn.textContent = '⬇ Download';
    dlBtn.addEventListener('click', async () => {
      dlBtn.disabled = true;
      const fileRes = await Auth.authFetch(`${API}/files/${doc.DocumentID}`);
      if (!fileRes) { dlBtn.disabled = false; return; }
      const blob = await fileRes.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = 'document';
      a.click();
      URL.revokeObjectURL(url);
      dlBtn.disabled = false;
    });
    actionCell.appendChild(dlBtn);
  }
}

// ── Utility ────────────────────────────────────────────────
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
