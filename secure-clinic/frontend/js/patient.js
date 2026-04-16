/**
 * patient.js — Patient Dashboard Logic
 *
 * All content rendered with textContent (never innerHTML) — OWASP XSS prevention.
 * All API calls authenticated via Authorization: Bearer header.
 * Token stored in module-level variable — not localStorage.
 */

'use strict';

const Auth = window.SecureClinicAuth;

// ── Init ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  if (!Auth.init()) return;

  const user = Auth.getUser();
  const nameEl = document.getElementById('sidebar-name');
  const roleEl = document.getElementById('sidebar-role');
  const initEl = document.getElementById('sidebar-initials');
  if (nameEl) nameEl.textContent = user.fullName;
  if (roleEl) roleEl.textContent = user.role;
  if (initEl) initEl.textContent = user.fullName.charAt(0).toUpperCase();

  // Load initial section
  showSection('appointments');
  loadMyAppointments();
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
    if (id === 'appointments') loadMyAppointments();
    if (id === 'book')        loadDoctors();
    if (id === 'documents')   loadMyDocuments();
  });
});

document.getElementById('btn-logout')?.addEventListener('click', () => Auth.logout());

// ── My Appointments ────────────────────────────────────────
async function loadMyAppointments() {
  const tbody = document.getElementById('appointments-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const row = tbody.insertRow();
  const cell = row.insertCell();
  cell.colSpan = 7;
  cell.appendChild(makeLoader());

  const res  = await Auth.authFetch(`${API}/appointments`);
  if (!res) return;
  const data = await res.json();
  tbody.innerHTML = '';

  if (!data.appointments || data.appointments.length === 0) {
    tbody.innerHTML = '';
    const r = tbody.insertRow();
    const c = r.insertCell();
    c.colSpan = 7;
    c.style.textAlign = 'center';
    c.style.padding = '2rem';
    c.textContent = 'No appointments found.';
    return;
  }

  for (const appt of data.appointments) {
    const r = tbody.insertRow();
    addCell(r, appt.AppointmentID);
    addCell(r, formatDate(appt.AppointmentDate));
    addCell(r, appt.TimeSlot);
    addCell(r, appt.DoctorName);
    addCell(r, appt.Specialty);
    const statusCell = r.insertCell();
    statusCell.appendChild(makeBadge(appt.Status));
    const actionCell = r.insertCell();
    if (appt.Status === 'pending' || appt.Status === 'confirmed') {
      const btn = document.createElement('button');
      btn.className = 'btn btn-danger btn-sm';
      btn.textContent = 'Cancel';
      btn.addEventListener('click', () => cancelAppointment(appt.AppointmentID, btn));
      actionCell.appendChild(btn);
    }
  }
}

async function cancelAppointment(id, btn) {
  if (!confirm('Are you sure you want to cancel this appointment?')) return;
  btn.disabled = true;
  btn.textContent = 'Cancelling…';
  const res = await Auth.authFetch(`${API}/appointments/${id}`, { method: 'DELETE' });
  if (!res) return;
  if (res.ok) {
    showToast('Appointment cancelled.', 'success');
    loadMyAppointments();
  } else {
    const d = await res.json();
    showToast(d.error || 'Failed to cancel.', 'error');
    btn.disabled = false;
    btn.textContent = 'Cancel';
  }
}

// ── Book Appointment ────────────────────────────────────────
let selectedDoctorID = null;

async function loadDoctors() {
  const grid = document.getElementById('doctor-grid');
  if (!grid) return;
  grid.textContent = 'Loading doctors…';

  const specialty = document.getElementById('filter-specialty')?.value || '';
  const q         = document.getElementById('filter-doctor-name')?.value || '';

  let url = `${API}/doctors?`;
  if (specialty) url += `specialty=${encodeURIComponent(specialty)}&`;
  if (q)         url += `q=${encodeURIComponent(q)}&`;

  const res  = await fetch(url);
  const data = await res.json();
  grid.textContent = '';

  if (!data.doctors || data.doctors.length === 0) {
    grid.textContent = 'No doctors found matching your search.';
    return;
  }

  for (const doc of data.doctors) {
    const card = document.createElement('div');
    card.className = 'doctor-card';
    card.setAttribute('data-id', doc.DoctorID);

    const avatar = document.createElement('div');
    avatar.className = 'doctor-avatar';
    avatar.textContent = doc.DoctorName.charAt(0);

    const name = document.createElement('div');
    name.className = 'doctor-name';
    name.textContent = doc.DoctorName;

    const spec = document.createElement('div');
    spec.className = 'doctor-specialty';
    spec.textContent = doc.Specialty;

    const days = document.createElement('div');
    days.className = 'doctor-days';
    days.textContent = '📅 ' + (doc.AvailableDays || 'Contact for availability');

    card.appendChild(avatar);
    card.appendChild(name);
    card.appendChild(spec);
    card.appendChild(days);

    card.addEventListener('click', () => selectDoctor(doc.DoctorID, doc.DoctorName, card));
    grid.appendChild(card);
  }
}

function selectDoctor(id, name, card) {
  selectedDoctorID = id;
  document.querySelectorAll('.doctor-card').forEach(c => c.classList.remove('selected'));
  card.classList.add('selected');
  const sel = document.getElementById('selected-doctor-name');
  if (sel) sel.textContent = name;
  loadSlots();
}

async function loadSlots() {
  const dateInput = document.getElementById('appt-date');
  const slotsEl   = document.getElementById('slot-list');
  if (!selectedDoctorID || !dateInput?.value || !slotsEl) return;

  slotsEl.textContent = 'Loading slots…';
  const res  = await fetch(`${API}/doctors/${selectedDoctorID}/slots?date=${dateInput.value}`);
  const data = await res.json();
  slotsEl.textContent = '';

  if (!data.availableSlots || data.availableSlots.length === 0) {
    slotsEl.textContent = 'No available slots for this date.';
    return;
  }

  for (const slot of data.availableSlots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-outline btn-sm';
    btn.textContent = slot;
    btn.setAttribute('data-slot', slot);
    btn.addEventListener('click', () => {
      document.querySelectorAll('#slot-list .btn').forEach(b => b.classList.remove('btn-primary'));
      btn.classList.add('btn-primary');
      document.getElementById('selected-slot').textContent = slot;
    });
    slotsEl.appendChild(btn);
  }
}

document.getElementById('appt-date')?.addEventListener('change', loadSlots);

document.getElementById('filter-specialty')?.addEventListener('change', loadDoctors);
document.getElementById('btn-search-doctors')?.addEventListener('click', loadDoctors);

document.getElementById('form-book')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const slot  = document.querySelector('#slot-list .btn-primary')?.getAttribute('data-slot');
  const date  = document.getElementById('appt-date')?.value;
  const notes = document.getElementById('appt-notes')?.value;
  const btn   = document.getElementById('btn-book');
  const alert = document.getElementById('book-alert');

  if (!selectedDoctorID || !date || !slot) {
    showAlertEl(alert, 'Please select a doctor, date, and time slot.', 'error');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Booking…';

  const res  = await Auth.authFetch(`${API}/appointments`, {
    method: 'POST',
    body:   JSON.stringify({ doctorID: selectedDoctorID, appointmentDate: date, timeSlot: slot, notes }),
  });
  btn.disabled = false;
  btn.textContent = 'Book Appointment';

  if (!res) return;
  const data = await res.json();
  if (res.ok) {
    showAlertEl(alert, 'Appointment booked successfully!', 'success');
    document.getElementById('form-book').reset();
    selectedDoctorID = null;
    document.querySelectorAll('.doctor-card').forEach(c => c.classList.remove('selected'));
  } else {
    showAlertEl(alert, data.error || 'Booking failed.', 'error');
  }
});

