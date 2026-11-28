(() => {
  const SUPABASE_URL = 'https://rexfkxzqryyiiznoucdn.supabase.co';
  const PUBLISHABLE_KEY = 'sb_publishable_AxWQR9sIZw1XW6Q6N6bfkA_zN3wuEGt';
  const SESSION_KEY = 'keep_meatbrain_session';

  const stage = document.querySelector('#meatbrain-stage');
  const sessionState = document.querySelector('#meatbrain-session-state');
  const signoutButton = document.querySelector('#meatbrain-signout');
  const viewButtons = [...document.querySelectorAll('[data-meatbrain-view]')];
  const hearthCopy = document.querySelector('#hearth-meatbrain-copy');
  const hearthState = document.querySelector('#hearth-meatbrain-state');
  if (!stage) return;

  let session = readSession();
  let currentView = 'home';
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let items = [];
  let attendance = [];
  let addOpen = false;
  let editingId = null;
  let showPast = false;
  let initialized = false;
  let message = '';

  const escapeHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  })[character]);

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch { return null; }
  }

  function saveSession(value) {
    session = value;
    if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else localStorage.removeItem(SESSION_KEY);
    updateSessionChrome();
  }

  function updateSessionChrome() {
    if (!sessionState || !signoutButton) return;
    sessionState.textContent = session?.user?.email ? `Signed in · ${session.user.email}` : session ? 'Signed in' : 'Not signed in';
    signoutButton.hidden = !session;
    updateHearth();
  }

  function updateHearth() {
    if (!hearthCopy || !hearthState) return;
    if (!session) {
      hearthCopy.textContent = 'Your chosen context and anything you deliberately keep warm will gather here once Meatbrain is open.';
      hearthState.innerHTML = '<span></span>Meatbrain waiting';
      return;
    }
    if (!initialized) {
      hearthCopy.textContent = 'Opening the small live window into Lou’s Room…';
      hearthState.innerHTML = '<span></span>Checking Meatbrain';
      return;
    }
    const active = items.filter((item) => item.status === 'active');
    const names = active.slice(0, 2).map((item) => item.title).join(' · ');
    hearthCopy.textContent = active.length
      ? `${active.length} ${active.length === 1 ? 'thing is' : 'things are'} making space${names ? `: ${names}` : ''}.`
      : 'Nothing is asking for room just now. Missing data remains simply missing.';
    hearthState.innerHTML = '<span></span>Meatbrain connected';
  }

  async function authFetch(path, options = {}) {
    const response = await fetch(`${SUPABASE_URL}${path}`, {
      ...options,
      headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json', ...(options.headers || {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || 'Authentication failed');
    return data;
  }

  async function refreshSession() {
    if (!session?.refresh_token) return false;
    try {
      saveSession(await authFetch('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }),
      }));
      return true;
    } catch {
      saveSession(null);
      return false;
    }
  }

  async function rest(path, options = {}, retry = true) {
    if (!session?.access_token) throw new Error('Not signed in');
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'content-type': 'application/json',
        ...(options.headers || {}),
      },
    });
    if (response.status === 401 && retry && await refreshSession()) return rest(path, options, false);
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) throw new Error(data?.message || data?.details || 'Meatbrain request failed');
    return data;
  }

  function localYmd(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDate(value, withTime = false) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('en-GB', withTime
      ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  }

  function daysAgo(value) {
    const then = new Date(value).getTime();
    return Number.isFinite(then) ? Math.max(0, Math.floor((Date.now() - then) / 86400000)) : 0;
  }

  function temperature(item) {
    if (item.metadata?.pinned) return 'pinned';
    const age = daysAgo(item.updated_at || item.created_at);
    if (age <= 7) return 'warm';
    if (age <= 30) return 'held';
    return 'resting';
  }

  function historyFor(item) {
    return Array.isArray(item.metadata?.history) ? item.metadata.history : [];
  }

  function pushHistory(item, type, note = '') {
    return {
      ...(item.metadata || {}),
      history: [...historyFor(item), { at: new Date().toISOString(), type, note }],
    };
  }

  async function loadItems() {
    const uid = encodeURIComponent(session.user.id);
    items = await rest(`planner_items?select=*&user_id=eq.${uid}&space=eq.make_space&order=updated_at.desc`);
  }

  async function loadAttendance() {
    const start = localYmd(new Date(month.getFullYear(), month.getMonth(), 1));
    const end = localYmd(new Date(month.getFullYear(), month.getMonth() + 1, 0));
    const uid = encodeURIComponent(session.user.id);
    attendance = await rest(`home_ed_attendance?select=*&user_id=eq.${uid}&attendance_date=gte.${start}&attendance_date=lte.${end}&order=attendance_date`);
  }

  async function refreshAll() {
    await Promise.all([loadItems(), loadAttendance()]);
  }

  function selectView(name) {
    currentView = name;
    viewButtons.forEach((button) => {
      if (button.dataset.meatbrainView === name) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    render();
  }

  function authView(error = '') {
    return `<div class="cloudbrain-auth meatbrain-auth">
      <p class="owner">Lou’s Room</p><h2>Open Meatbrain</h2>
      <p>This is the same private data as the existing Railway prototype. Sign in once on this device; your password is sent directly to Meatbrain’s Supabase project and is never stored by the Keep.</p>
      <form class="cloudbrain-form" id="meatbrain-auth-form">
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <p class="form-message">${escapeHtml(error)}</p>
        <button class="crimson-button" type="submit">Open Lou’s Room</button>
      </form>
    </div>`;
  }

  function stageHeader(title, copy, action = '') {
    return `<div class="cloudbrain-stage-header"><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(copy)}</p></div>${action}</div>`;
  }

  function calendar() {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const firstOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
    const count = new Date(year, monthIndex + 1, 0).getDate();
    const marked = new Set(attendance.map((row) => row.attendance_date));
    const today = localYmd(new Date());
    const cells = [];
    for (let i = 0; i < firstOffset; i += 1) cells.push('<span class="blank" aria-hidden="true"></span>');
    for (let day = 1; day <= count; day += 1) {
      const value = localYmd(new Date(year, monthIndex, day));
      const classes = ['meatbrain-day', marked.has(value) ? 'marked' : '', value === today ? 'today' : ''].filter(Boolean).join(' ');
      cells.push(`<button type="button" class="${classes}" data-attendance-date="${value}" ${value > today ? 'disabled' : ''} aria-pressed="${marked.has(value)}" aria-label="${value}">${day}</button>`);
    }
    return `<div class="meatbrain-calendar-head"><button type="button" data-month-step="-1" aria-label="Previous month">←</button><h3>${new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(month)}</h3><button type="button" data-month-step="1" aria-label="Next month">→</button></div>
      <div class="meatbrain-calendar"><span class="weekday">Mon</span><span class="weekday">Tue</span><span class="weekday">Wed</span><span class="weekday">Thu</span><span class="weekday">Fri</span><span class="weekday">Sat</span><span class="weekday">Sun</span>${cells.join('')}</div>`;
  }

  function previewItems() {
    const active = items.filter((item) => item.status === 'active').sort((a, b) => Number(Boolean(b.metadata?.pinned)) - Number(Boolean(a.metadata?.pinned))).slice(0, 3);
    if (!active.length) return '<div class="cloudbrain-empty">Nothing is asking for room just now.</div>';
    return `<div class="meatbrain-preview-list">${active.map((item) => `<div class="meatbrain-preview"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(temperature(item))} · touched ${daysAgo(item.updated_at || item.created_at)}d ago</small></div>`).join('')}</div>`;
  }

  function homeView() {
    const marked = attendance.length;
    return `${stageHeader('Your room', 'A small live window into what is asking for attention—not a demand to quantify yourself.')}
      <p class="meatbrain-message">${escapeHtml(message)}</p>
      <div class="meatbrain-overview">
        <article class="cloudbrain-card full"><div class="cloudbrain-card-header"><h3>Make Space</h3><button class="quiet-button" type="button" data-open-meatbrain="make_space">Open</button></div><div style="padding:0 17px 17px">${previewItems()}</div></article>
        <article class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Home-ed attendance</h3><span>${marked} marked this month</span></div><div style="padding:17px">${calendar()}</div></article>
        <article class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Health & cycle</h3><span>next room to make</span></div><div class="meatbrain-health-placeholder" style="padding:17px"><div class="tag-preview"><span>Cycle</span><span>Pain</span><span>Energy</span><span>Sleep</span><span>Medication</span></div><p class="panel-copy">Useful records, deliberately retrieved. Missing days stay simply missing.</p><button class="quiet-button" type="button" data-open-meatbrain="health">See the boundary</button></div></article>
      </div>`;
  }

  function addForm() {
    return `<form class="meatbrain-form" id="meatbrain-add-form">
      <label>Make space for…<input name="title" required placeholder="House of Leaves, the garden, a Hearth Night…"></label>
      <label>Notes, if useful<textarea name="notes" placeholder="Enough context that future-you knows what you meant."></textarea></label>
      <div class="meatbrain-form-actions"><button class="quiet-button" type="button" data-cancel-add>Cancel</button><button class="crimson-button" type="submit">Keep it warm</button></div>
    </form>`;
  }

  function itemCard(item) {
    const editing = editingId === item.id;
    const history = historyFor(item).slice().reverse().slice(0, 8);
    return `<article class="meatbrain-item ${item.metadata?.pinned ? 'pinned' : ''}" data-item-id="${escapeHtml(item.id)}">
      <div class="meatbrain-item-head"><h3>${escapeHtml(item.title)}</h3>${item.metadata?.pinned ? '<span aria-label="Pinned">✦</span>' : ''}</div>
      ${item.notes ? `<p>${escapeHtml(item.notes)}</p>` : ''}
      <div class="meatbrain-meta"><span class="meatbrain-temperature">${escapeHtml(temperature(item))}</span><span>touched ${daysAgo(item.updated_at || item.created_at)}d ago</span></div>
      <div class="meatbrain-actions">
        <button type="button" data-item-action="warm">Still want this</button><button type="button" data-item-action="pin">${item.metadata?.pinned ? 'Unpin' : 'Pin'}</button><button type="button" data-item-action="edit">Notes</button><button type="button" data-item-action="done">Done</button><button type="button" data-item-action="let_go">Let go</button>
      </div>
      ${editing ? `<form class="meatbrain-form" data-edit-form="${escapeHtml(item.id)}" style="margin-top:14px;margin-bottom:0"><label>What does this mean now?<textarea name="notes">${escapeHtml(item.notes || '')}</textarea></label><div class="meatbrain-form-actions"><button class="quiet-button" type="button" data-cancel-edit>Cancel</button><button class="crimson-button" type="submit">Save & warm</button></div></form>` : ''}
      ${history.length ? `<details class="meatbrain-history"><summary>Recent thread · ${history.length} ${history.length === 1 ? 'entry' : 'entries'}</summary><ol>${history.map((entry) => `<li><strong>${escapeHtml(entry.type || 'note')}</strong> · ${formatDate(entry.at, true)}${entry.note ? `<br>${escapeHtml(entry.note)}` : ''}</li>`).join('')}</ol></details>` : ''}
    </article>`;
  }

  function makeSpaceView() {
    const visible = items.filter((item) => showPast ? item.status !== 'active' : item.status === 'active');
    const action = `<button class="quiet-button" type="button" data-toggle-add>${addOpen ? 'Close' : '＋ Make space'}</button>`;
    return `${stageHeader('Make Space', 'Temperature is attention, not judgement.', action)}<p class="meatbrain-message">${escapeHtml(message)}</p>${addOpen ? addForm() : ''}
      <div class="meatbrain-list">${visible.length ? visible.map(itemCard).join('') : `<div class="cloudbrain-empty">${showPast ? 'Nothing has been set down yet.' : 'Nothing is asking for room just now.'}</div>`}</div>
      <button class="quiet-button" type="button" data-toggle-past style="margin-top:16px">${showPast ? 'Show active' : 'Show done / let go'}</button>`;
  }

  function attendanceView() {
    return `${stageHeader('Home-ed attendance', 'Tap a day to mark or unmark it. A box is enough.')}<p class="meatbrain-message">${escapeHtml(message)}</p><article class="cloudbrain-card"><div style="padding:22px">${calendar()}</div></article>`;
  }

  function healthView() {
    return `${stageHeader('Health & cycle', 'The next part of Lou’s Room: useful patterns without compulsory tracking.')}
      <article class="cloudbrain-card meatbrain-health-placeholder" style="padding:clamp(24px,5vw,44px)"><p class="owner">Deliberate boundary</p><h3>Not connected yet</h3><div class="tag-preview"><span>Cycle</span><span>Flow</span><span>Pain</span><span>Energy</span><span>Sleep</span><span>Medication</span><span>Notes</span></div><p class="panel-copy">This will be writable here and selectively available elsewhere. We’ll shape the records before creating them, rather than inherit a tracker’s assumptions by accident.</p></article>`;
  }

  function render() {
    updateSessionChrome();
    if (!session) { stage.innerHTML = authView(); return; }
    if (currentView === 'make_space') stage.innerHTML = makeSpaceView();
    else if (currentView === 'attendance') stage.innerHTML = attendanceView();
    else if (currentView === 'health') stage.innerHTML = healthView();
    else stage.innerHTML = homeView();
  }

  function loading(copy = 'Opening Lou’s Room…') {
    stage.innerHTML = `<div class="cloudbrain-loading"><span></span><p>${escapeHtml(copy)}</p></div>`;
  }

  async function updateItem(id, patch) {
    await rest(`planner_items?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(session.user.id)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
    });
    await loadItems();
  }

  async function createItem(form) {
    const formData = new FormData(form);
    const title = String(formData.get('title') || '').trim();
    const notes = String(formData.get('notes') || '').trim();
    if (!title) return;
    const now = new Date().toISOString();
    await rest('planner_items', {
      method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        user_id: session.user.id, space: 'make_space', title, notes: notes || null, status: 'active',
        metadata: { pinned: false, history: [{ at: now, type: 'created', note: notes }] },
      }),
    });
    addOpen = false;
    message = 'Kept warm.';
    await loadItems();
  }

  async function toggleAttendance(date) {
    const existing = attendance.find((row) => row.attendance_date === date);
    if (existing) {
      await rest(`home_ed_attendance?id=eq.${encodeURIComponent(existing.id)}&user_id=eq.${encodeURIComponent(session.user.id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      message = 'Attendance mark removed.';
    } else {
      await rest('home_ed_attendance', {
        method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: session.user.id, attendance_date: date, category: 'home_ed', colour_key: 'attendance' }),
      });
      message = 'Attendance marked.';
    }
    await loadAttendance();
  }

  viewButtons.forEach((button) => button.addEventListener('click', () => selectView(button.dataset.meatbrainView)));
  document.querySelector('[data-hearth-meatbrain]')?.addEventListener('click', () => {
    document.querySelector('[data-room-target="lou"]')?.click();
    selectView('home');
  });

  stage.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      if (event.target.id === 'meatbrain-auth-form') {
        loading('Opening Meatbrain…');
        const formData = new FormData(event.target);
        const data = await authFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: String(formData.get('email') || '').trim(), password: String(formData.get('password') || '') }) });
        saveSession(data);
        await refreshAll();
        initialized = true;
        message = '';
        render();
      } else if (event.target.id === 'meatbrain-add-form') {
        await createItem(event.target);
        render();
      } else if (event.target.matches('[data-edit-form]')) {
        const id = event.target.dataset.editForm;
        const item = items.find((entry) => entry.id === id);
        const notes = String(new FormData(event.target).get('notes') || '').trim();
        await updateItem(id, { notes: notes || null, status: 'active', metadata: pushHistory(item, 'note', notes) });
        editingId = null;
        message = 'Saved and warmed.';
        render();
      }
    } catch (error) {
      if (!session) stage.innerHTML = authView(error.message);
      else { message = error.message; render(); }
    }
  });

  stage.addEventListener('click', async (event) => {
    const target = event.target.closest('button');
    if (!target || !session) return;
    try {
      if (target.dataset.openMeatbrain) { selectView(target.dataset.openMeatbrain); return; }
      if (target.hasAttribute('data-toggle-add')) { addOpen = !addOpen; render(); return; }
      if (target.hasAttribute('data-cancel-add')) { addOpen = false; render(); return; }
      if (target.hasAttribute('data-toggle-past')) { showPast = !showPast; render(); return; }
      if (target.hasAttribute('data-cancel-edit')) { editingId = null; render(); return; }
      if (target.dataset.monthStep) {
        month = new Date(month.getFullYear(), month.getMonth() + Number(target.dataset.monthStep), 1);
        loading('Turning the calendar…');
        await loadAttendance();
        render();
        return;
      }
      if (target.dataset.attendanceDate) {
        await toggleAttendance(target.dataset.attendanceDate);
        render();
        return;
      }
      if (target.dataset.itemAction) {
        const card = target.closest('[data-item-id]');
        const id = card?.dataset.itemId;
        const item = items.find((entry) => entry.id === id);
        if (!item) return;
        const action = target.dataset.itemAction;
        if (action === 'edit') { editingId = editingId === id ? null : id; render(); return; }
        if (action === 'warm') await updateItem(id, { status: 'active', metadata: pushHistory(item, 'warmed') });
        if (action === 'pin') await updateItem(id, { metadata: { ...pushHistory(item, item.metadata?.pinned ? 'unpinned' : 'pinned'), pinned: !item.metadata?.pinned } });
        if (action === 'done') await updateItem(id, { status: 'done', metadata: pushHistory(item, 'done') });
        if (action === 'let_go') await updateItem(id, { status: 'let_go', metadata: pushHistory(item, 'let_go') });
        message = action === 'warm' ? 'Still warm.' : action === 'pin' ? 'Pin changed.' : action === 'done' ? 'Marked done.' : 'Set down.';
        render();
      }
    } catch (error) {
      message = error.message;
      render();
    }
  });

  signoutButton?.addEventListener('click', async () => {
    try { await authFetch('/auth/v1/logout', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token || ''}` } }); } catch { /* local sign-out still proceeds */ }
    saveSession(null);
    items = [];
    attendance = [];
    initialized = false;
    render();
  });

  async function initialize() {
    if (!session || initialized) { render(); return; }
    loading();
    try {
      await refreshAll();
      initialized = true;
      render();
    } catch (error) {
      if (error.message === 'Not signed in') saveSession(null);
      else message = error.message;
      render();
    }
  }

  const roomButton = document.querySelector('[data-room-target="lou"]');
  roomButton?.addEventListener('click', initialize);
  window.addEventListener('hashchange', () => { if (window.location.hash === '#lou') initialize(); });
  updateSessionChrome();
  if (session || window.location.hash === '#lou') initialize();
  else render();
})();
