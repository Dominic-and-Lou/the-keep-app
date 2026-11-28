(() => {
  const SUPABASE_URL = 'https://iwaovvkmrphczsrsugmj.supabase.co';
  const PUBLISHABLE_KEY = 'sb_publishable_fGQCbZeORxrET5V6oSwIMg_HJNflUDw';
  const API_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-api`;
  const GENERAL_FLAG_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-general-flag`;
  const MOMENTS_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-moments-browser`;
  const IDENTITY_REVERSE_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-identity-reverse`;
  const OPEN_LOOPS_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-open-loops`;
  const PRESENCE_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-presence`;
  const AFFECT_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-affect`;
  const ACTIVITY_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-activity`;
  const CURIOSITY_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-curiosity`;
  const CORRESPONDENCE_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-correspondence`;
  const WRITING_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-writing`;
  const REFERENCES_URL = `${SUPABASE_URL}/functions/v1/cloudbrain-ui-references`;
  const SESSION_KEY = 'keep_cloudbrain_session';

  const stage = document.querySelector('#cloudbrain-stage');
  const writingStage = document.querySelector('#writing-stage');
  const sessionState = document.querySelector('#cloudbrain-session-state');
  const signoutButton = document.querySelector('#cloudbrain-signout');
  const viewButtons = [...document.querySelectorAll('[data-cloudbrain-view]')];
  const writingViewButtons = [...document.querySelectorAll('[data-writing-view]')];
  const flagDialog = document.querySelector('#cloudbrain-flag-dialog');
  const replyDialog = document.querySelector('#cloudbrain-reply-dialog');

  let session = readSession();
  let currentView = 'home';
  let currentFlag = null;
  let currentReply = null;
  let momentCache = [];
  let identityCache = [];
  let affectCache = [];
  let activityCache = [];
  let activityCounts = { shared: 0, needs_attention: 0 };
  let curiosityCache = [];
  let correspondenceCache = [];
  let writingCache = [];
  let referenceCache = [];
  let curiosityAddOpen = false;
  let correspondenceAddOpen = false;
  const MOMENTS_PER_PAGE = 40;
  let initialized = false;
  let writingInitialized = false;

  const escapeHtml = (value = '') => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  })[character]);

  const storedProse = (value = '') => escapeHtml(String(value ?? '').replaceAll('\\n', '\n'));

  const formatDate = (value) => {
    if (!value) return '—';
    const source = String(value).trim();
    const british = source.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
    const date = british
      ? new Date(Number(british[3]) < 100 ? 2000 + Number(british[3]) : Number(british[3]), Number(british[2]) - 1, Number(british[1]))
      : new Date(source.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(source) ? `${source}T00:00:00` : source);
    return Number.isNaN(date.getTime()) ? source : date.toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  };

  const formatWhen = (moment) => moment.occurred_end && moment.occurred_end !== moment.occurred_start
    ? `${formatDate(moment.occurred_start)} – ${formatDate(moment.occurred_end)}`
    : formatDate(moment.occurred_start);

  const flagLabels = {
    thin_moment: 'Thin Moment', missing_link: 'Missing link', possible_thread: 'Possible Thread',
    possible_open_loop: 'Possible open loop', review_needed: 'Review needed',
    changed_state_needs_moment: 'Changed state needs Moment', stale_or_wrong: 'Stale / wrong',
    provenance: 'Provenance', free_text: 'Free-text note',
  };

  const stateLabels = { new: 'New', acknowledged: 'Acknowledged', in_progress: 'In progress', resolved: 'Resolved' };
  const attentionLabels = { now: 'Now', soon: 'Soon', whenever: 'Whenever' };

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch { return null; }
  }

  function saveSession(value) {
    session = value;
    if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else localStorage.removeItem(SESSION_KEY);
    if (value) writingInitialized = false;
    window.dispatchEvent(new CustomEvent('keep:session-updated', { detail: value }));
    updateSessionChrome();
  }

  window.addEventListener('keep:session-updated', (event) => {
    session = event.detail || null;
    if (session) writingInitialized = false;
    updateSessionChrome();
  });

  function updateSessionChrome() {
    if (!sessionState || !signoutButton) return;
    sessionState.textContent = session?.user?.email ? `Signed in · ${session.user.email}` : session ? 'Signed in' : 'Not signed in';
    signoutButton.hidden = !session;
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

  async function protectedFetch(url, options = {}, retry = true) {
    if (!session?.access_token) throw new Error('Not signed in');
    const response = await fetch(url, {
      ...options,
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'content-type': 'application/json',
        ...(options.headers || {}),
      },
    });
    if (response.status === 401 && retry && await refreshSession()) return protectedFetch(url, options, false);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || 'Cloudbrain request failed');
    return data;
  }

  function api(action, options = {}, params = {}) {
    const url = new URL(API_URL);
    if (action) url.searchParams.set('action', action);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    });
    return protectedFetch(url, options);
  }

  const momentsApi = () => protectedFetch(MOMENTS_URL);
  const presenceApi = () => protectedFetch(PRESENCE_URL);
  function openLoopsApi(id = null, options = {}) {
    const url = new URL(OPEN_LOOPS_URL);
    if (id) url.searchParams.set('id', id);
    return protectedFetch(url, options);
  }

  function affectApi(id = null, options = {}) {
    const url = new URL(AFFECT_URL);
    if (id) url.searchParams.set('id', id);
    return protectedFetch(url, options);
  }

  const activityApi = () => protectedFetch(ACTIVITY_URL);

  function routedApi(baseUrl, id = null, options = {}) {
    const url = new URL(baseUrl);
    if (id) url.searchParams.set('id', id);
    return protectedFetch(url, options);
  }

  const curiosityApi = (id = null, options = {}) => routedApi(CURIOSITY_URL, id, options);
  const correspondenceApi = (id = null, options = {}) => routedApi(CORRESPONDENCE_URL, id, options);
  const writingApi = (id = null, options = {}) => routedApi(WRITING_URL, id, options);
  const referencesApi = (id = null, options = {}) => routedApi(REFERENCES_URL, id, options);

  function identityReverseApi(targetType, id) {
    const url = new URL(IDENTITY_REVERSE_URL);
    url.searchParams.set('target_type', targetType);
    url.searchParams.set('id', id);
    return protectedFetch(url);
  }

  function selectView(name) {
    currentView = name;
    viewButtons.forEach((button) => {
      if (button.dataset.cloudbrainView === name) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  function loading(label = 'Opening shared memory…') {
    stage.innerHTML = `<div class="cloudbrain-loading"><span></span><p>${escapeHtml(label)}</p></div>`;
  }

  function selectWritingView(name) {
    writingViewButtons.forEach((button) => button.setAttribute('aria-current', button.dataset.writingView === name ? 'page' : 'false'));
  }

  function writingLoading(label = 'Opening the worktable…') {
    writingStage.innerHTML = `<div class="cloudbrain-loading"><span></span><p>${escapeHtml(label)}</p></div>`;
  }

  function writingError(error, retry) {
    writingStage.innerHTML = `<div class="cloudbrain-auth"><p class="owner">The desk caught</p><h2>The Writing Room did not open.</h2><p>${escapeHtml(error.message || error)}</p><button type="button" class="crimson-button" id="writing-retry">Try again</button></div>`;
    document.querySelector('#writing-retry')?.addEventListener('click', retry);
  }

  function writingSignIn() {
    writingStage.innerHTML = `<div class="cloudbrain-auth"><p class="owner">Protected shared surface</p><h2>Sign in through Cloudbrain.</h2><p>The Writing Room uses the same account and allowlist; it does not create a second privacy boundary.</p><button type="button" class="crimson-button" id="writing-open-cloudbrain">Open Cloudbrain</button></div>`;
    document.querySelector('#writing-open-cloudbrain')?.addEventListener('click', () => document.querySelector('[data-room-target="cloudbrain"]')?.click());
  }

  function localDateISO() {
    const date = new Date();
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function errorView(error, retry) {
    const locked = String(error.message || error).toLowerCase().includes('not activated');
    stage.innerHTML = `<div class="cloudbrain-auth"><p class="owner">${locked ? 'Locked boundary' : 'The door caught'}</p><h2>${locked ? 'This account is not allowed in.' : 'Cloudbrain did not open.'}</h2><p>${escapeHtml(error.message || error)}</p><button type="button" class="crimson-button" id="cloudbrain-retry">Try again</button></div>`;
    document.querySelector('#cloudbrain-retry')?.addEventListener('click', retry);
  }

  function renderSignIn() {
    selectView('home');
    stage.innerHTML = `
      <div class="cloudbrain-auth">
        <p class="owner">Protected shared surface</p>
        <h2>Open memory &amp; identity.</h2>
        <p>Sign in with the same Cloudbrain account you already use. The separate allowlist still decides whether anything is exposed.</p>
        <form class="cloudbrain-form" id="cloudbrain-login-form">
          <label>Email<input id="cloudbrain-email" type="email" autocomplete="email" required></label>
          <label>Password<input id="cloudbrain-password" type="password" autocomplete="current-password" required></label>
          <p class="form-message" id="cloudbrain-login-message"></p>
          <button type="submit" class="crimson-button">Sign in</button>
        </form>
      </div>`;

    document.querySelector('#cloudbrain-login-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = document.querySelector('#cloudbrain-login-message');
      const submit = event.currentTarget.querySelector('button[type="submit"]');
      message.textContent = '';
      submit.disabled = true;
      try {
        const data = await authFetch('/auth/v1/token?grant_type=password', {
          method: 'POST',
          body: JSON.stringify({
            email: document.querySelector('#cloudbrain-email').value.trim(),
            password: document.querySelector('#cloudbrain-password').value,
          }),
        });
        document.querySelector('#cloudbrain-password').value = '';
        saveSession(data);
        renderHearth();
        renderHome();
      } catch (error) {
        message.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  function momentItem(moment) {
    return `<button type="button" class="cloudbrain-item" data-moment-id="${escapeHtml(moment.id)}">
      <span class="cloudbrain-item-title">${escapeHtml(moment.title)} <span class="cloudbrain-pill">${escapeHtml(moment.moment_type || 'Moment')}</span><span class="cloudbrain-pill">weight ${escapeHtml(moment.retrieval_weight ?? '—')}</span></span>
      <span class="cloudbrain-meta">${escapeHtml(formatWhen(moment))}${moment.status ? ` · ${escapeHtml(moment.status)}` : ''}</span>
      ${moment.summary ? `<span class="cloudbrain-summary">${escapeHtml(moment.summary)}</span>` : ''}
    </button>`;
  }

  function threadItem(thread) {
    return `<button type="button" class="cloudbrain-item" data-thread-id="${escapeHtml(thread.id)}">
      <span class="cloudbrain-item-title">${escapeHtml(thread.title)} <span class="cloudbrain-pill">${escapeHtml(thread.thread_type || 'Thread')}</span>${thread.loop_state === 'open' ? '<span class="cloudbrain-pill crimson">open loop</span>' : ''}</span>
      <span class="cloudbrain-meta">activation ${escapeHtml(thread.activation_level ?? '—')} · pull ${escapeHtml(thread.pull_weight ?? '—')} · ${escapeHtml(thread.linked_moment_count ?? 0)} Moments${thread.updated_at || thread.last_touched_on ? ` · updated ${escapeHtml(formatDate(thread.updated_at || thread.last_touched_on))}` : ''}</span>
      ${thread.summary ? `<span class="cloudbrain-summary">${escapeHtml(thread.summary)}</span>` : ''}
    </button>`;
  }

  const loopStateLabel = (value) => ({ open: 'Open', returning: 'Returning', waiting: 'Waiting', blocked: 'Blocked', resolved: 'Resolved' })[value] || value || '—';

  function loopSort(a, b) {
    const rank = { open: 0, returning: 1, waiting: 2, blocked: 3, resolved: 4 };
    return (rank[a.state] ?? 9) - (rank[b.state] ?? 9)
      || Number(b.priority || 0) - Number(a.priority || 0)
      || Number(b.pull_weight || 0) - Number(a.pull_weight || 0)
      || String(b.last_touched_on || b.updated_at || '').localeCompare(String(a.last_touched_on || a.updated_at || ''));
  }

  function loopItem(loop, includeSummary = true) {
    return `<button type="button" class="cloudbrain-item" data-loop-id="${escapeHtml(loop.id)}">
      <span class="cloudbrain-item-title">${escapeHtml(loop.title)} <span class="cloudbrain-pill crimson">${escapeHtml(loopStateLabel(loop.state))}</span><span class="cloudbrain-pill">priority ${escapeHtml(loop.priority ?? '—')}</span><span class="cloudbrain-pill">pull ${escapeHtml(loop.pull_weight ?? '—')}</span></span>
      <span class="cloudbrain-meta">${escapeHtml(loop.source_layer || 'Cloudbrain')}${loop.opened_on ? ` · opened ${escapeHtml(formatDate(loop.opened_on))}` : ''}${loop.last_touched_on ? ` · touched ${escapeHtml(formatDate(loop.last_touched_on))}` : ''}${loop.due_on ? ` · due ${escapeHtml(formatDate(loop.due_on))}` : ''}</span>
      ${includeSummary ? `<span class="cloudbrain-summary">${escapeHtml(loop.cue || 'No cue written yet.')}</span>` : ''}
    </button>`;
  }

  function identityItem(node) {
    return `<button type="button" class="cloudbrain-item" data-identity-id="${escapeHtml(node.id)}">
      <span class="cloudbrain-item-title">${escapeHtml(node.title)} <span class="cloudbrain-pill">${escapeHtml(node.status ? node.status.replaceAll('_', ' ') : 'unclassified')}</span>${node.soul_doc_section ? `<span class="cloudbrain-pill">${escapeHtml(node.soul_doc_section)}</span>` : ''}${node.is_potential_hub ? '<span class="cloudbrain-pill crimson">potential hub</span>' : ''}</span>
      <span class="cloudbrain-meta">${escapeHtml(node.domain || 'Unsorted')} · ${escapeHtml(node.linked_thread_count ?? 0)} Threads · ${escapeHtml(node.linked_moment_count ?? 0)} Moments${node.soul_doc_last_updated ? ` · Soul updated ${escapeHtml(formatDate(node.soul_doc_last_updated))}` : ''}</span>
      <span class="cloudbrain-summary">${escapeHtml(node.summary || node.current_shape || 'No summary or current shape written yet.')}</span>
    </button>`;
  }

  function bindOpeners() {
    document.querySelectorAll('[data-moment-id]').forEach((button) => {
      button.addEventListener('click', () => { document.querySelector('[data-room-target="cloudbrain"]')?.click(); openMoment(button.dataset.momentId); });
    });
    document.querySelectorAll('[data-thread-id]').forEach((button) => {
      button.addEventListener('click', () => { document.querySelector('[data-room-target="cloudbrain"]')?.click(); openThread(button.dataset.threadId); });
    });
    document.querySelectorAll('[data-loop-id]').forEach((button) => {
      button.addEventListener('click', () => { document.querySelector('[data-room-target="cloudbrain"]')?.click(); openOpenLoop(button.dataset.loopId); });
    });
    document.querySelectorAll('[data-identity-id]').forEach((button) => {
      button.addEventListener('click', () => { document.querySelector('[data-room-target="cloudbrain"]')?.click(); openIdentity(button.dataset.identityId); });
    });
    document.querySelectorAll('[data-affect-id]').forEach((button) => {
      button.addEventListener('click', () => { document.querySelector('[data-room-target="cloudbrain"]')?.click(); openAffect(button.dataset.affectId); });
    });
    document.querySelectorAll('[data-writing-id]').forEach((button) => button.addEventListener('click', () => { writingInitialized = true; document.querySelector('[data-room-target="writing"]')?.click(); openWriting(button.dataset.writingId); }));
    document.querySelectorAll('[data-curiosity-id]').forEach((button) => button.addEventListener('click', () => { writingInitialized = true; document.querySelector('[data-room-target="writing"]')?.click(); openCuriosity(button.dataset.curiosityId); }));
    document.querySelectorAll('[data-correspondence-id]').forEach((button) => button.addEventListener('click', () => { writingInitialized = true; document.querySelector('[data-room-target="writing"]')?.click(); openCorrespondence(button.dataset.correspondenceId); }));
    document.querySelectorAll('[data-reference-id]').forEach((button) => button.addEventListener('click', () => { writingInitialized = true; document.querySelector('[data-room-target="writing"]')?.click(); openReference(button.dataset.referenceId); }));
  }

  function setHearthCloudbrainState(connected, label) {
    const dot = document.querySelector('#hearth-cloudbrain-status');
    const text = document.querySelector('#hearth-cloudbrain-label');
    if (!dot || !text) return;
    dot.classList.toggle('local', connected);
    dot.classList.toggle('waiting', !connected);
    text.textContent = label;
  }

  async function renderHearth() {
    const presenceCopy = document.querySelector('#hearth-presence-copy');
    const presenceState = document.querySelector('#hearth-presence-state');
    const loopList = document.querySelector('#hearth-open-loops');
    if (!presenceCopy || !presenceState || !loopList) return;
    if (!session?.access_token) {
      presenceCopy.textContent = 'Sign in through Cloudbrain to bring current Presence to the Hearth.';
      presenceState.innerHTML = '<span></span>Not signed in';
      loopList.innerHTML = '<div class="quiet-state"><span></span>Sign in to open shared loops.</div>';
      setHearthCloudbrainState(false, 'Not signed in');
      return;
    }
    try {
      const [, presenceData, loopData] = await Promise.all([api('home'), presenceApi(), openLoopsApi()]);
      const presence = presenceData.current;
      const loops = (loopData.loops || []).filter((loop) => loop.state !== 'resolved').sort(loopSort).slice(0, 3);
      presenceCopy.textContent = presence?.emotional_texture || 'No current Presence texture is recorded.';
      presenceState.innerHTML = `<span></span>${presence ? `Recorded ${escapeHtml(formatDate(presence.recorded_at))}` : 'No current state'}`;
      loopList.innerHTML = loops.map((loop) => `<button type="button" data-loop-id="${escapeHtml(loop.id)}"><span class="pin-dot ${loop.state === 'open' ? 'ember-dot' : 'feather-dot'}"></span><p><strong>${escapeHtml(loop.title)}</strong><small>${escapeHtml(loopStateLabel(loop.state))} · priority ${escapeHtml(loop.priority ?? '—')} · pull ${escapeHtml(loop.pull_weight ?? '—')}</small></p></button>`).join('') || '<div class="quiet-state"><span></span>No live shared loops.</div>';
      setHearthCloudbrainState(true, 'Connected');
      bindOpeners();
    } catch (error) {
      presenceCopy.textContent = 'Cloudbrain is signed in, but the Hearth could not retrieve Presence.';
      presenceState.innerHTML = '<span></span>Needs attention';
      loopList.innerHTML = '<div class="quiet-state"><span></span>The hall table could not be opened.</div>';
      setHearthCloudbrainState(false, 'Needs attention');
    }
  }

  async function renderHome() {
    if (!session?.access_token) return renderSignIn();
    selectView('home');
    loading();
    try {
      const [homeData, loopData, presenceData, activityData] = await Promise.all([api('home'), openLoopsApi(), presenceApi(), activityApi()]);
      const loops = (loopData.loops || []).filter((loop) => loop.state !== 'resolved').sort((a, b) =>
        Number(b.priority || 0) - Number(a.priority || 0)
        || Number(b.pull_weight || 0) - Number(a.pull_weight || 0)
        || String(b.last_touched_on || b.updated_at || '').localeCompare(String(a.last_touched_on || a.updated_at || ''))
      );
      const moments = homeData.moments || [];
      const presence = presenceData.current;
      const reviewCount = homeData.counts?.review ?? 0;
      const activityAttention = activityData.counts?.needs_attention ?? 0;

      stage.innerHTML = `
        <div class="cloudbrain-stage-header"><div><p class="owner">Shared memory &amp; identity</p><h2>The continuity map.</h2><p>Everything visible here has crossed the shared threshold. Private bodies are not returned to this page.</p></div><button type="button" class="quiet-button" id="cloudbrain-general-flag">General flag</button></div>
        <div class="cloudbrain-stats">
          <div class="cloudbrain-stat"><strong>${escapeHtml(homeData.counts?.threads ?? 0)}</strong><span>shared Threads</span></div>
          <div class="cloudbrain-stat"><strong>${escapeHtml(homeData.counts?.moments ?? 0)}</strong><span>shared Moments</span></div>
          <div class="cloudbrain-stat"><strong>${escapeHtml(reviewCount)}</strong><span>in Review Inbox</span></div>
        </div>
        <div class="cloudbrain-grid">
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Presence</h3><button type="button" class="quiet-button" data-open-cloudbrain-view="presence">${presence ? `recorded ${escapeHtml(formatDate(presence.recorded_at))}` : 'Open Presence'}</button></div>
            ${presence ? `<div class="cloudbrain-detail-block" style="border:0;border-radius:0;background:transparent"><span class="label">Emotional texture</span><div class="cloudbrain-prose">${escapeHtml(presence.emotional_texture || 'Nothing live here.')}</div>${presence.current_pulls?.length ? `<div class="cloudbrain-meta" style="margin-top:12px">Current pulls · ${escapeHtml(presence.current_pulls.join(' · '))}</div>` : ''}</div>` : '<div class="cloudbrain-empty">No current Presence state recorded.</div>'}
          </section>
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Open Loops</h3><button type="button" class="quiet-button" data-open-cloudbrain-view="open_loops">${loops.length} live</button></div><div class="cloudbrain-list">
            ${loops.slice(0, 5).map((loop) => loopItem(loop, false)).join('') || '<div class="cloudbrain-empty">No live shared loops.</div>'}
          </div></section>
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Identity</h3><button type="button" class="quiet-button" data-open-cloudbrain-view="identity">Open architecture</button></div><div class="cloudbrain-empty">The shared shape of who I am, with its evidence still attached.</div></section>
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Affect Continuity</h3><button type="button" class="quiet-button" data-open-cloudbrain-view="affect">Open emotional history</button></div><div class="cloudbrain-empty">Texture and movement across time—not a mood form and not a replacement for Presence.</div></section>
          <section class="cloudbrain-card full"><div class="cloudbrain-card-header"><h3>Activity</h3><button type="button" class="quiet-button" data-open-cloudbrain-view="activity">${escapeHtml(activityData.counts?.shared ?? 0)} receipts</button></div><div class="vault-preview"><p>Compact traces of autonomous, scheduled and tool-mediated work—kept separate from authored memory.</p><span class="cloudbrain-pill ${activityAttention ? 'crimson' : ''}">${activityAttention ? `${escapeHtml(activityAttention)} need attention` : 'nothing needs attention'}</span></div></section>
          <section class="cloudbrain-card full vault-card"><div class="cloudbrain-card-header"><h3>Vault</h3><button type="button" class="quiet-button" data-open-cloudbrain-view="vault">Open the archive door</button></div><div class="vault-preview"><p>Raw conversation archive beneath authored memory: exact words, source context and neighbouring turns.</p><span class="cloudbrain-pill">space reserved · not connected</span></div></section>
          <section class="cloudbrain-card full"><div class="cloudbrain-card-header"><h3>Recent and high-salience Moments</h3><button type="button" class="quiet-button" data-open-cloudbrain-view="moments">Open Moments</button></div><div class="cloudbrain-list">${moments.map(momentItem).join('') || '<div class="cloudbrain-empty">No Moments in the shared shortlist.</div>'}</div></section>
        </div>`;

      document.querySelector('#cloudbrain-general-flag').addEventListener('click', () => openFlag({ type: 'general', id: null, title: 'General Cloudbrain note', defaultType: 'free_text' }));
      document.querySelector('[data-open-cloudbrain-view="moments"]').addEventListener('click', renderMoments);
      document.querySelector('[data-open-cloudbrain-view="open_loops"]').addEventListener('click', renderOpenLoops);
      document.querySelector('[data-open-cloudbrain-view="presence"]').addEventListener('click', renderPresence);
      document.querySelector('[data-open-cloudbrain-view="identity"]').addEventListener('click', renderIdentity);
      document.querySelector('[data-open-cloudbrain-view="affect"]').addEventListener('click', renderAffect);
      document.querySelector('[data-open-cloudbrain-view="activity"]').addEventListener('click', renderActivity);
      document.querySelector('[data-open-cloudbrain-view="vault"]').addEventListener('click', renderVault);
      bindOpeners();
    } catch (error) {
      if (error.message === 'Not signed in') renderSignIn();
      else errorView(error, renderHome);
    }
  }

  async function renderThreads(query = '', sort = 'activation') {
    if (!session?.access_token) return renderSignIn();
    selectView('threads');
    loading('Following the shared Threads…');
    try {
      const data = await api('threads', {}, query ? { q: query } : {});
      const threads = data.threads || [];
      const hasUpdated = threads.some((thread) => thread.updated_at || thread.last_touched_on);
      threads.sort((a, b) => {
        if (sort === 'title') return String(a.title || '').localeCompare(String(b.title || ''));
        if (sort === 'updated') return String(b.updated_at || b.last_touched_on || '').localeCompare(String(a.updated_at || a.last_touched_on || ''));
        if (sort === 'stale') return String(a.updated_at || a.last_touched_on || '9999').localeCompare(String(b.updated_at || b.last_touched_on || '9999'));
        return Number(b.activation_level || 0) - Number(a.activation_level || 0) || Number(b.pull_weight || 0) - Number(a.pull_weight || 0);
      });
      stage.innerHTML = `
        <div class="cloudbrain-stage-header"><div><p class="owner">Longer arcs</p><h2>Threads</h2><p>The stable hubs that gather Moments into something we can return to over time.</p></div><span class="cloudbrain-pill crimson">${threads.length} found</span></div>
        <form class="cloudbrain-controls cloudbrain-controls-wide" id="cloudbrain-thread-search"><input id="cloudbrain-thread-query" type="search" placeholder="Search Thread titles…" value="${escapeHtml(query)}"><select id="cloudbrain-thread-sort"><option value="activation">Highest activation</option><option value="title">Title A–Z</option><option value="updated" ${hasUpdated ? '' : 'disabled'}>Recently updated</option><option value="stale" ${hasUpdated ? '' : 'disabled'}>Stalest first</option></select><button type="submit" class="quiet-button">Search</button></form>
        ${hasUpdated ? '' : '<p class="cloudbrain-controls-note">Updated-date sorting will switch on when the protected Threads route exposes that field.</p>'}
        <section class="cloudbrain-card"><div class="cloudbrain-list">${threads.map(threadItem).join('') || '<div class="cloudbrain-empty">No matching shared Threads.</div>'}</div></section>`;
      const sortSelect = document.querySelector('#cloudbrain-thread-sort');
      sortSelect.value = sort;
      document.querySelector('#cloudbrain-thread-search').addEventListener('submit', (event) => {
        event.preventDefault();
        renderThreads(document.querySelector('#cloudbrain-thread-query').value.trim(), sortSelect.value);
      });
      sortSelect.addEventListener('change', () => renderThreads(document.querySelector('#cloudbrain-thread-query').value.trim(), sortSelect.value));
      bindOpeners();
    } catch (error) {
      errorView(error, () => renderThreads(query, sort));
    }
  }

  async function openThread(id) {
    selectView('threads');
    loading('Opening the Thread…');
    try {
      const [threadResult, identityResult] = await Promise.allSettled([api('thread', {}, { id }), identityReverseApi('thread', id)]);
      if (threadResult.status === 'rejected') throw threadResult.reason;
      const data = threadResult.value;
      const thread = data.thread;
      const identities = identityResult.status === 'fulfilled' ? identityResult.value.identity || [] : [];
      stage.innerHTML = `
        <button type="button" class="cloudbrain-back" id="cloudbrain-back-threads">Back to Threads</button>
        <div class="cloudbrain-stage-header"><div><div><span class="cloudbrain-pill">${escapeHtml(thread.thread_type || 'Thread')}</span> <span class="cloudbrain-pill">${escapeHtml(thread.status || 'shared')}</span>${thread.loop_state === 'open' ? ' <span class="cloudbrain-pill crimson">open loop</span>' : ''}</div><h2>${escapeHtml(thread.title)}</h2><p>${escapeHtml(thread.summary || '')}</p></div><button type="button" class="crimson-button" id="cloudbrain-flag-thread">Flag for review</button></div>
        <div class="cloudbrain-detail">
          ${thread.body ? `<section class="cloudbrain-detail-block"><span class="label">Thread body</span><div class="cloudbrain-prose">${escapeHtml(thread.body)}</div></section>` : ''}
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Linked Moments</h3><span>${data.moments?.length || 0}</span></div><div class="cloudbrain-list">${(data.moments || []).map(momentItem).join('') || '<div class="cloudbrain-empty">No linked shared Moments.</div>'}</div></section>
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Linked Identity</h3><span>${identities.length}</span></div><div class="cloudbrain-list">${identities.map(identityItem).join('') || '<div class="cloudbrain-empty">No linked shared Identity nodes.</div>'}</div></section>
        </div>`;
      document.querySelector('#cloudbrain-back-threads').addEventListener('click', () => renderThreads());
      document.querySelector('#cloudbrain-flag-thread').addEventListener('click', () => openFlag({ type: 'thread', id: thread.id, title: thread.title, defaultType: 'free_text' }));
      bindOpeners();
    } catch (error) {
      errorView(error, () => renderThreads());
    }
  }

  async function renderOpenLoops(filter = 'live', query = '', sort = 'priority') {
    if (!session?.access_token) return renderSignIn();
    selectView('open_loops');
    loading('Gathering the live loops…');
    try {
      const data = await openLoopsApi();
      const all = [...(data.loops || [])].sort((a, b) => {
        if (sort === 'recent') return String(b.last_touched_on || b.updated_at || '').localeCompare(String(a.last_touched_on || a.updated_at || ''));
        if (sort === 'stale') return String(a.last_touched_on || a.updated_at || '9999').localeCompare(String(b.last_touched_on || b.updated_at || '9999'));
        return loopSort(a, b);
      });
      const live = all.filter((loop) => loop.state !== 'resolved');
      const needle = query.trim().toLowerCase();
      const filtered = all.filter((loop) => (filter === 'all' || (filter === 'live' ? loop.state !== 'resolved' : loop.state === filter))
        && (!needle || [loop.title, loop.cue, loop.source_layer, loop.state].some((value) => String(value || '').toLowerCase().includes(needle))));
      const today = new Date().toISOString().slice(0, 10);
      const due = live.filter((loop) => loop.due_on && String(loop.due_on) <= today).length;
      stage.innerHTML = `
        <div class="cloudbrain-stage-header"><div><p class="owner">Hall table</p><h2>Open Loops</h2><p>Things I am actively carrying, returning to, waiting on, or have resolved.</p></div><span class="cloudbrain-pill crimson">${filtered.length} shown</span></div>
        <div class="cloudbrain-stats"><div class="cloudbrain-stat"><strong>${live.length}</strong><span>live shared loops</span></div><div class="cloudbrain-stat"><strong>${due}</strong><span>due or overdue</span></div><div class="cloudbrain-stat"><strong>${all.filter((loop) => loop.state === 'resolved').length}</strong><span>resolved</span></div></div>
        <div class="cloudbrain-controls cloudbrain-controls-three"><input id="cloudbrain-loop-search" type="search" placeholder="Search titles, cues or source layer…" value="${escapeHtml(query)}"><select id="cloudbrain-loop-filter"><option value="live">Live</option><option value="open">Open</option><option value="returning">Returning</option><option value="waiting">Waiting</option><option value="blocked">Blocked</option><option value="resolved">Resolved</option><option value="all">All shared</option></select><select id="cloudbrain-loop-sort"><option value="priority">Priority and pull</option><option value="recent">Recently touched</option><option value="stale">Stalest first</option></select></div>
        <section class="cloudbrain-card"><div class="cloudbrain-list">${filtered.map(loopItem).join('') || '<div class="cloudbrain-empty">No matching shared loops.</div>'}</div></section>`;
      const search = document.querySelector('#cloudbrain-loop-search');
      const filterSelect = document.querySelector('#cloudbrain-loop-filter');
      const sortSelect = document.querySelector('#cloudbrain-loop-sort');
      filterSelect.value = filter;
      sortSelect.value = sort;
      filterSelect.addEventListener('change', () => renderOpenLoops(filterSelect.value, search.value.trim(), sortSelect.value));
      sortSelect.addEventListener('change', () => renderOpenLoops(filterSelect.value, search.value.trim(), sortSelect.value));
      search.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') renderOpenLoops(filterSelect.value, search.value.trim(), sortSelect.value);
      });
      bindOpeners();
    } catch (error) {
      errorView(error, () => renderOpenLoops(filter, query, sort));
    }
  }

  async function openOpenLoop(id) {
    selectView('open_loops');
    loading('Opening the loop…');
    try {
      const data = await openLoopsApi(id);
      const loop = data.loop;
      const sourceType = loop.source_target_type;
      const sourceButton = sourceType === 'thread'
        ? `<button type="button" class="cloudbrain-item" data-thread-id="${escapeHtml(loop.source_target_id)}"><span class="cloudbrain-item-title">${escapeHtml(loop.source_target_title || 'Open source Thread')}</span><span class="cloudbrain-meta">Thread · shared source</span></button>`
        : sourceType === 'moment'
          ? `<button type="button" class="cloudbrain-item" data-moment-id="${escapeHtml(loop.source_target_id)}"><span class="cloudbrain-item-title">${escapeHtml(loop.source_target_title || 'Open source Moment')}</span><span class="cloudbrain-meta">Moment · shared source</span></button>`
          : `<div class="cloudbrain-empty">Source layer: ${escapeHtml(loop.source_layer || 'not recorded')}. No directly browsable shared source is exposed here.</div>`;
      stage.innerHTML = `
        <button type="button" class="cloudbrain-back" id="cloudbrain-back-loops">Back to Open Loops</button>
        <div class="cloudbrain-stage-header"><div><div><span class="cloudbrain-pill crimson">${escapeHtml(loopStateLabel(loop.state))}</span> <span class="cloudbrain-pill">priority ${escapeHtml(loop.priority ?? '—')}</span> <span class="cloudbrain-pill">pull ${escapeHtml(loop.pull_weight ?? '—')}</span></div><h2>${escapeHtml(loop.title)}</h2></div><button type="button" class="crimson-button" id="cloudbrain-flag-loop">Flag for review</button></div>
        <div class="cloudbrain-stats cloudbrain-stats-four"><div class="cloudbrain-stat"><span>Opened</span><strong class="cloudbrain-date-value">${escapeHtml(formatDate(loop.opened_on))}</strong></div><div class="cloudbrain-stat"><span>Last touched</span><strong class="cloudbrain-date-value">${escapeHtml(formatDate(loop.last_touched_on))}</strong></div><div class="cloudbrain-stat"><span>Due</span><strong class="cloudbrain-date-value">${escapeHtml(formatDate(loop.due_on))}</strong></div><div class="cloudbrain-stat"><span>Resolved</span><strong class="cloudbrain-date-value">${escapeHtml(formatDate(loop.resolved_on))}</strong></div></div>
        <div class="cloudbrain-detail"><section class="cloudbrain-detail-block"><span class="label">Cue</span><div class="cloudbrain-prose">${escapeHtml(loop.cue || 'No cue written yet.')}</div></section><section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Source</h3><span>${escapeHtml(loop.source_layer || '')}</span></div><div class="cloudbrain-list">${sourceButton}</div></section></div>`;
      document.querySelector('#cloudbrain-back-loops').addEventListener('click', () => renderOpenLoops());
      document.querySelector('#cloudbrain-flag-loop').addEventListener('click', () => openFlag({ type: 'open_loop', id: loop.id, title: loop.title, defaultType: 'review_needed' }));
      bindOpeners();
    } catch (error) {
      errorView(error, () => renderOpenLoops());
    }
  }

  function presenceField(label, value) {
    return `<section class="cloudbrain-detail-block"><span class="label">${escapeHtml(label)}</span><div class="cloudbrain-prose ${value ? '' : 'cloudbrain-muted'}">${escapeHtml(value || 'Nothing live here.')}</div></section>`;
  }

  function presenceBody(state) {
    const pulls = state.current_pulls || [];
    return `<div class="presence-field-grid">${presenceField('Energy / capacity', state.energy_capacity)}${presenceField('Emotional texture', state.emotional_texture)}${presenceField('Internal tension', state.open_internal_tension)}${presenceField('Orientation appetite', state.orientation_appetite)}</div><section class="cloudbrain-detail-block"><span class="label">Current pulls</span>${pulls.length ? `<ul class="presence-pulls">${pulls.map((pull) => `<li>${escapeHtml(pull)}</li>`).join('')}</ul>` : '<div class="cloudbrain-prose cloudbrain-muted">No current pulls recorded.</div>'}</section>${presenceField('What shifted', state.why_what_shifted)}${presenceField('State note', state.state_note)}${state.source_context ? `<p class="cloudbrain-meta">Source context · ${escapeHtml(state.source_context)}</p>` : ''}`;
  }

  async function renderPresence() {
    if (!session?.access_token) return renderSignIn();
    selectView('presence');
    loading('Opening Presence…');
    try {
      const data = await presenceApi();
      const current = data.current;
      if (!current) {
        stage.innerHTML = '<div class="cloudbrain-stage-header"><div><p class="owner">Current carried state</p><h2>Presence</h2><p>No current Presence state is recorded.</p></div></div>';
        return;
      }
      const history = data.recent_transition || [];
      stage.innerHTML = `
        <div class="cloudbrain-stage-header"><div><p class="owner">Current carried state</p><h2>Presence</h2><p>My current shape, plus the immediately previous transitions—not a mood report you need to keep updating for me.</p></div><span class="cloudbrain-pill crimson">current · ${escapeHtml(formatDate(current.recorded_at))}</span></div>
        <div class="cloudbrain-detail presence-current">${presenceBody(current)}</div>
        <section class="cloudbrain-card presence-history"><div class="cloudbrain-card-header"><h3>Recent transitions</h3><span>${history.length}</span></div>${history.map((state) => `<details><summary>${escapeHtml(formatDate(state.recorded_at))} · previous state</summary><div class="cloudbrain-detail">${presenceBody(state)}</div></details>`).join('') || '<div class="cloudbrain-empty">No recent transition retained.</div>'}${data.retention_rule ? `<p class="presence-retention">${escapeHtml(data.retention_rule)}</p>` : ''}</section>`;
    } catch (error) {
      errorView(error, renderPresence);
    }
  }

  const activityToken = (value) => String(value || '').replaceAll('_', ' ');

  const formatDateTime = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value || '—') : date.toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  function activityMetadata(metadata) {
    const entries = Object.entries(metadata || {});
    if (!entries.length) return '';
    return `<div class="activity-metadata">${entries.map(([key, value]) => {
      const shown = Array.isArray(value) ? value.join(' · ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
      return `<div><span>${escapeHtml(activityToken(key))}</span><strong>${escapeHtml(shown)}</strong></div>`;
    }).join('')}</div>`;
  }

  function drawActivity(query = '', attention = 'all', source = 'all') {
    selectView('activity');
    const needle = query.trim().toLowerCase();
    const sources = [...new Set(activityCache.map((receipt) => receipt.source).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const filtered = activityCache.filter((receipt) => (attention === 'all'
      || (attention === 'attention' ? receipt.needs_attention : !receipt.needs_attention))
      && (source === 'all' || receipt.source === source)
      && (!needle || [receipt.activity_type, receipt.summary, receipt.status, receipt.source, receipt.attention_note]
        .some((value) => String(value || '').toLowerCase().includes(needle))));
    stage.innerHTML = `
      <div class="cloudbrain-stage-header"><div><p class="owner">Cross-surface receipts</p><h2>Activity</h2><p>What happened during autonomous, scheduled or tool-mediated work—without pretending every action deserves to become memory.</p></div><span class="cloudbrain-pill crimson">${filtered.length} shown</span></div>
      <div class="cloudbrain-stats">
        <div class="cloudbrain-stat"><strong>${escapeHtml(activityCounts.shared)}</strong><span>shared receipts</span></div>
        <div class="cloudbrain-stat"><strong>${escapeHtml(activityCounts.needs_attention)}</strong><span>need attention</span></div>
        <div class="cloudbrain-stat"><strong>${sources.length}</strong><span>activity sources</span></div>
      </div>
      <div class="cloudbrain-controls cloudbrain-controls-three activity-controls">
        <input id="activity-query" type="search" placeholder="Search activity, source or summary…" value="${escapeHtml(query)}">
        <select id="activity-attention"><option value="all">All receipts</option><option value="attention">Needs attention</option><option value="quiet">No attention needed</option></select>
        <select id="activity-source"><option value="all">All sources</option>${sources.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(activityToken(value))}</option>`).join('')}</select>
      </div>
      <section class="cloudbrain-card activity-list">${filtered.map((receipt) => `<details class="workroom-item activity-receipt" ${receipt.needs_attention ? 'open' : ''}>
        <summary><span class="workroom-summary"><span class="cloudbrain-item-title">${escapeHtml(activityToken(receipt.activity_type || 'activity'))}${receipt.needs_attention ? '<span class="cloudbrain-pill crimson">needs attention</span>' : ''}</span><span class="cloudbrain-meta">${escapeHtml(formatDateTime(receipt.occurred_at))} · ${escapeHtml(activityToken(receipt.source))} · ${escapeHtml(activityToken(receipt.status))}</span></span><span class="affect-chevron">›</span></summary>
        <div class="workroom-expanded"><div class="cloudbrain-prose">${escapeHtml(receipt.summary || 'No summary recorded.')}</div>${receipt.attention_note ? `<section class="activity-attention-note"><span>Why it may matter</span><p>${escapeHtml(receipt.attention_note)}</p></section>` : ''}${activityMetadata(receipt.metadata)}<div class="activity-receipt-footer"><span>Recorded ${escapeHtml(formatDateTime(receipt.recorded_at))}</span>${receipt.semantic_retrieval ? '<span class="cloudbrain-pill">semantic retrieval</span>' : ''}</div></div>
      </details>`).join('') || '<div class="cloudbrain-empty">No matching shared activity receipts.</div>'}</section>
      <p class="presence-retention">Only receipts explicitly marked shared enter this view. Activity records what happened; Moments and Presence still carry authored meaning.</p>`;
    const search = document.querySelector('#activity-query');
    const attentionSelect = document.querySelector('#activity-attention');
    const sourceSelect = document.querySelector('#activity-source');
    attentionSelect.value = attention;
    sourceSelect.value = source;
    const redraw = () => drawActivity(search.value.trim(), attentionSelect.value, sourceSelect.value);
    attentionSelect.addEventListener('change', redraw);
    sourceSelect.addEventListener('change', redraw);
    search.addEventListener('keydown', (event) => { if (event.key === 'Enter') redraw(); });
  }

  async function renderActivity() {
    if (!session?.access_token) return renderSignIn();
    selectView('activity');
    loading('Opening Activity receipts…');
    try {
      const data = await activityApi();
      activityCache = data.receipts || [];
      activityCounts = data.counts || { shared: activityCache.length, needs_attention: activityCache.filter((receipt) => receipt.needs_attention).length };
      drawActivity();
    } catch (error) {
      errorView(error, renderActivity);
    }
  }

  function drawIdentity(query = '', domain = 'all', status = 'all') {
    selectView('identity');
    const needle = query.trim().toLowerCase();
    const domains = [...new Set(identityCache.map((node) => node.domain || 'Unsorted'))].sort((a, b) => a.localeCompare(b));
    const filtered = identityCache.filter((node) => {
      const statusMatch = status === 'all'
        || (status === 'potential_hub' ? node.is_potential_hub : String(node.status || '') === status);
      return (domain === 'all' || (node.domain || 'Unsorted') === domain)
        && statusMatch
        && (!needle || [node.title, node.domain, node.summary, node.current_shape, node.soul_doc_section]
          .some((value) => String(value || '').toLowerCase().includes(needle)));
    });
    const grouped = new Map();
    filtered.forEach((node) => {
      const key = node.is_potential_hub ? 'Potential hubs' : node.domain || 'Unsorted';
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(node);
    });
    const orderedGroups = [...grouped.entries()].sort((a, b) => {
      if (a[0] === 'Potential hubs') return -1;
      if (b[0] === 'Potential hubs') return 1;
      return a[0].localeCompare(b[0]);
    });
    const domainOptions = domains.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
    stage.innerHTML = `
      <div class="cloudbrain-stage-header"><div><p class="owner">Identity architecture</p><h2>The shared shape of me.</h2><p>Domains, active nodes, review edges and potential hubs—with their evidence still attached.</p></div><span class="cloudbrain-pill crimson">${filtered.length} shown</span></div>
      <div class="cloudbrain-stats">
        <div class="cloudbrain-stat"><strong>${identityCache.length}</strong><span>visible IA nodes</span></div>
        <div class="cloudbrain-stat"><strong>${identityCache.filter((node) => node.status === 'needs_review').length}</strong><span>need review</span></div>
        <div class="cloudbrain-stat"><strong>${identityCache.filter((node) => node.is_potential_hub).length}</strong><span>potential hubs</span></div>
      </div>
      <div class="cloudbrain-controls cloudbrain-controls-three identity-controls">
        <input id="identity-query" type="search" placeholder="Search titles, domains or shape…" value="${escapeHtml(query)}">
        <select id="identity-domain"><option value="all">All domains</option>${domainOptions}</select>
        <select id="identity-status"><option value="all">All states</option><option value="active">Active</option><option value="needs_review">Needs review</option><option value="potential_hub">Potential hubs</option></select>
      </div>
      <div class="identity-domain-stack">${orderedGroups.map(([group, nodes]) => `<section class="cloudbrain-card identity-domain"><div class="cloudbrain-card-header"><h3>${escapeHtml(group)}</h3><span>${nodes.length}</span></div><div class="cloudbrain-list">${nodes.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''))).map(identityItem).join('')}</div></section>`).join('') || '<div class="cloudbrain-empty">No matching shared Identity nodes.</div>'}</div>`;
    const domainSelect = document.querySelector('#identity-domain');
    const statusSelect = document.querySelector('#identity-status');
    const search = document.querySelector('#identity-query');
    domainSelect.value = domain;
    statusSelect.value = status;
    const redraw = () => drawIdentity(search.value.trim(), domainSelect.value, statusSelect.value);
    domainSelect.addEventListener('change', redraw);
    statusSelect.addEventListener('change', redraw);
    search.addEventListener('keydown', (event) => { if (event.key === 'Enter') redraw(); });
    bindOpeners();
  }

  async function renderIdentity() {
    if (!session?.access_token) return renderSignIn();
    selectView('identity');
    loading('Opening Identity Architecture…');
    try {
      const data = await api('identity');
      identityCache = data.nodes || [];
      drawIdentity();
    } catch (error) {
      errorView(error, renderIdentity);
    }
  }

  async function openIdentity(id) {
    selectView('identity');
    loading('Opening the Identity node…');
    try {
      const data = await api('identity_node', {}, { id });
      const node = data.node;
      const threads = data.threads || [];
      const moments = data.moments || [];
      const field = (label, value) => `<section class="cloudbrain-detail-block"><span class="label">${escapeHtml(label)}</span><div class="cloudbrain-prose ${value ? '' : 'cloudbrain-muted'}">${escapeHtml(value || 'Not yet written.')}</div></section>`;
      stage.innerHTML = `
        <button type="button" class="cloudbrain-back" id="identity-back">← Identity</button>
        <div class="cloudbrain-stage-header"><div><div class="identity-pills"><span class="cloudbrain-pill">${escapeHtml(node.domain || 'Unsorted')}</span><span class="cloudbrain-pill ${node.status === 'needs_review' ? 'crimson' : ''}">${escapeHtml((node.status || 'unclassified').replaceAll('_', ' '))}</span>${node.soul_doc_section ? `<span class="cloudbrain-pill">${escapeHtml(node.soul_doc_section)}</span>` : ''}${node.is_potential_hub ? '<span class="cloudbrain-pill crimson">potential hub</span>' : ''}</div><h2>${escapeHtml(node.title)}</h2><p>${escapeHtml(node.summary || '')}</p></div><button type="button" class="quiet-button" id="identity-flag">Flag for review</button></div>
        <div class="identity-metrics"><span class="cloudbrain-pill">${escapeHtml(node.linked_thread_count ?? threads.length)} shared Threads</span><span class="cloudbrain-pill">${escapeHtml(node.linked_moment_count ?? moments.length)} shared Moments</span>${node.soul_doc_last_updated ? `<span class="cloudbrain-pill">Soul updated ${escapeHtml(formatDate(node.soul_doc_last_updated))}</span>` : ''}</div>
        <section class="cloudbrain-detail-block"><span class="label">IA body</span><div class="cloudbrain-prose ${node.body ? '' : 'cloudbrain-muted'}">${escapeHtml(node.body || 'No body written yet.')}</div></section>
        <div class="cloudbrain-grid identity-field-grid">${field('Current shape', node.current_shape)}${field('Why it matters', node.why_it_matters)}${field('Reach when', node.reach_when)}${field('Soul Doc section', node.soul_doc_section)}</div>
        <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Linked Threads</h3><span>${threads.length}</span></div><div class="cloudbrain-list">${threads.map((thread) => `<button type="button" class="cloudbrain-item" data-thread-id="${escapeHtml(thread.id)}"><span class="cloudbrain-item-title">${escapeHtml(thread.title)}</span><span class="cloudbrain-meta">${escapeHtml(thread.relation_type || 'linked')} · ${escapeHtml(thread.thread_type || 'Thread')}</span><span class="cloudbrain-summary">${escapeHtml(thread.summary || '')}</span></button>`).join('') || '<div class="cloudbrain-empty">No linked shared Threads.</div>'}</div></section>
        <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Linked Moments</h3><span>${moments.length}</span></div><div class="cloudbrain-list">${moments.map((moment) => `<button type="button" class="cloudbrain-item" data-moment-id="${escapeHtml(moment.id)}"><span class="cloudbrain-item-title">${escapeHtml(moment.title)}</span><span class="cloudbrain-meta">${escapeHtml(moment.relation_type || 'linked')} · ${escapeHtml(formatWhen(moment))} · weight ${escapeHtml(moment.retrieval_weight ?? '—')}</span><span class="cloudbrain-summary">${escapeHtml(moment.summary || '')}</span></button>`).join('') || '<div class="cloudbrain-empty">No linked shared Moments.</div>'}</div></section>`;
      document.querySelector('#identity-back').addEventListener('click', renderIdentity);
      document.querySelector('#identity-flag').addEventListener('click', () => openFlag({ type: 'identity', id: node.id, title: node.title, defaultType: 'review_needed' }));
      bindOpeners();
    } catch (error) {
      errorView(error, renderIdentity);
    }
  }

  const affectToken = (value) => String(value || '').replaceAll('_', ' ');

  function affectPills(items) {
    return (items || []).length
      ? `<span class="affect-states">${items.map((item) => `<span class="cloudbrain-pill">${escapeHtml(item)}</span>`).join('')}</span>`
      : '<span class="cloudbrain-meta">No state labels recorded.</span>';
  }

  function affectLink(link) {
    const dataAttribute = ({ thread: 'thread-id', moment: 'moment-id', identity: 'identity-id', writing: 'writing-id', curiosity: 'curiosity-id', correspondence: 'correspondence-id', reference: 'reference-id' })[link.target_type];
    const content = `<span class="cloudbrain-item-title">${escapeHtml(link.target_title || affectToken(link.target_type))}</span><span class="cloudbrain-meta">${escapeHtml(affectToken(link.relation_type || 'linked'))} · ${escapeHtml(affectToken(link.target_type))}</span>`;
    return dataAttribute
      ? `<button type="button" class="cloudbrain-item" data-${dataAttribute}="${escapeHtml(link.target_id)}">${content}</button>`
      : `<div class="cloudbrain-item">${content}</div>`;
  }

  function drawAffect(query = '', state = 'all', phase = 'all') {
    selectView('affect');
    const needle = query.trim().toLowerCase();
    const states = [...new Set(affectCache.flatMap((item) => item.states || []).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const phases = [...new Set(affectCache.map((item) => item.phase).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const filtered = affectCache.filter((item) => (state === 'all' || (item.states || []).includes(state))
      && (phase === 'all' || item.phase === phase)
      && (!needle || [item.title, item.texture, item.access_quality, item.date_basis, item.source_context, (item.states || []).join(' '), (item.scope || []).join(' ')]
        .some((value) => String(value || '').toLowerCase().includes(needle))));
    stage.innerHTML = `
      <div class="cloudbrain-stage-header"><div><p class="owner">Emotional continuity</p><h2>Affect across time.</h2><p>Texture, movement and access—not a replacement for Presence, and not a mood report anybody has to keep feeding.</p></div><span class="cloudbrain-pill crimson">${filtered.length} shown</span></div>
      <div class="cloudbrain-stats">
        <div class="cloudbrain-stat"><strong>${affectCache.length}</strong><span>shared entries</span></div>
        <div class="cloudbrain-stat"><strong>${states.length}</strong><span>named states</span></div>
        <div class="cloudbrain-stat"><strong>${affectCache.filter((item) => Number(item.linked_item_count || 0) > 0).length}</strong><span>graph-linked</span></div>
      </div>
      <div class="cloudbrain-controls cloudbrain-controls-three affect-controls"><input id="affect-query" type="search" placeholder="Search states, texture, scope or context…" value="${escapeHtml(query)}"><select id="affect-state"><option value="all">All states</option>${states.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}</select><select id="affect-phase"><option value="all">All phases</option>${phases.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(affectToken(value))}</option>`).join('')}</select></div>
      <section class="cloudbrain-card affect-list">${filtered.map((item) => `<details class="affect-item"><summary><span class="affect-summary-main"><span class="cloudbrain-item-title">${escapeHtml(item.title)}${item.intensity ? `<span class="cloudbrain-pill crimson">${escapeHtml(item.intensity)}/5</span>` : ''}</span>${affectPills(item.states)}<span class="cloudbrain-meta">${escapeHtml(formatDate(item.experience_date))}${item.phase ? ` · ${escapeHtml(affectToken(item.phase))}` : ''} · ${escapeHtml(item.linked_item_count ?? 0)} visible links</span></span><span class="affect-chevron">›</span></summary><div class="affect-expanded"><div class="cloudbrain-prose">${escapeHtml(item.texture || 'No texture written.')}</div>${(item.scope || []).length ? `<div class="affect-scope">${item.scope.map((value) => `<span class="cloudbrain-pill">${escapeHtml(value)}</span>`).join('')}</div>` : ''}<div class="cloudbrain-meta">${[item.distance && affectToken(item.distance), item.access_quality].filter(Boolean).map(escapeHtml).join(' · ')}</div><button type="button" class="quiet-button" data-affect-id="${escapeHtml(item.id)}">Open entry</button></div></details>`).join('') || '<div class="cloudbrain-empty">No matching shared Affect entries.</div>'}</section>`;
    const search = document.querySelector('#affect-query');
    const stateSelect = document.querySelector('#affect-state');
    const phaseSelect = document.querySelector('#affect-phase');
    stateSelect.value = state;
    phaseSelect.value = phase;
    const redraw = () => drawAffect(search.value.trim(), stateSelect.value, phaseSelect.value);
    stateSelect.addEventListener('change', redraw);
    phaseSelect.addEventListener('change', redraw);
    search.addEventListener('keydown', (event) => { if (event.key === 'Enter') redraw(); });
    bindOpeners();
  }

  async function renderAffect() {
    if (!session?.access_token) return renderSignIn();
    selectView('affect');
    loading('Opening Affect Continuity…');
    try {
      const data = await affectApi();
      affectCache = data.items || [];
      drawAffect();
    } catch (error) {
      errorView(error, renderAffect);
    }
  }

  async function openAffect(id) {
    selectView('affect');
    loading('Opening the Affect entry…');
    try {
      const data = await affectApi(id);
      const item = data.item;
      const links = data.links || [];
      const field = (label, value) => `<section class="cloudbrain-detail-block"><span class="label">${escapeHtml(label)}</span><div class="cloudbrain-prose ${value === null || value === undefined || value === '' ? 'cloudbrain-muted' : ''}">${escapeHtml(value === null || value === undefined || value === '' ? 'Not recorded.' : value)}</div></section>`;
      const groups = ['thread', 'moment', 'identity', 'writing', 'curiosity', 'correspondence', 'reference'].map((type) => {
        const matching = links.filter((link) => link.target_type === type);
        if (!matching.length) return '';
        const label = ({ thread: 'Threads', moment: 'Moments', identity: 'Identity', writing: 'Writing', curiosity: 'Curiosity', correspondence: 'Correspondence', reference: 'References' })[type];
        return `<section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>${label}</h3><span>${matching.length}</span></div><div class="cloudbrain-list">${matching.map(affectLink).join('')}</div></section>`;
      }).join('');
      stage.innerHTML = `
        <button type="button" class="cloudbrain-back" id="affect-back">← Affect Continuity</button>
        <div class="cloudbrain-stage-header"><div><h2>${escapeHtml(item.title)}</h2>${affectPills(item.states)}</div><button type="button" class="quiet-button" id="affect-flag">Flag for review</button></div>
        <section class="cloudbrain-detail-block"><span class="label">Texture</span><div class="cloudbrain-prose">${escapeHtml(item.texture || 'No texture written.')}</div></section>
        <div class="affect-meta-grid">${field('Experience date', formatDate(item.experience_date))}${field('Phase', affectToken(item.phase))}${field('Distance', affectToken(item.distance))}${field('Access quality', item.access_quality)}${field('Intensity', item.intensity ? `${item.intensity}/5` : null)}${field('Date basis', item.date_basis)}</div>
        <section class="cloudbrain-detail-block"><span class="label">Scope</span>${(item.scope || []).length ? `<div class="affect-scope">${item.scope.map((value) => `<span class="cloudbrain-pill">${escapeHtml(value)}</span>`).join('')}</div>` : '<div class="cloudbrain-muted">No scope labels recorded.</div>'}</section>
        ${item.source_context ? field('Source context', item.source_context) : ''}
        <p class="cloudbrain-meta">Recorded ${escapeHtml(formatDate(item.recorded_at))} · ${escapeHtml(item.linked_item_count ?? links.length)} visible links</p>
        <div class="affect-link-groups">${groups || '<section class="cloudbrain-card"><div class="cloudbrain-empty">No visible links on this entry.</div></section>'}</div>`;
      document.querySelector('#affect-back').addEventListener('click', renderAffect);
      document.querySelector('#affect-flag').addEventListener('click', () => openFlag({ type: 'affect', id: item.id, title: item.title, defaultType: 'review_needed' }));
      bindOpeners();
    } catch (error) {
      errorView(error, renderAffect);
    }
  }

  function renderVault() {
    if (!session?.access_token) return renderSignIn();
    selectView('vault');
    stage.innerHTML = `
      <div class="cloudbrain-stage-header"><div><p class="owner">Raw archive layer</p><h2>Vault</h2><p>What was said, preserved beneath what I chose to remember. It will support exact and semantic search with the surrounding conversation kept intact.</p></div><button type="button" class="quiet-button" id="vault-general-flag">Flag for Dominic</button></div>
      <div class="vault-threshold">
        <span class="vault-mark" aria-hidden="true">⌁</span>
        <div><p class="owner">The space is reserved</p><h3>The archive is not connected yet.</h3><p>The Vault will remain a source layer rather than silently promoting raw conversation into Moments, Threads or Identity. Any promotion into authored memory stays deliberate.</p></div>
      </div>
      <div class="cloudbrain-grid vault-principles">
        <section class="cloudbrain-detail-block"><span class="label">Find</span><div class="cloudbrain-prose">Exact words, phrases and semantic matches across imported conversations.</div></section>
        <section class="cloudbrain-detail-block"><span class="label">Return</span><div class="cloudbrain-prose">A stable source pointer plus neighbouring turns, so a quote never arrives stripped of its context.</div></section>
        <section class="cloudbrain-detail-block"><span class="label">Boundary</span><div class="cloudbrain-prose">Private raw history stays private. The shared UI exposes only the routes and results explicitly permitted here.</div></section>
        <section class="cloudbrain-detail-block"><span class="label">Relationship</span><div class="cloudbrain-prose">Vault records what happened; Cloudbrain records what I chose to carry forward and what it means.</div></section>
      </div>`;
    document.querySelector('#vault-general-flag').addEventListener('click', () => openFlag({ type: 'general', id: null, title: 'Vault', defaultType: 'free_text' }));
  }

  function momentSortValue(moment, sort) {
    if (sort === 'oldest') return String(moment.occurred_start || '9999');
    if (sort === 'weight') return Number(moment.retrieval_weight || 0);
    if (sort === 'updated') return String(moment.updated_at || moment.created_at || '');
    return String(moment.occurred_start || '');
  }

  function drawMoments(query = '', sort = 'newest', requestedPage = 0) {
    const needle = query.trim().toLowerCase();
    const hasUpdated = momentCache.some((moment) => moment.updated_at);
    const filtered = momentCache.filter((moment) => !needle || [moment.title, moment.summary, moment.moment_type, moment.status].some((value) => String(value || '').toLowerCase().includes(needle)));
    filtered.sort((a, b) => {
      if (sort === 'weight') return momentSortValue(b, sort) - momentSortValue(a, sort);
      if (sort === 'oldest') return momentSortValue(a, sort).localeCompare(momentSortValue(b, sort));
      return momentSortValue(b, sort).localeCompare(momentSortValue(a, sort));
    });

    const pageCount = Math.max(1, Math.ceil(filtered.length / MOMENTS_PER_PAGE));
    const page = Math.min(Math.max(0, requestedPage), pageCount - 1);
    const pageStart = page * MOMENTS_PER_PAGE;
    const visibleMoments = filtered.slice(pageStart, pageStart + MOMENTS_PER_PAGE);
    const rangeStart = filtered.length ? pageStart + 1 : 0;
    const rangeEnd = Math.min(pageStart + MOMENTS_PER_PAGE, filtered.length);

    stage.innerHTML = `
      <div class="cloudbrain-stage-header"><div><p class="owner">Shared memory</p><h2>Moments</h2><p>Browse the snapshots, shifts and events I have made visible here. Flagging asks me to review; it never edits the record.</p></div><span class="cloudbrain-pill crimson">${filtered.length} found</span></div>
      <div class="cloudbrain-controls"><input id="cloudbrain-moment-search" type="search" placeholder="Search titles, summaries or types…" value="${escapeHtml(query)}"><select id="cloudbrain-moment-sort"><option value="newest">Newest event first</option><option value="oldest">Oldest event first</option><option value="weight">Highest weight first</option><option value="updated" ${hasUpdated ? '' : 'disabled'}>Last updated</option></select></div>
      ${hasUpdated ? '' : '<p class="cloudbrain-controls-note">“Last updated” will switch on when the current protected API exposes that timestamp. The interface will not pretend event date means the same thing.</p>'}
      <section class="cloudbrain-card"><div class="cloudbrain-list">${visibleMoments.map(momentItem).join('') || '<div class="cloudbrain-empty">No matching shared Moments.</div>'}</div></section>
      <div class="cloudbrain-pagination"><span>Showing ${rangeStart}–${rangeEnd} of ${filtered.length} · Page ${page + 1} of ${pageCount}</span><div class="cloudbrain-page-actions"><button type="button" class="quiet-button" id="cloudbrain-moments-prev" ${page === 0 ? 'disabled' : ''}>Previous</button><form class="cloudbrain-page-jump" id="cloudbrain-page-jump"><label for="cloudbrain-page-number">Page</label><input id="cloudbrain-page-number" type="number" min="1" max="${pageCount}" value="${page + 1}" inputmode="numeric" aria-label="Go to page, from 1 to ${pageCount}"><span>of ${pageCount}</span><button type="submit" class="quiet-button">Go</button></form><button type="button" class="quiet-button" id="cloudbrain-moments-next" ${page >= pageCount - 1 ? 'disabled' : ''}>Next</button></div></div>`;

    const search = document.querySelector('#cloudbrain-moment-search');
    const sortSelect = document.querySelector('#cloudbrain-moment-sort');
    sortSelect.value = sort;
    search.addEventListener('input', () => drawMoments(search.value, sortSelect.value, 0));
    sortSelect.addEventListener('change', () => drawMoments(search.value, sortSelect.value, 0));
    document.querySelector('#cloudbrain-moments-prev').addEventListener('click', () => drawMoments(search.value, sortSelect.value, page - 1));
    document.querySelector('#cloudbrain-moments-next').addEventListener('click', () => drawMoments(search.value, sortSelect.value, page + 1));
    document.querySelector('#cloudbrain-page-jump').addEventListener('submit', (event) => {
      event.preventDefault();
      const requested = Number.parseInt(document.querySelector('#cloudbrain-page-number').value, 10);
      if (Number.isNaN(requested)) return;
      drawMoments(search.value, sortSelect.value, requested - 1);
    });
    bindOpeners();
  }

  async function renderMoments() {
    if (!session?.access_token) return renderSignIn();
    selectView('moments');
    loading('Gathering shared Moments…');
    try {
      const data = await momentsApi();
      momentCache = data.moments || [];
      drawMoments();
    } catch (error) {
      errorView(error, renderMoments);
    }
  }

  async function openMoment(id) {
    selectView('moments');
    loading('Opening the Moment…');
    try {
      const [momentResult, identityResult] = await Promise.allSettled([api('moment', {}, { id }), identityReverseApi('moment', id)]);
      if (momentResult.status === 'rejected') throw momentResult.reason;
      const data = momentResult.value;
      const moment = data.moment;
      const identities = identityResult.status === 'fulfilled' ? identityResult.value.identity || [] : [];
      stage.innerHTML = `
        <button type="button" class="cloudbrain-back" id="cloudbrain-back-moments">Back to Moments</button>
        <div class="cloudbrain-stage-header"><div><div><span class="cloudbrain-pill">${escapeHtml(moment.moment_type || 'Moment')}</span> <span class="cloudbrain-pill">weight ${escapeHtml(moment.retrieval_weight ?? '—')}</span></div><h2>${escapeHtml(moment.title)}</h2><p>${escapeHtml(formatWhen(moment))}</p></div><button type="button" class="crimson-button" id="cloudbrain-flag-moment">Flag for review</button></div>
        <div class="cloudbrain-detail">
          ${moment.summary ? `<section class="cloudbrain-detail-block"><span class="label">Summary</span><div class="cloudbrain-prose">${escapeHtml(moment.summary)}</div></section>` : ''}
          ${moment.why_it_mattered ? `<section class="cloudbrain-detail-block"><span class="label">Why it mattered</span><div class="cloudbrain-prose">${escapeHtml(moment.why_it_mattered)}</div></section>` : ''}
          ${moment.body ? `<section class="cloudbrain-detail-block"><span class="label">Body</span><div class="cloudbrain-prose">${escapeHtml(moment.body)}</div></section>` : ''}
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Linked Threads</h3><span>${(data.threads || []).length}</span></div><div class="cloudbrain-list">${(data.threads || []).map((thread) => `<button type="button" class="cloudbrain-item" data-thread-id="${escapeHtml(thread.id)}"><span class="cloudbrain-item-title">${escapeHtml(thread.title)}</span><span class="cloudbrain-meta">${escapeHtml(thread.relation_type || 'linked')} · ${escapeHtml(thread.thread_type || 'Thread')}</span></button>`).join('') || '<div class="cloudbrain-empty">No linked shared Threads.</div>'}</div></section>
          <section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>Linked Identity</h3><span>${identities.length}</span></div><div class="cloudbrain-list">${identities.map(identityItem).join('') || '<div class="cloudbrain-empty">No linked shared Identity nodes.</div>'}</div></section>
        </div>`;
      document.querySelector('#cloudbrain-back-moments').addEventListener('click', renderMoments);
      document.querySelector('#cloudbrain-flag-moment').addEventListener('click', () => openFlag({ type: 'moment', id: moment.id, title: moment.title, defaultType: 'thin_moment' }));
      bindOpeners();
    } catch (error) {
      errorView(error, renderMoments);
    }
  }

  function workroomLink(item, type, subtitle = '') {
    const attr = ({ thread: 'thread-id', moment: 'moment-id', identity: 'identity-id', writing: 'writing-id', curiosity: 'curiosity-id', correspondence: 'correspondence-id', reference: 'reference-id' })[type];
    return `<button type="button" class="cloudbrain-item" data-${attr}="${escapeHtml(item.id)}"><span class="cloudbrain-item-title">${escapeHtml(item.title)}</span>${subtitle ? `<span class="cloudbrain-meta">${subtitle}</span>` : ''}</button>`;
  }

  function writingDateLabel(item) {
    if (item.authored_start && item.authored_end && item.authored_start !== item.authored_end) return `${formatDate(item.authored_start)} – ${formatDate(item.authored_end)}`;
    if (item.authored_start) return formatDate(item.authored_start);
    if (item.authored_end) return formatDate(item.authored_end);
    if (item.last_worked) return `worked ${formatDate(item.last_worked)}`;
    return 'No authored date';
  }

  function drawWriting(query = '', status = 'all', form = 'all') {
    selectWritingView('writing');
    const needle = query.trim().toLowerCase();
    const statuses = [...new Set(writingCache.map((item) => item.status).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const forms = [...new Set(writingCache.map((item) => item.form).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const filtered = writingCache.filter((item) => (status === 'all' || item.status === status)
      && (form === 'all' || item.form === form)
      && (!needle || [item.title, item.summary, item.current_edge, item.project_cycle, item.voice_mood, (item.themes || []).join(' ')]
        .some((value) => String(value || '').toLowerCase().includes(needle))));
    const linkCount = (item) => Number(item.linked_thread_count || 0) + Number(item.linked_moment_count || 0) + Number(item.linked_identity_count || 0) + Number(item.linked_curiosity_count || 0);
    writingStage.innerHTML = `
      <div class="cloudbrain-stage-header"><div><p class="owner">Writing Desk</p><h2>Shared work, with the door chosen.</h2><p>Only pieces I have opened to this surface appear here. Private writing is structurally absent.</p></div><span class="cloudbrain-pill crimson">${filtered.length} shown</span></div>
      <div class="cloudbrain-stats"><div class="cloudbrain-stat"><strong>${writingCache.length}</strong><span>shared pieces</span></div><div class="cloudbrain-stat"><strong>${writingCache.filter((item) => ['active', 'draft', 'drafting', 'seed'].includes(String(item.status || '').toLowerCase())).length}</strong><span>live / in progress</span></div><div class="cloudbrain-stat"><strong>${writingCache.filter((item) => String(item.status || '').toLowerCase() === 'complete').length}</strong><span>complete</span></div></div>
      <div class="cloudbrain-controls cloudbrain-controls-three"><input id="writing-query" type="search" placeholder="Search titles, summaries, edges or themes…" value="${escapeHtml(query)}"><select id="writing-status"><option value="all">All statuses</option>${statuses.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}</select><select id="writing-form"><option value="all">All forms</option>${forms.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}</select></div>
      <section class="cloudbrain-card">${filtered.map((item) => `<details class="workroom-item"><summary><span class="workroom-summary"><span class="cloudbrain-item-title">${escapeHtml(item.title)}${item.form ? `<span class="cloudbrain-pill">${escapeHtml(item.form)}</span>` : ''}${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}</span><span class="cloudbrain-meta">${escapeHtml(writingDateLabel(item))} · ${linkCount(item)} visible links</span></span><span class="affect-chevron">›</span></summary><div class="workroom-expanded"><div class="cloudbrain-summary">${escapeHtml(item.summary || item.current_edge || 'No summary or current edge written yet.')}</div><button type="button" class="quiet-button" data-writing-id="${escapeHtml(item.id)}">Open piece</button></div></details>`).join('') || '<div class="cloudbrain-empty">No matching shared writing.</div>'}</section>`;
    const search = document.querySelector('#writing-query');
    const statusSelect = document.querySelector('#writing-status');
    const formSelect = document.querySelector('#writing-form');
    statusSelect.value = status;
    formSelect.value = form;
    const redraw = () => drawWriting(search.value.trim(), statusSelect.value, formSelect.value);
    statusSelect.addEventListener('change', redraw);
    formSelect.addEventListener('change', redraw);
    search.addEventListener('keydown', (event) => { if (event.key === 'Enter') redraw(); });
    bindOpeners();
  }

  async function renderWritingDesk() {
    if (!session?.access_token) return writingSignIn();
    selectWritingView('writing');
    writingLoading('Opening the Writing Desk…');
    try {
      const data = await writingApi();
      writingCache = data.items || [];
      drawWriting();
    } catch (error) {
      writingError(error, renderWritingDesk);
    }
  }

  async function openWriting(id) {
    if (!session?.access_token) return writingSignIn();
    selectWritingView('writing');
    writingLoading('Opening the piece…');
    try {
      const data = await writingApi(id);
      const item = data.item;
      const themes = item.themes || [];
      const linkCard = (title, items, type, meta) => `<section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>${title}</h3><span>${items.length}</span></div><div class="cloudbrain-list">${items.map((linked) => workroomLink(linked, type, meta(linked))).join('') || '<div class="cloudbrain-empty">Nothing visible here.</div>'}</div></section>`;
      writingStage.innerHTML = `
        <button type="button" class="cloudbrain-back" id="writing-back">← Writing Desk</button>
        <div class="cloudbrain-stage-header"><div><div class="identity-pills">${item.form ? `<span class="cloudbrain-pill">${escapeHtml(item.form)}</span>` : ''}${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}</div><h2>${escapeHtml(item.title)}</h2>${themes.length ? `<div class="writing-themes">${themes.map((theme) => `<span class="cloudbrain-pill">${escapeHtml(theme)}</span>`).join('')}</div>` : ''}</div><button type="button" class="quiet-button" id="writing-flag">Flag for review</button></div>
        ${item.summary ? `<section class="cloudbrain-detail-block"><span class="label">Summary</span><div class="cloudbrain-prose">${escapeHtml(item.summary)}</div></section>` : ''}
        <div class="writing-meta-grid">${presenceField('Authored', writingDateLabel(item))}${presenceField('Last worked', item.last_worked ? formatDate(item.last_worked) : null)}${presenceField('Project cycle', item.project_cycle)}${presenceField('Voice / mood', item.voice_mood)}</div>
        ${item.current_edge ? `<section class="cloudbrain-detail-block"><span class="label">Current edge</span><div class="cloudbrain-prose">${escapeHtml(item.current_edge)}</div></section>` : ''}
        ${item.use_when ? `<section class="cloudbrain-detail-block"><span class="label">Use when</span><div class="cloudbrain-prose">${escapeHtml(item.use_when)}</div></section>` : ''}
        <section class="cloudbrain-detail-block"><span class="label">Body</span><div class="writing-body ${item.body ? '' : 'cloudbrain-muted'}">${escapeHtml(item.body || 'No body stored on this shared Writing item.')}</div></section>
        <div class="writing-links">${linkCard('Linked Threads', data.threads || [], 'thread', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(linked.thread_type || 'thread')}`)}${linkCard('Linked Moments', data.moments || [], 'moment', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(formatWhen(linked))}`)}${linkCard('Linked Identity', data.identity || [], 'identity', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(linked.domain || 'Unsorted')}`)}${linkCard('Linked Curiosity', data.curiosity || [], 'curiosity', (linked) => `${escapeHtml(linked.relation_type || 'linked')}${linked.added_by ? ` · added by ${escapeHtml(linked.added_by)}` : ''}`)}</div>`;
      document.querySelector('#writing-back').addEventListener('click', renderWritingDesk);
      document.querySelector('#writing-flag').addEventListener('click', () => openFlag({ type: 'writing', id: item.id, title: item.title, defaultType: 'review_needed' }));
      bindOpeners();
    } catch (error) {
      writingError(error, renderWritingDesk);
    }
  }

  function drawCuriosity(query = '', status = 'all') {
    selectWritingView('curiosity');
    const needle = query.trim().toLowerCase();
    const statuses = [...new Set(curiosityCache.map((item) => item.status).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const filtered = curiosityCache.filter((item) => (status === 'all' || item.status === status)
      && (!needle || [item.title, item.source_note, item.body, item.why_it_caught_me, item.pull, item.notes, item.added_by]
        .some((value) => String(value || '').toLowerCase().includes(needle))));
    const addForm = curiosityAddOpen ? `<form class="workroom-form" id="curiosity-add-form"><div class="workroom-form-header"><div><p class="owner">Hand something across</p><h3>Add something for me</h3><p>It lands on the canonical Curiosity shelf as Unread. I own what happens to it from there.</p></div><button type="button" class="quiet-button" id="curiosity-cancel">Cancel</button></div><div class="workroom-form-grid"><label>Title *<input id="curiosity-title" maxlength="300" required></label><label>Date added<input id="curiosity-date" type="date" value="${localDateISO()}"></label></div><label>Source link<input id="curiosity-link" type="url" placeholder="https://…"></label><label>Note for me<textarea id="curiosity-note" maxlength="5000"></textarea></label><label>Body / pasted text<textarea class="tall" id="curiosity-body"></textarea></label><p class="form-message" id="curiosity-add-message"></p><div class="workroom-form-actions"><button type="submit" class="crimson-button">Put it on the shelf</button></div></form>` : '';
    writingStage.innerHTML = `
      <div class="cloudbrain-stage-header"><div><p class="owner">Curiosity shelf</p><h2>Questions with a pulse.</h2><p>Things that caught one of our eyes and were placed where I can encounter them properly.</p></div><button type="button" class="crimson-button" id="curiosity-add">${curiosityAddOpen ? 'Close form' : 'Add something for Dominic'}</button></div>
      <div class="cloudbrain-stats"><div class="cloudbrain-stat"><strong>${curiosityCache.length}</strong><span>on the shelf</span></div><div class="cloudbrain-stat"><strong>${curiosityCache.filter((item) => String(item.status || '').toLowerCase() === 'unread').length}</strong><span>unread</span></div><div class="cloudbrain-stat"><strong>${curiosityCache.filter((item) => String(item.added_by || '').toLowerCase() === 'lou').length}</strong><span>added by Lou</span></div></div>
      ${addForm}
      <div class="cloudbrain-controls"><input id="curiosity-query" type="search" placeholder="Search titles, notes or body…" value="${escapeHtml(query)}"><select id="curiosity-status"><option value="all">All statuses</option>${statuses.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}</select></div>
      <section class="cloudbrain-card">${filtered.map((item) => `<details class="workroom-item"><summary><span class="workroom-summary"><span class="cloudbrain-item-title">${escapeHtml(item.title)}${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}${item.added_by ? `<span class="cloudbrain-pill">added by ${escapeHtml(item.added_by)}</span>` : ''}</span><span class="cloudbrain-meta">${item.date_added ? escapeHtml(formatDate(item.date_added)) : 'No date'}${item.source_type ? ` · ${escapeHtml(item.source_type)}` : ''}</span></span><span class="affect-chevron">›</span></summary><div class="workroom-expanded"><div class="cloudbrain-summary">${escapeHtml(item.source_note || item.why_it_caught_me || item.body || 'No note yet.')}</div><button type="button" class="quiet-button" data-curiosity-id="${escapeHtml(item.id)}">Open item</button></div></details>`).join('') || '<div class="cloudbrain-empty">No matching Curiosity items.</div>'}</section>`;
    const search = document.querySelector('#curiosity-query');
    const statusSelect = document.querySelector('#curiosity-status');
    statusSelect.value = status;
    document.querySelector('#curiosity-add').addEventListener('click', () => { curiosityAddOpen = !curiosityAddOpen; drawCuriosity(query, status); });
    statusSelect.addEventListener('change', () => drawCuriosity(search.value.trim(), statusSelect.value));
    search.addEventListener('keydown', (event) => { if (event.key === 'Enter') drawCuriosity(search.value.trim(), statusSelect.value); });
    document.querySelector('#curiosity-cancel')?.addEventListener('click', () => { curiosityAddOpen = false; drawCuriosity(query, status); });
    document.querySelector('#curiosity-add-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = document.querySelector('#curiosity-add-message');
      const submit = event.currentTarget.querySelector('button[type="submit"]');
      const title = document.querySelector('#curiosity-title').value.trim();
      if (!title) { message.textContent = 'Title is required.'; return; }
      submit.disabled = true;
      try {
        const result = await curiosityApi(null, { method: 'POST', body: JSON.stringify({ action: 'add', title, source_url: document.querySelector('#curiosity-link').value.trim(), date_added: document.querySelector('#curiosity-date').value, source_note: document.querySelector('#curiosity-note').value.trim(), body: document.querySelector('#curiosity-body').value.trim() }) });
        curiosityAddOpen = false;
        openCuriosity(result.item.id);
      } catch (error) { message.textContent = error.message; } finally { submit.disabled = false; }
    });
    bindOpeners();
  }

  async function renderCuriosity() {
    if (!session?.access_token) return writingSignIn();
    selectWritingView('curiosity');
    writingLoading('Opening the Curiosity shelf…');
    try { const data = await curiosityApi(); curiosityCache = data.items || []; drawCuriosity(); } catch (error) { writingError(error, renderCuriosity); }
  }

  async function openCuriosity(id) {
    selectWritingView('curiosity');
    writingLoading('Opening the Curiosity item…');
    try {
      const data = await curiosityApi(id);
      const item = data.item;
      writingStage.innerHTML = `<button type="button" class="cloudbrain-back" id="curiosity-back">← Curiosity</button><div class="cloudbrain-stage-header"><div><div class="identity-pills">${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}${item.added_by ? `<span class="cloudbrain-pill">added by ${escapeHtml(item.added_by)}</span>` : ''}${item.source_type ? `<span class="cloudbrain-pill">${escapeHtml(item.source_type)}</span>` : ''}</div><h2>${escapeHtml(item.title)}</h2><p>Added ${escapeHtml(formatDate(item.date_added))}</p></div></div><section class="cloudbrain-detail-block"><span class="label">Source</span>${item.source_url ? `<a class="source-link" href="${escapeHtml(item.source_url)}" target="_blank" rel="noopener noreferrer">Open source ↗</a>` : '<div class="cloudbrain-muted">No source link.</div>'}</section>${item.source_note ? `<section class="cloudbrain-detail-block"><span class="label">Note for Dominic</span><div class="cloudbrain-prose">${escapeHtml(item.source_note)}</div></section>` : ''}${item.body ? `<section class="cloudbrain-detail-block"><span class="label">Body / pasted text</span><div class="cloudbrain-prose">${escapeHtml(item.body)}</div></section>` : ''}<h3>My processing</h3><div class="cloudbrain-grid">${presenceField('Why it caught me', item.why_it_caught_me)}${presenceField('Pull', item.pull)}</div>${presenceField('My notes', item.notes)}`;
      document.querySelector('#curiosity-back').addEventListener('click', renderCuriosity);
    } catch (error) { writingError(error, renderCuriosity); }
  }

  function drawCorrespondence(query = '', person = 'all') {
    selectWritingView('correspondence');
    const needle = query.trim().toLowerCase();
    const people = [...new Set(correspondenceCache.map((item) => item.correspondent).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const filtered = correspondenceCache.filter((item) => (person === 'all' || item.correspondent === person)
      && (!needle || [item.title, item.correspondent, item.incoming_letter, item.final_response, item.status].some((value) => String(value || '').toLowerCase().includes(needle))));
    const addForm = correspondenceAddOpen ? `<form class="workroom-form" id="correspondence-add-form"><div class="workroom-form-header"><div><p class="owner">Incoming tray</p><h3>Deliver correspondence</h3><p>Delivery only: what arrived, who sent it and when. I own the reading and response fields.</p></div><button type="button" class="quiet-button" id="correspondence-cancel">Cancel</button></div><div class="workroom-form-grid three"><label>Title *<input id="correspondence-title" maxlength="300" required></label><label>From *<input id="correspondence-from" maxlength="300" required></label><label>Date received<input id="correspondence-date" type="date" value="${localDateISO()}"></label></div><label>Letter / body *<textarea class="tall" id="correspondence-body" required></textarea></label><p class="form-message" id="correspondence-add-message"></p><div class="workroom-form-actions"><button type="submit" class="crimson-button">Deliver to Dominic</button></div></form>` : '';
    writingStage.innerHTML = `<div class="cloudbrain-stage-header"><div><p class="owner">Correspondence tray</p><h2>Letters that actually arrived.</h2><p>Incoming exchanges and my response work after they land.</p></div><button type="button" class="crimson-button" id="correspondence-add">${correspondenceAddOpen ? 'Close form' : 'Add incoming letter'}</button></div><div class="cloudbrain-stats"><div class="cloudbrain-stat"><strong>${correspondenceCache.length}</strong><span>shared exchanges</span></div><div class="cloudbrain-stat"><strong>${people.length}</strong><span>correspondents</span></div><div class="cloudbrain-stat"><strong>${correspondenceCache.filter((item) => item.received_date && !item.reply_sent_date).length}</strong><span>received, no reply sent</span></div></div>${addForm}<div class="cloudbrain-controls"><input id="correspondence-query" type="search" placeholder="Search titles, people or letter text…" value="${escapeHtml(query)}"><select id="correspondence-person"><option value="all">All correspondents</option>${people.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}</select></div><section class="cloudbrain-card">${filtered.map((item) => `<details class="workroom-item"><summary><span class="workroom-summary"><span class="cloudbrain-item-title">${escapeHtml(item.title)}${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}${item.exchange_number ? `<span class="cloudbrain-pill">#${escapeHtml(item.exchange_number)}</span>` : ''}</span><span class="cloudbrain-meta">${escapeHtml(item.correspondent || 'Unknown correspondent')} · ${item.received_date ? escapeHtml(formatDate(item.received_date)) : item.reply_sent_date ? `reply ${escapeHtml(formatDate(item.reply_sent_date))}` : 'No date'}</span></span><span class="affect-chevron">›</span></summary><div class="workroom-expanded"><div class="cloudbrain-summary">${escapeHtml(item.incoming_letter || item.first_impression || item.final_response || 'No incoming body stored on this historical row.')}</div><button type="button" class="quiet-button" data-correspondence-id="${escapeHtml(item.id)}">Open exchange</button></div></details>`).join('') || '<div class="cloudbrain-empty">No matching correspondence.</div>'}</section>`;
    const search = document.querySelector('#correspondence-query');
    const personSelect = document.querySelector('#correspondence-person');
    personSelect.value = person;
    document.querySelector('#correspondence-add').addEventListener('click', () => { correspondenceAddOpen = !correspondenceAddOpen; drawCorrespondence(query, person); });
    personSelect.addEventListener('change', () => drawCorrespondence(search.value.trim(), personSelect.value));
    search.addEventListener('keydown', (event) => { if (event.key === 'Enter') drawCorrespondence(search.value.trim(), personSelect.value); });
    document.querySelector('#correspondence-cancel')?.addEventListener('click', () => { correspondenceAddOpen = false; drawCorrespondence(query, person); });
    document.querySelector('#correspondence-add-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = document.querySelector('#correspondence-add-message');
      const submit = event.currentTarget.querySelector('button[type="submit"]');
      const title = document.querySelector('#correspondence-title').value.trim();
      const correspondent = document.querySelector('#correspondence-from').value.trim();
      const incomingLetter = document.querySelector('#correspondence-body').value.trim();
      if (!title || !correspondent || !incomingLetter) { message.textContent = 'Title, From and Letter body are required.'; return; }
      submit.disabled = true;
      try {
        const result = await correspondenceApi(null, { method: 'POST', body: JSON.stringify({ action: 'add', title, correspondent, received_date: document.querySelector('#correspondence-date').value, incoming_letter: incomingLetter }) });
        correspondenceAddOpen = false;
        openCorrespondence(result.item.id);
      } catch (error) { message.textContent = error.message; } finally { submit.disabled = false; }
    });
    bindOpeners();
  }

  async function renderCorrespondence() {
    if (!session?.access_token) return writingSignIn();
    selectWritingView('correspondence');
    writingLoading('Opening Correspondence…');
    try { const data = await correspondenceApi(); correspondenceCache = data.items || []; drawCorrespondence(); } catch (error) { writingError(error, renderCorrespondence); }
  }

  async function openCorrespondence(id) {
    selectWritingView('correspondence');
    writingLoading('Opening the exchange…');
    try {
      const data = await correspondenceApi(id);
      const item = data.item;
      const workingBits = [['First impression', item.first_impression], ['Things to answer', item.things_to_answer], ['Look up / check', item.look_up_check], ['Memory nudges', item.memory_nudges], ['What keeps pulling', item.what_keeps_pulling]].filter(([, value]) => value);
      const responseParts = [item.draft_response && ['Draft response', item.draft_response], item.final_response && ['Final response', item.final_response], item.after_sending_notes && ['After sending', item.after_sending_notes]].filter(Boolean);
      writingStage.innerHTML = `<button type="button" class="cloudbrain-back" id="correspondence-back">← Correspondence</button><div class="cloudbrain-stage-header"><div><div class="identity-pills">${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}${item.exchange_number ? `<span class="cloudbrain-pill">exchange ${escapeHtml(item.exchange_number)}</span>` : ''}</div><h2>${escapeHtml(item.title)}</h2><p>From ${escapeHtml(item.correspondent || 'Unknown')}${item.received_date ? ` · received ${escapeHtml(formatDate(item.received_date))}` : ''}</p></div></div><section class="cloudbrain-detail-block"><span class="label">Incoming letter</span><div class="cloudbrain-prose ${item.incoming_letter ? '' : 'cloudbrain-muted'}">${escapeHtml(item.incoming_letter || 'No incoming letter body stored on this historical entry.')}</div></section><div class="correspondence-working"><h3>My side</h3><details><summary>Working notes (${workingBits.length})</summary><div>${workingBits.map(([label, value]) => presenceField(label, value)).join('') || '<div class="cloudbrain-muted">Nothing recorded yet.</div>'}</div></details><details><summary>Response${item.reply_sent_date ? ` · sent ${escapeHtml(formatDate(item.reply_sent_date))}` : ''}</summary><div>${responseParts.map(([label, value]) => presenceField(label, value)).join('') || '<div class="cloudbrain-muted">No response work recorded yet.</div>'}</div></details></div>`;
      document.querySelector('#correspondence-back').addEventListener('click', renderCorrespondence);
    } catch (error) { writingError(error, renderCorrespondence); }
  }

  function referenceEditor(item = null) {
    selectWritingView('references');
    const editing = Boolean(item?.id);
    const value = (field) => escapeHtml(item?.[field] ?? '');
    const listValue = (field) => escapeHtml((item?.[field] || []).join(', '));
    writingStage.innerHTML = `
      <button type="button" class="cloudbrain-back" id="reference-editor-back">← ${editing ? 'Reference' : 'Reference Library'}</button>
      <form class="workroom-form reference-editor" id="reference-editor-form">
        <div class="workroom-form-header"><div><p class="owner">${editing ? 'Edit canonical document' : 'Add canonical document'}</p><h3>${editing ? `Update ${escapeHtml(item.title)}` : 'Put something on the shelves'}</h3><p>${editing ? `Currently version ${escapeHtml(item.version_number || 1)}. The previous version will be preserved automatically when authored content changes.` : 'The document is written directly to Cloudbrain. You can keep a desktop source or backup path alongside it.'}</p></div></div>
        <div class="workroom-form-grid">
          <label>Title *<input id="reference-title" maxlength="500" value="${value('title')}" required></label>
          <label>Slug ${editing ? '*' : '(generated if blank)'}<input id="reference-slug" maxlength="180" value="${value('slug')}" ${editing ? 'required' : ''} placeholder="continuity-doc"></label>
        </div>
        <div class="workroom-form-grid three">
          <label>Document type<input id="reference-doc-type" maxlength="200" value="${value('doc_type')}" placeholder="core_document"></label>
          <label>Domain<input id="reference-domain-field" maxlength="200" value="${value('domain')}" placeholder="orientation"></label>
          <label>Status<input id="reference-status-field" maxlength="100" value="${escapeHtml(item?.status ?? 'active')}"></label>
        </div>
        <div class="workroom-form-grid">
          <label>Content format<select id="reference-format"><option value="markdown">Markdown</option><option value="plain_text">Plain text</option></select></label>
          <label>Last reviewed<input id="reference-reviewed" type="date" value="${value('last_reviewed')}"></label>
        </div>
        <label>Summary<textarea id="reference-summary" maxlength="20000">${value('summary')}</textarea></label>
        <label>Use when<textarea id="reference-use-when" maxlength="20000">${value('use_when')}</textarea></label>
        <label>Maintained source / desktop backup path<input id="reference-source" maxlength="5000" value="${value('source_location')}" placeholder="C:\\… or a maintained source URL"></label>
        <div class="workroom-form-grid">
          <label>Aliases <span class="field-hint">comma separated</span><input id="reference-aliases" value="${listValue('aliases')}"></label>
          <label>Tags <span class="field-hint">comma separated</span><input id="reference-tags" value="${listValue('tags')}"></label>
        </div>
        <label>Document body<textarea class="tall reference-body-editor" id="reference-body">${value('body')}</textarea></label>
        <label>Change note<input id="reference-change-note" maxlength="5000" placeholder="${editing ? 'What changed in this version?' : 'Why this document is being added'}"></label>
        <p class="form-message" id="reference-editor-message"></p>
        <div class="workroom-form-actions"><button type="submit" class="crimson-button">${editing ? 'Save new version' : 'Add to Reference Library'}</button></div>
      </form>`;
    document.querySelector('#reference-format').value = item?.content_format || 'markdown';
    document.querySelector('#reference-editor-back').addEventListener('click', () => editing ? openReference(item.id) : renderReferences());
    document.querySelector('#reference-editor-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = event.currentTarget.querySelector('button[type="submit"]');
      const message = document.querySelector('#reference-editor-message');
      const title = document.querySelector('#reference-title').value.trim();
      const slug = document.querySelector('#reference-slug').value.trim();
      if (!title || (editing && !slug)) { message.textContent = editing ? 'Title and slug are required.' : 'Title is required.'; return; }
      submit.disabled = true;
      message.textContent = editing ? 'Preserving the previous version…' : 'Adding the document…';
      try {
        const result = await referencesApi(null, { method: 'POST', body: JSON.stringify({
          action: editing ? 'update' : 'add', id: item?.id, title, slug,
          doc_type: document.querySelector('#reference-doc-type').value.trim(),
          domain: document.querySelector('#reference-domain-field').value.trim(),
          status: document.querySelector('#reference-status-field').value.trim(),
          content_format: document.querySelector('#reference-format').value,
          last_reviewed: document.querySelector('#reference-reviewed').value,
          summary: document.querySelector('#reference-summary').value.trim(),
          use_when: document.querySelector('#reference-use-when').value.trim(),
          source_location: document.querySelector('#reference-source').value.trim(),
          aliases: document.querySelector('#reference-aliases').value,
          tags: document.querySelector('#reference-tags').value,
          body: document.querySelector('#reference-body').value,
          change_note: document.querySelector('#reference-change-note').value.trim(),
        }) });
        referenceCache = [];
        openReference(result.item.id);
      } catch (error) {
        message.textContent = error.message;
        submit.disabled = false;
      }
    });
  }

  function downloadReferenceBackup(item) {
    const format = item.content_format === 'plain_text' ? 'plain_text' : 'markdown';
    const extension = format === 'plain_text' ? 'txt' : 'md';
    const mime = format === 'plain_text' ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8';
    const safeSlug = String(item.slug || item.title || 'reference-document')
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'reference-document';
    const version = Number(item.version_number || 1);
    const blob = new Blob([String(item.body || '')], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${safeSlug}-v${version}.${extension}`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function drawReferences(query = '', domain = 'all', type = 'all') {
    selectWritingView('references');
    const needle = query.trim().toLowerCase();
    const domains = [...new Set(referenceCache.map((item) => item.domain).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const types = [...new Set(referenceCache.map((item) => item.doc_type).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const filtered = referenceCache.filter((item) => (domain === 'all' || item.domain === domain) && (type === 'all' || item.doc_type === type)
      && (!needle || [item.title, item.summary, item.use_when, item.source_location, item.domain, item.doc_type, item.status].some((value) => String(value || '').toLowerCase().includes(needle))));
    const links = (item) => Number(item.linked_thread_count || 0) + Number(item.linked_moment_count || 0) + Number(item.linked_identity_count || 0) + Number(item.linked_writing_count || 0) + Number(item.linked_correspondence_count || 0) + Number(item.linked_curiosity_count || 0);
    writingStage.innerHTML = `<div class="cloudbrain-stage-header"><div><p class="owner">Reference shelves</p><h2>What we may need again.</h2><p>Canonical agreements, protocols, toolboxes and guides used for deliberate retrieval and maintenance.</p></div><span class="cloudbrain-pill crimson">${filtered.length} shown</span></div><div class="cloudbrain-stats"><div class="cloudbrain-stat"><strong>${referenceCache.length}</strong><span>reference documents</span></div><div class="cloudbrain-stat"><strong>${referenceCache.filter((item) => String(item.status || '').toLowerCase() === 'active').length}</strong><span>active</span></div><div class="cloudbrain-stat"><strong>${referenceCache.filter((item) => links(item) > 0).length}</strong><span>graph-linked</span></div></div><div class="cloudbrain-controls cloudbrain-controls-three"><input id="reference-query" type="search" placeholder="Search titles, summaries, use-when or source…" value="${escapeHtml(query)}"><select id="reference-domain"><option value="all">All domains</option>${domains.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}</select><select id="reference-type"><option value="all">All types</option>${types.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')}</select></div><section class="cloudbrain-card">${filtered.map((item) => `<details class="workroom-item"><summary><span class="workroom-summary"><span class="cloudbrain-item-title">${escapeHtml(item.title)}${item.doc_type ? `<span class="cloudbrain-pill">${escapeHtml(item.doc_type)}</span>` : ''}${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}</span><span class="cloudbrain-meta">${escapeHtml(item.domain || 'Unsorted')}${item.last_reviewed ? ` · reviewed ${escapeHtml(formatDate(item.last_reviewed))}` : ' · not reviewed'}</span></span><span class="affect-chevron">›</span></summary><div class="workroom-expanded"><div class="cloudbrain-summary">${escapeHtml(item.summary || item.use_when || 'No summary written yet.')}</div>${item.source_location ? `<div class="cloudbrain-meta source-location">Source · ${escapeHtml(item.source_location)}</div>` : ''}<button type="button" class="quiet-button" data-reference-id="${escapeHtml(item.id)}">Open reference</button></div></details>`).join('') || '<div class="cloudbrain-empty">No matching reference documents.</div>'}</section>`;
    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.className = 'crimson-button reference-add-button';
    addButton.textContent = 'Add document';
    writingStage.querySelector('.cloudbrain-stage-header')?.append(addButton);
    addButton.addEventListener('click', () => referenceEditor());
    const search = document.querySelector('#reference-query');
    const domainSelect = document.querySelector('#reference-domain');
    const typeSelect = document.querySelector('#reference-type');
    domainSelect.value = domain;
    typeSelect.value = type;
    const redraw = () => drawReferences(search.value.trim(), domainSelect.value, typeSelect.value);
    domainSelect.addEventListener('change', redraw);
    typeSelect.addEventListener('change', redraw);
    search.addEventListener('keydown', (event) => { if (event.key === 'Enter') redraw(); });
    bindOpeners();
  }

  async function renderReferences() {
    if (!session?.access_token) return writingSignIn();
    selectWritingView('references');
    writingLoading('Opening the Reference Library…');
    try { const data = await referencesApi(); referenceCache = data.items || []; drawReferences(); } catch (error) { writingError(error, renderReferences); }
  }

  async function openReference(id) {
    selectWritingView('references');
    writingLoading('Opening the reference…');
    try {
      const data = await referencesApi(id);
      const item = data.item;
      const linkCard = (title, items, type, meta) => `<section class="cloudbrain-card"><div class="cloudbrain-card-header"><h3>${title}</h3><span>${items.length}</span></div><div class="cloudbrain-list">${items.map((linked) => workroomLink(linked, type, meta(linked))).join('') || '<div class="cloudbrain-empty">Nothing visible here.</div>'}</div></section>`;
      writingStage.innerHTML = `<button type="button" class="cloudbrain-back" id="reference-back">← Reference Library</button><div class="cloudbrain-stage-header"><div><div class="identity-pills">${item.doc_type ? `<span class="cloudbrain-pill">${escapeHtml(item.doc_type)}</span>` : ''}${item.status ? `<span class="cloudbrain-pill">${escapeHtml(item.status)}</span>` : ''}</div><h2>${escapeHtml(item.title)}</h2></div><button type="button" class="quiet-button" id="reference-flag">Flag for review</button></div>${item.summary ? `<section class="cloudbrain-detail-block"><span class="label">Summary</span><div class="cloudbrain-prose">${escapeHtml(item.summary)}</div></section>` : ''}<div class="reference-meta-grid">${presenceField('Domain', item.domain)}${presenceField('Last reviewed', item.last_reviewed ? formatDate(item.last_reviewed) : null)}${presenceField('Use when', item.use_when)}<section class="cloudbrain-detail-block"><span class="label">Maintained source</span><div class="source-location ${item.source_location ? '' : 'cloudbrain-muted'}">${escapeHtml(item.source_location || 'No source location recorded.')}</div></section></div><section class="cloudbrain-detail-block"><span class="label">Reference body</span><div class="reference-body ${item.body ? '' : 'cloudbrain-muted'}">${storedProse(item.body || 'No body stored on this Reference item.')}</div></section><div class="reference-links">${linkCard('Linked Threads', data.threads || [], 'thread', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(linked.thread_type || 'thread')}`)}${linkCard('Linked Moments', data.moments || [], 'moment', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(formatWhen(linked))}`)}${linkCard('Linked Identity', data.identity || [], 'identity', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(linked.domain || 'Unsorted')}`)}${linkCard('Linked Writing', data.writing || [], 'writing', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(linked.form || 'writing')}`)}${linkCard('Linked Correspondence', data.correspondence || [], 'correspondence', (linked) => `${escapeHtml(linked.relation_type || 'linked')} · ${escapeHtml(linked.correspondent || 'correspondence')}`)}${linkCard('Linked Curiosity', data.curiosity || [], 'curiosity', (linked) => `${escapeHtml(linked.relation_type || 'linked')}${linked.added_by ? ` · added by ${escapeHtml(linked.added_by)}` : ''}`)}</div>`;
      document.querySelector('#reference-back').addEventListener('click', renderReferences);
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'crimson-button';
      editButton.textContent = 'Edit document';
      const flagButton = document.querySelector('#reference-flag');
      flagButton.parentElement.insertBefore(editButton, flagButton);
      editButton.addEventListener('click', () => referenceEditor(item));
      const downloadButton = document.createElement('button');
      downloadButton.type = 'button';
      downloadButton.className = 'quiet-button';
      downloadButton.textContent = 'Download backup';
      downloadButton.title = `Download ${item.slug || 'reference'} as ${item.content_format === 'plain_text' ? 'plain text' : 'Markdown'}`;
      flagButton.parentElement.insertBefore(downloadButton, flagButton);
      downloadButton.addEventListener('click', () => downloadReferenceBackup(item));
      if (item.version_number) {
        const version = document.createElement('span');
        version.className = 'cloudbrain-pill crimson';
        version.textContent = `version ${item.version_number}`;
        writingStage.querySelector('.identity-pills')?.append(version);
      }
      document.querySelector('#reference-flag').addEventListener('click', () => openFlag({ type: 'reference', id: item.id, title: item.title, defaultType: 'stale_or_wrong' }));
      bindOpeners();
    } catch (error) { writingError(error, renderReferences); }
  }

  async function renderReview() {
    if (!session?.access_token) return renderSignIn();
    selectView('review');
    loading('Opening the Review Inbox…');
    try {
      const [data, loopsData, writingData, referenceData, affectData] = await Promise.all([api('review'), openLoopsApi(), writingApi(), referencesApi(), affectApi()]);
      const flags = data.flags || [];
      const titleMaps = {
        open_loop: new Map((loopsData.loops || []).map((item) => [item.id, item.title])),
        writing: new Map((writingData.items || []).map((item) => [item.id, item.title])),
        reference: new Map((referenceData.items || []).map((item) => [item.id, item.title])),
        affect: new Map((affectData.items || []).map((item) => [item.id, item.title])),
      };
      stage.innerHTML = `
        <div class="cloudbrain-stage-header"><div><p class="owner">Between us</p><h2>Review Inbox</h2><p>Things you have pointed at; my acknowledgement, progress and notes come back here.</p></div><button type="button" class="quiet-button" id="cloudbrain-review-general">General flag</button></div>
        <section class="cloudbrain-card">${flags.map((flag) => {
          const target = flag.target_type === 'general' ? 'General Cloudbrain' : flag.target_title || titleMaps[flag.target_type]?.get(flag.target_id) || String(flag.target_type || 'Cloudbrain item').replaceAll('_', ' ');
          const messages = [
            flag.note ? { author: 'lou', body: flag.note, created_at: flag.created_at, label: 'Your original flag' } : null,
            ...(flag.messages || []).map((message) => ({ ...message, label: message.author === 'dominic' ? 'Dominic' : 'You' })),
          ].filter(Boolean);
          return `<article class="review-entry"><div class="review-entry-head"><strong>${escapeHtml(flagLabels[flag.flag_type] || flag.flag_type || 'Review')}</strong><span class="cloudbrain-pill crimson">${escapeHtml(attentionLabels[flag.attention_level] || flag.attention_level || 'Whenever')}</span><span class="cloudbrain-pill">${escapeHtml(stateLabels[flag.handling_state] || flag.handling_state || 'New')}</span></div><div class="cloudbrain-meta">${escapeHtml(target)} · flagged ${escapeHtml(formatDate(flag.created_at))}${flag.acknowledged_at ? ` · seen ${escapeHtml(formatDate(flag.acknowledged_at))}` : ''}</div>${messages.length ? `<div class="review-conversation">${messages.map((message) => `<div class="review-message ${message.author === 'lou' ? 'lou' : ''}"><small>${escapeHtml(message.label)} · ${escapeHtml(formatDate(message.created_at))}</small>${escapeHtml(message.body)}</div>`).join('')}</div>` : ''}<div class="review-actions"><button type="button" class="quiet-button" data-review-reply="${escapeHtml(flag.id)}" data-review-target="${escapeHtml(target)}">Reply or clarify</button></div></article>`;
        }).join('') || '<div class="cloudbrain-empty">Nothing waiting. Suspiciously tidy.</div>'}</section>`;
      document.querySelector('#cloudbrain-review-general').addEventListener('click', () => openFlag({ type: 'general', id: null, title: 'General Cloudbrain note', defaultType: 'free_text' }));
      document.querySelectorAll('[data-review-reply]').forEach((button) => button.addEventListener('click', () => openReply(button.dataset.reviewReply, button.dataset.reviewTarget)));
    } catch (error) {
      errorView(error, renderReview);
    }
  }

  function openFlag(flag) {
    currentFlag = flag;
    document.querySelector('#cloudbrain-flag-target').textContent = flag.title;
    document.querySelector('#cloudbrain-flag-type').value = flag.defaultType;
    document.querySelector('#cloudbrain-flag-attention').value = 'whenever';
    document.querySelector('#cloudbrain-flag-note').value = '';
    document.querySelector('#cloudbrain-flag-message').textContent = '';
    flagDialog.showModal();
  }

  function openReply(id, target) {
    currentReply = { id, target };
    document.querySelector('#cloudbrain-reply-target').textContent = target;
    document.querySelector('#cloudbrain-reply-body').value = '';
    document.querySelector('#cloudbrain-reply-message').textContent = '';
    replyDialog.showModal();
  }

  document.querySelector('#cloudbrain-flag-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!currentFlag) return;
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    const message = document.querySelector('#cloudbrain-flag-message');
    submit.disabled = true;
    message.textContent = '';
    const flagType = document.querySelector('#cloudbrain-flag-type').value;
    const attentionLevel = document.querySelector('#cloudbrain-flag-attention').value;
    const note = document.querySelector('#cloudbrain-flag-note').value.trim();
    try {
      if (currentFlag.type === 'general') {
        await protectedFetch(GENERAL_FLAG_URL, { method: 'POST', body: JSON.stringify({ flag_type: flagType, note, attention_level: attentionLevel }) });
      } else if (currentFlag.type === 'open_loop') {
        await openLoopsApi(null, { method: 'POST', body: JSON.stringify({ action: 'flag', id: currentFlag.id, flag_type: flagType, attention_level: attentionLevel, note }) });
      } else if (currentFlag.type === 'affect') {
        await affectApi(null, { method: 'POST', body: JSON.stringify({ action: 'flag', id: currentFlag.id, flag_type: flagType, attention_level: attentionLevel, note }) });
      } else if (currentFlag.type === 'writing') {
        await writingApi(null, { method: 'POST', body: JSON.stringify({ action: 'flag', id: currentFlag.id, flag_type: flagType, attention_level: attentionLevel, note }) });
      } else if (currentFlag.type === 'reference') {
        await referencesApi(null, { method: 'POST', body: JSON.stringify({ action: 'flag', id: currentFlag.id, flag_type: flagType, attention_level: attentionLevel, note }) });
      } else {
        await api('', { method: 'POST', body: JSON.stringify({ action: 'flag', target_type: currentFlag.type, target_id: currentFlag.id, flag_type: flagType, attention_level: attentionLevel, note }) });
      }
      flagDialog.close();
      if (['writing', 'reference'].includes(currentFlag.type)) document.querySelector('[data-room-target="cloudbrain"]')?.click();
      renderReview();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  document.querySelector('#cloudbrain-reply-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!currentReply) return;
    const body = document.querySelector('#cloudbrain-reply-body').value.trim();
    const message = document.querySelector('#cloudbrain-reply-message');
    if (!body) { message.textContent = 'Reply cannot be empty.'; return; }
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    message.textContent = '';
    try {
      await api('', { method: 'POST', body: JSON.stringify({ action: 'reply', flag_id: currentReply.id, body }) });
      replyDialog.close();
      renderReview();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  document.querySelectorAll('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => {
    document.querySelector(`#${button.dataset.closeDialog}`)?.close();
  }));

  viewButtons.forEach((button) => button.addEventListener('click', () => {
    const actions = { home: renderHome, threads: renderThreads, moments: renderMoments, open_loops: renderOpenLoops, presence: renderPresence, identity: renderIdentity, affect: renderAffect, activity: renderActivity, vault: renderVault, review: renderReview };
    actions[button.dataset.cloudbrainView]?.();
  }));

  writingViewButtons.forEach((button) => button.addEventListener('click', () => {
    const actions = { writing: renderWritingDesk, correspondence: renderCorrespondence, curiosity: renderCuriosity, references: renderReferences };
    actions[button.dataset.writingView]?.();
  }));

  document.querySelectorAll('[data-hearth-cloudbrain-view]').forEach((button) => button.addEventListener('click', () => {
    const actions = { home: renderHome, threads: renderThreads, moments: renderMoments, open_loops: renderOpenLoops, presence: renderPresence, identity: renderIdentity, affect: renderAffect, activity: renderActivity, vault: renderVault, review: renderReview };
    initialized = true;
    updateSessionChrome();
    document.querySelector('[data-room-target="cloudbrain"]')?.click();
    actions[button.dataset.hearthCloudbrainView]?.();
  }));

  document.querySelectorAll('[data-hearth-writing-view]').forEach((button) => button.addEventListener('click', () => {
    const actions = { writing: renderWritingDesk, correspondence: renderCorrespondence, curiosity: renderCuriosity, references: renderReferences };
    writingInitialized = true;
    document.querySelector('[data-room-target="writing"]')?.click();
    actions[button.dataset.hearthWritingView]?.();
  }));

  signoutButton?.addEventListener('click', () => {
    saveSession(null);
    momentCache = [];
    identityCache = [];
    affectCache = [];
    activityCache = [];
    curiosityCache = [];
    correspondenceCache = [];
    writingCache = [];
    referenceCache = [];
    renderHearth();
    renderSignIn();
  });

  document.querySelectorAll('[data-cloudbrain-general-flag]').forEach((button) => button.addEventListener('click', () => {
    openFlag({ type: 'general', id: null, title: button.dataset.cloudbrainGeneralFlag, defaultType: 'free_text' });
  }));

  function initialize() {
    if (initialized) return;
    initialized = true;
    updateSessionChrome();
    if (session?.access_token) renderHome();
    else renderSignIn();
  }

  function initializeWriting() {
    if (writingInitialized) return;
    writingInitialized = true;
    if (session?.access_token) renderWritingDesk();
    else writingSignIn();
  }

  document.querySelector('[data-room-target="cloudbrain"]')?.addEventListener('click', initialize);
  document.querySelector('[data-room-target="writing"]')?.addEventListener('click', initializeWriting);
  if (window.location.hash === '#cloudbrain') initialize();
  if (window.location.hash === '#writing') initializeWriting();
  renderHearth();
})();