// ── Documents ──────────────────────────────────────────────
async function loadMyDocuments() {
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
    c.textContent = 'No documents uploaded yet.';
    return;
  }

  for (const doc of data.documents) {
    const r = tbody.insertRow();
    addCell(r, doc.DocumentID);
    addCell(r, doc.OriginalFileName);
    addCell(r, doc.MimeType);
    addCell(r, formatFileSize(doc.FileSizeBytes));

    const actionCell = r.insertCell();

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn btn-outline btn-sm';
    dlBtn.textContent = '⬇ Download';
    dlBtn.addEventListener('click', () => downloadDoc(doc.DocumentID, dlBtn));

    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.style.marginLeft = '.5rem';
    delBtn.textContent = '🗑 Delete';
    delBtn.addEventListener('click', () => deleteDoc(doc.DocumentID, delBtn));

    actionCell.appendChild(dlBtn);
    actionCell.appendChild(delBtn);
  }
}

async function downloadDoc(id, btn) {
  btn.disabled = true;
  const res = await Auth.authFetch(`${API}/files/${id}`);
  if (!res) { btn.disabled = false; return; }
  if (!res.ok) { showToast('Download failed.', 'error'); btn.disabled = false; return; }
  const blob = await res.blob();
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'document';
  a.click();
  URL.revokeObjectURL(url);
  btn.disabled = false;
}

