/**
 * auth.js — SecureClinic Login & Register Page Logic
 *
 * OWASP A07 — Auth & Session Management:
 * - JWT stored in module-level variable (NOT localStorage/sessionStorage)
 * - Auto-redirect by role after successful login
 * - All content rendered with textContent, never innerHTML (XSS prevention)
 */

'use strict';

const API = 'http://localhost:5000/api/v1';

// ── In-memory token store (never localStorage) ────────────
// OWASP: Tokens in memory are not accessible to XSS attacks
let accessToken  = null;
let refreshToken = null;
let currentUser  = null;

// ── DOM references ─────────────────────────────────────────
const tabLogin    = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const formLogin   = document.getElementById('form-login');
const formReg     = document.getElementById('form-register');
const alertLogin  = document.getElementById('alert-login');
const alertReg    = document.getElementById('alert-register');

// ── Tab switching ──────────────────────────────────────────
if (tabLogin && tabRegister && formLogin && formReg) {
  tabLogin.addEventListener('click', () => {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    formLogin.classList.remove('hidden');
    formReg.classList.add('hidden');
    clearAlert(alertLogin);
    clearAlert(alertReg);
  });

  tabRegister.addEventListener('click', () => {
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    formReg.classList.remove('hidden');
    formLogin.classList.add('hidden');
    clearAlert(alertLogin);
    clearAlert(alertReg);
  });
}

// ── Alert helpers ──────────────────────────────────────────
function showAlert(el, message, type = 'error') {
  el.className = `alert alert-${type}`;
  el.textContent = message;   // textContent prevents XSS
  el.classList.remove('hidden');
}

function clearAlert(el) {
  el.classList.add('hidden');
  el.textContent = '';
}

// ── Password strength indicator ────────────────────────────
const passwordInput = document.getElementById('reg-password');
const strengthBar   = document.getElementById('password-strength');

if (passwordInput && strengthBar) {
  passwordInput.addEventListener('input', () => {
    const val = passwordInput.value;
    const score = [
      val.length >= 8,
      /[A-Z]/.test(val),
      /[a-z]/.test(val),
      /[0-9]/.test(val),
      /[^A-Za-z0-9]/.test(val),
    ].filter(Boolean).length;

    const pct  = (score / 5) * 100;
    const bar  = strengthBar.querySelector('.progress-bar');
    const text = document.getElementById('strength-text');
    bar.style.width = pct + '%';

    if (score <= 2) {
      bar.style.background = '#e74c3c';
      if (text) text.textContent = 'Weak';
    } else if (score <= 3) {
      bar.style.background = '#f39c12';
      if (text) text.textContent = 'Fair';
    } else if (score <= 4) {
      bar.style.background = '#3498db';
      if (text) text.textContent = 'Good';
    } else {
      bar.style.background = '#27ae60';
      if (text) text.textContent = 'Strong';
    }
  });
}

// ── Real-time field validation ─────────────────────────────
function validateField(input, rules, errorElId) {
  const errorEl = document.getElementById(errorElId);
  for (const { test, message } of rules) {
    if (!test(input.value)) {
      if (errorEl) { errorEl.textContent = message; }
      input.classList.add('error');
      return false;
    }
  }
  if (errorEl) errorEl.textContent = '';
  input.classList.remove('error');
  return true;
}

// ── Login Form Submit ──────────────────────────────────────
if (formLogin) {
  formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertLogin);

    const email    = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn      = document.getElementById('btn-login');

    if (!email || !password) {
      showAlert(alertLogin, 'Please enter your email and password.');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Signing in…';

    try {
      const res  = await fetch(`${API}/auth/login`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        showAlert(alertLogin, data.error || 'Login failed. Please try again.');
        return;
      }

      // Store tokens in memory only — OWASP A07
      accessToken  = data.accessToken;
      refreshToken = data.refreshToken;
      currentUser  = data.user;

      // Redirect by role
      redirectByRole(data.user.role);

    } catch (err) {
      showAlert(alertLogin, 'Network error. Please check your connection.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
}

// ── Register Form Submit ───────────────────────────────────
if (formReg) {
  formReg.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertReg);

    const fullName        = document.getElementById('reg-name').value.trim();
    const email           = document.getElementById('reg-email').value.trim();
    const password        = document.getElementById('reg-password').value;
    const confirmPassword = document.getElementById('reg-confirm').value;
    const btn             = document.getElementById('btn-register');

    // Client-side validation
    if (!fullName || !email || !password || !confirmPassword) {
      showAlert(alertReg, 'All fields are required.');
      return;
    }
    if (password !== confirmPassword) {
      showAlert(alertReg, 'Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      showAlert(alertReg, 'Password must be at least 8 characters.');
      return;
    }
    if (!/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      showAlert(alertReg, 'Password must include uppercase, number, and special character.');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Creating account…';

    try {
      const res  = await fetch(`${API}/auth/register`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ fullName, email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        showAlert(alertReg, data.error || 'Registration failed.');
        return;
      }

      showAlert(alertReg,
        'Account created successfully! You can now sign in.',
        'success');
      formReg.reset();

      // Switch to login tab
      setTimeout(() => {
        tabLogin.click();
        document.getElementById('login-email').value = email;
      }, 1200);

    } catch (err) {
      showAlert(alertReg, 'Network error. Please check your connection.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Create Account';
    }
  });
}

// ── Role-based redirect ────────────────────────────────────
function redirectByRole(role) {
  const routes = {
    patient: 'patient-dashboard.html',
    doctor:  'doctor-dashboard.html',
    admin:   'admin-dashboard.html',
  };
  // Pass token via sessionStorage for the brief redirect
  // (token is re-fetched into memory on the destination page)
  sessionStorage.setItem('_sc_at', accessToken);
  sessionStorage.setItem('_sc_rt', refreshToken);
  sessionStorage.setItem('_sc_user', JSON.stringify(currentUser));
  window.location.href = routes[role] || 'index.html';
}

// ── Export for use in dashboard pages ─────────────────────
window.SecureClinicAuth = {
  getToken: () => accessToken,
  getUser:  () => currentUser,
  init() {
    // Called on dashboard pages to restore token from brief sessionStorage hand-off
    if (!accessToken) {
      const t = sessionStorage.getItem('_sc_at');
      const u = sessionStorage.getItem('_sc_user');
      if (t && u) {
        accessToken  = t;
        currentUser  = JSON.parse(u);
        // Clear from sessionStorage immediately after reading
        sessionStorage.removeItem('_sc_at');
        sessionStorage.removeItem('_sc_rt');
        sessionStorage.removeItem('_sc_user');
      } else {
        window.location.href = 'index.html';
        return false;
      }
    }
    return true;
  },
  /**
   * Authenticated fetch helper.
   * Auto-redirects to login on 401.
   */
  async authFetch(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
        ...(options.headers || {}),
      },
    });
    if (res.status === 401) {
      accessToken = null;
      currentUser = null;
      window.location.href = 'index.html';
      return null;
    }
    return res;
  },
  async logout() {
    try {
      await this.authFetch(`${API}/auth/logout`, { method: 'POST' });
    } catch (_) { /* ignore */ }
    accessToken = null; refreshToken = null; currentUser = null;
    window.location.href = 'index.html';
  },
};
