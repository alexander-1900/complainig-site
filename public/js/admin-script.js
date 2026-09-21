/**
 * AFLOU COMPLAINTS PORTAL - ADMIN SECURE LOGIC
 * High-Level Interaction for Governor & Secretary Portals
 */

document.addEventListener('DOMContentLoaded', () => {
  const loginOverlay = document.getElementById('login-overlay');
  const loginForm = document.getElementById('login-form');
  const adminHeader = document.getElementById('admin-header');
  const adminDashboard = document.getElementById('admin-dashboard');
  const complaintsTbody = document.getElementById('complaints-tbody');
  const displayProfile = document.getElementById('display-profile');
  const totalCount = document.getElementById('total-count');
  const logoutBtn = document.getElementById('logout-btn');
  const detailsModal = document.getElementById('details-modal');
  const detailsBody = document.getElementById('details-body');
  const closeModalBtn = document.getElementById('close-modal-btn');

  // --- 1. AUTHENTICATION & SESSION (httpOnly cookie primary, sessionStorage fallback) ---
  const getToken = () => sessionStorage.getItem('adminToken');
  const authHeaders = () => {
    const t = getToken();
    const h = { 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Guard': '1' };
    if (t) h['Authorization'] = `Bearer ${t}`;
    return h;
  };

  const showApp = () => {
    loginOverlay.style.display = 'none';
    adminHeader.style.display = 'block';
    adminDashboard.style.display = 'block';
    loadDashboard();
  };
  const showLogin = () => {
    loginOverlay.style.display = 'flex';
    adminHeader.style.display = 'none';
    adminDashboard.style.display = 'none';
  };

  const checkAuth = async () => {
    const token = getToken();
    if (token) {
      showApp();
      return;
    }
    // No Bearer: try httpOnly cookie via /me
    try {
      const r = await fetch('/aflou-gov-gate/me', { credentials: 'include' });
      if (r.ok) {
        showApp();
        return;
      }
    } catch (e) {}
    showLogin();
  };

  const parseJwt = (token) => {
    try {
      const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(base64));
    } catch (e) { return null; }
  };

  const resolveUser = async () => {
    const token = getToken();
    if (token) {
      const u = parseJwt(token);
      if (u) return u;
    }
    try {
      const r = await fetch('/aflou-gov-gate/me', { credentials: 'include' });
      if (r.ok) return await r.json();
    } catch (e) {}
    return null;
  };

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const errorEl = document.getElementById('login-error');

    try {
      const response = await fetch('/aflou-gov-gate/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password })
      });
      const data = await response.json();

      if (response.ok) {
        if (data.token) sessionStorage.setItem('adminToken', data.token);
        window.location.reload();
      } else {
        errorEl.textContent = data.error || 'خطأ في بيانات الدخول';
        errorEl.style.display = 'block';
      }
    } catch (err) {
      errorEl.textContent = 'خطأ في الاتصال بالخادم';
      errorEl.style.display = 'block';
    }
  });

  logoutBtn.addEventListener('click', async () => {
    sessionStorage.removeItem('adminToken');
    try {
      await fetch('/aflou-gov-gate/logout', { method: 'POST', credentials: 'include', headers: { ...authHeaders() } });
    } catch (e) {}
    window.location.reload();
  });

  // --- 2. DATA LOADING ---
  const loadDashboard = async () => {
    const user = await resolveUser();
    if (!user) {
      showLogin();
      return;
    }

    displayProfile.innerText = user.role === 'governor' ? 'مرحباً سيادة الوالي' : 'مكتب السكرتارية (الفرز الإداري)';

    const endpoint = user.role === 'governor' ? '/aflou-gov-gate/governor/dashboard' : '/aflou-gov-gate/secretary/dashboard';

    try {
      const response = await fetch(endpoint, {
        headers: { ...authHeaders() },
        credentials: 'include'
      });
      if (response.status === 401 || response.status === 403) {
        showLogin();
        return;
      }
      const complaints = await response.json();

      if (response.ok && Array.isArray(complaints)) {
        renderTable(complaints, user.role);
        totalCount.innerText = complaints.length;
      } else if (!response.ok) {
        console.error('Dashboard load failed:', complaints);
      }
    } catch (err) {
      console.error('Dashboard load error:', err);
    }
  };

  const escapeHTML = (str) => {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  };

  const renderTable = (complaints, role) => {
    if (complaints.length === 0) {
      complaintsTbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:50px; color:var(--text-muted);">لا توجد شكاوى حالياً</td></tr>`;
      return;
    }

    complaintsTbody.innerHTML = complaints.map(c => `
      <tr data-id="${c.id}">
        <td><strong style="color:var(--green);">${escapeHTML(c.trackingCode)}</strong></td>
        <td style="max-width:300px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHTML(c.title)}</td>
        <td>${new Date(c.createdAt).toLocaleDateString('ar-DZ')}</td>
        <td>${c.complaintType === 'anonymous' ? '<span style="color:var(--red);">مجهول</span>' : 'عادي'}</td>
        <td><span class="status-badge status-${c.status}">${translateStatus(c.status)}</span></td>
        <td>
          <div style="display:flex; gap:8px;">
            <button class="btn-action-sm btn-details" data-action="details">تفاصيل</button>
            ${role === 'governor' && c.status !== 'resolved' ? `<button class="btn-action-sm btn-resolve" data-action="resolve">إغلاق وحل</button>` : ''}
            ${role === 'secretary' && c.status === 'pending_secretary' ? `
              <button class="btn-action-sm" style="background:#f0f9ff; color:#0369a1;" data-action="approve">إحالة</button>
              <button class="btn-action-sm" style="background:#fef2f2; color:#b91c1c;" data-action="reject">سبام</button>
            ` : ''}
          </div>
        </td>
      </tr>
    `).join('');
  };

  const translateStatus = (s) => {
    const m = { 'pending_secretary': 'قيد الفرز', 'pending_governor': 'عند الوالي', 'resolved': 'تم الحل', 'spam': 'مرفوض' };
    return m[s] || s;
  };

  const translatePriority = (p) => {
    const m = { 'normal': 'عادي', 'urgent': 'مستعجل', 'very_urgent': 'جد مستعجل' };
    return m[p] || p;
  };

  // --- 3. EVENT DELEGATION & ACTIONS ---
  complaintsTbody.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;

    const row = btn.closest('tr');
    const id = row.dataset.id;
    const action = btn.dataset.action;

    if (action === 'details') showDetails(id);
    if (action === 'resolve') resolveComplaint(id, row);
    if (action === 'approve') processSecretary(id, 'approve');
    if (action === 'reject') processSecretary(id, 'reject');
  });

  const normalizeAtt = (att) => {
    if (typeof att === 'string') return { filename: att, originalName: att };
    return att;
  };

  const showDetails = async (id) => {
    try {
      const response = await fetch(`/aflou-gov-gate/complaint/${encodeURIComponent(id)}`, {
        headers: { ...authHeaders() },
        credentials: 'include'
      });
      if (response.status === 401 || response.status === 403) {
        const errData = await response.json().catch(() => ({}));
        alert(errData.error || 'غير مصرح: لا تملك صلاحية عرض هذه الشكوى');
        if (response.status === 401) showLogin();
        return;
      }
      const c = await response.json();

      if (response.ok) {
        detailsBody.innerHTML = `
          <div class="details-grid">
            <div class="detail-item">
              <span class="detail-label">المشتكي</span>
              <span class="detail-value">${escapeHTML(c.citizenName || 'مجهول الهوية')}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">رقم الهاتف</span>
              <span class="detail-value">${escapeHTML(c.citizenPhone || 'غير متوفر')}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">البريد الإلكتروني</span>
              <span class="detail-value">${escapeHTML(c.citizenEmail || 'غير متوفر')}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">درجة الأهمية</span>
              <span class="detail-value priority-${c.priority}">${translatePriority(c.priority)}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">تاريخ التقديم</span>
              <span class="detail-value">${new Date(c.createdAt).toLocaleString('ar-DZ')}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">كود التتبع</span>
              <span class="detail-value">${escapeHTML(c.trackingCode)}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">البلدية</span>
              <span class="detail-value">${escapeHTML(c.metadata?.commune || 'غير محدد')}</span>
            </div>
            <div class="detail-item">
              <span class="detail-label">رقم الهوية (NIN)</span>
              <span class="detail-value">${escapeHTML(c.metadata?.nin || 'غير متوفر')}</span>
            </div>
            <div class="detail-item detail-full-width">
              <span class="detail-label">الموضوع</span>
              <div class="detail-box">${escapeHTML(c.title)}</div>
            </div>
            <div class="detail-item detail-full-width">
              <span class="detail-label">نص الشكوى الكامل</span>
              <div class="detail-box" style="white-space:pre-wrap; background:white;">${escapeHTML(c.content)}</div>
            </div>
            ${c.attachments && c.attachments.length > 0 ? `
              <div class="detail-item detail-full-width">
                <span class="detail-label">المرفقات (${c.attachments.length})</span>
                <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:10px;">
                  ${c.attachments.map(raw => { const att = normalizeAtt(raw); return `
                    <button type="button" data-filename="${escapeHTML(att.filename)}" data-name="${escapeHTML(att.originalName || att.filename)}" class="download-anchor download-btn" style="border:none;cursor:pointer;">
                      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                      تحميل: ${escapeHTML(att.originalName || att.filename)}
                    </button>
                  `; }).join('')}
                </div>
              </div>
            ` : '<div class="detail-item detail-full-width"><span class="detail-label">المرفقات</span><span class="detail-value">لا توجد مرفقات</span></div>'}
          </div>
        `;
        detailsModal.classList.add('show');
      } else {
        alert('تعذر جلب تفاصيل الشكوى');
      }
    } catch (err) { 
      console.error('Fetch details error:', err);
      alert('خطأ في جلب التفاصيل'); 
    }
  };

  const resolveComplaint = async (id, row) => {
    if (!confirm('هل تأكدت من حل هذه الشكوى نهائياً؟')) return;
    try {
      const response = await fetch(`/aflou-gov-gate/governor/resolve/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { ...authHeaders() },
        credentials: 'include'
      });
      if (response.ok) {
        const badge = row.querySelector('.status-badge');
        if (badge) {
          badge.className = 'status-badge status-resolved';
          badge.innerText = 'تم الحل';
        }
        const btn = row.querySelector('.btn-resolve');
        if (btn) btn.remove();
      } else {
        const d = await response.json().catch(() => ({}));
        alert(d.error || 'تعذر حل الشكوى');
      }
    } catch (err) { alert('خطأ في الاتصال'); }
  };

  const processSecretary = async (id, action) => {
    try {
      const response = await fetch('/aflou-gov-gate/secretary/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        credentials: 'include',
        body: JSON.stringify({ id, action })
      });
      if (response.ok) loadDashboard();
      else {
        const d = await response.json().catch(() => ({}));
        alert(d.error || 'تعذر المعالجة');
      }
    } catch (err) { alert('خطأ في المعالجة'); }
  };

  detailsBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('.download-btn');
    if (!btn) return;
    const filename = btn.dataset.filename;
    const dispName = btn.dataset.name || filename;
    try {
      const r = await fetch(`/aflou-gov-gate/attachments/${encodeURIComponent(filename)}`, {
        headers: { ...authHeaders() },
        credentials: 'include'
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        alert(d.error || 'تعذر تحميل المرفق');
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = dispName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      alert('خطأ في تحميل المرفق');
    }
  });

  closeModalBtn.onclick = () => detailsModal.classList.remove('show');
  window.onclick = (e) => { if (e.target == detailsModal) detailsModal.classList.remove('show'); };

  checkAuth();
});