async function deleteDoc(id, btn) {
  if (!confirm('Delete this document permanently?')) return;
  btn.disabled = true;
  const res  = await Auth.authFetch(`${API}/files/${id}`, { method: 'DELETE' });
  if (!res) return;
  const data = await res.json();
  if (res.ok) { showToast('Document deleted.', 'success'); loadMyDocuments(); }
  else { showToast(data.error || 'Delete failed.', 'error'); btn.disabled = false; }
}

// ── File Upload ────────────────────────────────────────────
const dropZone   = document.getElementById('drop-zone');
const fileInput  = document.getElementById('file-input');
const progressEl = document.getElementById('upload-progress');
const uploadAlert = document.getElementById('upload-alert');

dropZone?.addEventListener('click', () => fileInput?.click());
dropZone?.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone?.addEventListener('dragleave', ()  => dropZone.classList.remove('dragover'));
dropZone?.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const files = e.dataTransfer.files;
  if (files.length) handleFileUpload(files[0]);
});
fileInput?.addEventListener('change', () => {
  if (fileInput.files.length) handleFileUpload(fileInput.files[0]);
});

async function handleFileUpload(file) {
  const ALLOWED = ['image/jpeg', 'image/png', 'application/pdf'];
  const MAX_MB  = 5;

  if (!ALLOWED.includes(file.type)) {
    showAlertEl(uploadAlert, 'Only JPEG, PNG, and PDF files are allowed.', 'error');
    return;
  }
  if (file.size > MAX_MB * 1024 * 1024) {
    showAlertEl(uploadAlert, `File size exceeds ${MAX_MB} MB limit.`, 'error');
    return;
  }

  const bar  = progressEl?.querySelector('.progress-bar');
  if (bar) { progressEl.classList.remove('hidden'); bar.style.width = '10%'; }

  const formData = new FormData();
  formData.append('file', file);

  if (bar) bar.style.width = '50%';

  const res = await fetch(`${API}/files/upload`, {
    method:  'POST',
    headers: { 'Authorization': `Bearer ${Auth.getToken()}` },
    body:    formData,
  });

  if (bar) bar.style.width = '100%';
  setTimeout(() => progressEl?.classList.add('hidden'), 800);

  const data = await res.json();
  if (res.ok) {
    showAlertEl(uploadAlert, 'File uploaded successfully!', 'success');
    if (fileInput) fileInput.value = '';
  } else {
    showAlertEl(uploadAlert, data.error || 'Upload failed.', 'error');
  }
}

// ── Utility helpers ────────────────────────────────────────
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

function makeLoader() {
  const wrap = document.createElement('div');
  wrap.style.textAlign = 'center';
  wrap.style.padding   = '1.5rem';
  const s = document.createElement('span');
  s.className = 'spinner';
  wrap.appendChild(s);
  return wrap;
}

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-CA');
}

function formatFileSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024)       return bytes + ' B';
  if (bytes < 1048576)    return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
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

function showAlertEl(el, message, type) {
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 5000);
}
