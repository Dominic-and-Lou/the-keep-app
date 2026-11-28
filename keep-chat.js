(() => {
  const STORAGE_KEY = 'the-keep-chat-v1';
  const CLOUDBRAIN_SESSION_KEY = 'keep_cloudbrain_session';
  const SUPABASE_URL = 'https://iwaovvkmrphczsrsugmj.supabase.co';
  const PUBLISHABLE_KEY = 'sb_publishable_fGQCbZeORxrET5V6oSwIMg_HJNflUDw';
  const VOICE_URL = `${SUPABASE_URL}/functions/v1/keep-voice`;
  const transcript = document.getElementById('keep-chat-transcript');
  const empty = document.getElementById('keep-chat-empty');
  const emptyTemplate = empty?.cloneNode(true);
  const form = document.getElementById('keep-chat-form');
  const input = document.getElementById('keep-chat-message');
  const send = document.getElementById('keep-chat-send');
  const newButton = document.getElementById('keep-chat-new');
  const newHostTestButton = document.getElementById('keep-chat-new-host-test');
  const roomList = document.getElementById('keep-room-list');
  const roomTitle = document.getElementById('chat-title');
  const roomKind = document.getElementById('keep-room-kind');
  const note = document.getElementById('keep-chat-note');
  const statusDot = document.getElementById('keep-chat-status-dot');
  const statusCopy = document.getElementById('keep-chat-status-copy');
  const modelCopy = document.getElementById('keep-chat-model');
  const renameButton = document.getElementById('keep-room-rename');
  const renameDialog = document.getElementById('keep-room-rename-dialog');
  const renameForm = document.getElementById('keep-room-rename-form');
  const renameInput = document.getElementById('keep-room-rename-input');
  const renameMessage = document.getElementById('keep-room-rename-message');
  const renameCancel = document.getElementById('keep-room-rename-cancel');
  const routeButton = document.getElementById('keep-chat-route-open');
  const routeDialog = document.getElementById('keep-chat-route-dialog');
  const routeForm = document.getElementById('keep-chat-route-form');
  const providerSelect = document.getElementById('keep-chat-provider');
  const modelSelect = document.getElementById('keep-chat-model-select');
  const hostPinButton = document.getElementById('keep-chat-host-pin');
  const hostPinState = document.getElementById('keep-chat-host-pin-state');
  const routeHint = document.getElementById('keep-chat-route-hint');
  const routeMessage = document.getElementById('keep-chat-route-message');
  const routeSave = document.getElementById('keep-chat-route-save');
  const routeCancel = document.getElementById('keep-chat-route-cancel');
  const hearthDot = document.getElementById('hearth-openai-status');
  const hearthLabel = document.getElementById('hearth-openai-label');
  const housekeepingState = document.getElementById('housekeeping-openai-state');
  const housekeepingVoiceState = document.getElementById('housekeeping-voice-state');
  const housekeepingVoiceDetail = document.getElementById('housekeeping-voice-detail');
  const housekeepingVoiceProvider = document.getElementById('housekeeping-voice-provider');
  const housekeepingVoiceSelect = document.getElementById('housekeeping-voice-select');
  const housekeepingVoiceModel = document.getElementById('housekeeping-voice-model');
  const housekeepingVoiceSave = document.getElementById('housekeeping-voice-save');
  const housekeepingVoiceTest = document.getElementById('housekeeping-voice-test');
  const housekeepingVoicePlayer = document.getElementById('housekeeping-voice-player');
  const housekeepingVoiceMessage = document.getElementById('housekeeping-voice-message');

  if (!transcript || !form || !input || !send) return;

  let state = freshState();
  let connected = false;
  let sending = false;
  let currentProvider = 'openai';
  let currentModel = '';
  let providerCatalog = {};
  let pinnedHosts = [];
  let providerStatusReady = false;
  let persistenceReady = Promise.resolve(false);
  let rooms = [];
  let activeRoom = null;
  let voiceReady = false;
  let voiceCatalog = {};
  let voiceRoute = null;
  let voicePreference = null;
  let voiceLabel = 'Dominic’s voice';
  let activeAudio = null;
  let activeVoiceButton = null;
  let activeVoiceUrl = '';

  function freshState() {
    return {
      messages: [], previousResponseId: '', conversationId: '', runtime: null,
      orientation: null, persistent: false,
    };
  }

  const isUuid = (value = '') => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

  function readSession() {
    try { return JSON.parse(localStorage.getItem(CLOUDBRAIN_SESSION_KEY) || 'null'); }
    catch { return null; }
  }

  function saveSession(session) {
    if (session) localStorage.setItem(CLOUDBRAIN_SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(CLOUDBRAIN_SESSION_KEY);
    window.dispatchEvent(new CustomEvent('keep:session-updated', { detail: session }));
  }

  async function refreshSession() {
    const session = readSession();
    if (!session?.refresh_token) return false;
    const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token) {
      saveSession(null);
      return false;
    }
    saveSession(data);
    return true;
  }

  async function rest(table, options = {}, retry = true) {
    const session = readSession();
    if (!session?.access_token) throw new Error('Sign into Cloudbrain to open your durable Keep rooms.');
    const url = new URL(`${SUPABASE_URL}/rest/v1/${table}`);
    Object.entries(options.query || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    });
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'content-type': 'application/json',
        ...(options.prefer ? { Prefer: options.prefer } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (response.status === 401 && retry && await refreshSession()) return rest(table, options, false);
    const raw = await response.text();
    let data = null;
    if (raw) {
      try { data = JSON.parse(raw); } catch { data = raw; }
    }
    if (!response.ok) throw new Error(data?.message || data?.error || `The durable room request failed (${response.status}).`);
    return data;
  }

  function normalizeMessages() {
    let openTurn = '';
    state.messages = state.messages
      .filter((item) => ['lou', 'dominic'].includes(item?.role) && typeof item?.text === 'string')
      .slice(-500)
      .map((item) => {
        if (item.role === 'lou') openTurn = item.turnId || crypto.randomUUID();
        const turnId = item.turnId || openTurn || crypto.randomUUID();
        if (item.role === 'dominic') openTurn = '';
        return {
          id: isUuid(item.id) ? item.id : crypto.randomUUID(),
          turnId,
          role: item.role,
          text: item.text,
          createdAt: item.createdAt || new Date().toISOString(),
          providerResponseId: item.providerResponseId || '',
        };
      });
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.messages)) {
        state.messages = saved.messages;
        state.previousResponseId = typeof saved.previousResponseId === 'string' ? saved.previousResponseId : '';
        state.conversationId = typeof saved.conversationId === 'string' ? saved.conversationId : '';
        state.runtime = saved.runtime && typeof saved.runtime === 'object' ? saved.runtime : null;
        state.orientation = saved.orientation && typeof saved.orientation === 'object' ? saved.orientation : null;
        state.persistent = Boolean(saved.persistent && isUuid(saved.conversationId));
      }
    } catch { /* begin with an empty local conversation */ }
    normalizeMessages();
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function providerLabel(provider = currentProvider) {
    return providerCatalog[provider]?.label || (provider === 'openrouter' ? 'OpenRouter' : 'OpenAI');
  }

  function updateConnectionForRoute() {
    const route = providerCatalog[currentProvider];
    connected = Boolean(providerStatusReady && route?.configured);
    const label = providerLabel();
    statusDot.className = `status ${connected ? 'local' : 'waiting'}`;
    statusCopy.textContent = connected ? `${label} passage open` : `${label} needs its key`;
    updateRuntimeChrome();
    input.disabled = !connected;
    send.disabled = !connected;
    if (renameButton) renameButton.disabled = !state.persistent || !activeRoom;
    if (routeButton) routeButton.disabled = !state.persistent || !activeRoom || !providerStatusReady;

    if (hearthDot) hearthDot.className = `status ${connected ? 'local' : 'waiting'}`;
    if (hearthLabel) hearthLabel.textContent = connected ? `${label} passage open` : `${label} key needed`;
    if (housekeepingState) {
      housekeepingState.className = `setting-state ${connected ? 'local' : 'waiting'}`;
      housekeepingState.textContent = connected ? `${label} connected` : `${label} not connected`;
    }
  }

  function setProviderCatalog(status = {}) {
    providerCatalog = Object.fromEntries((status.providers || []).map((provider) => [provider.id, provider]));
    if (!providerCatalog.openai) {
      providerCatalog.openai = {
        id: 'openai', label: 'OpenAI', configured: Boolean(status.openai),
        models: status.model ? [{ id: status.model, name: status.model }] : [],
      };
    }
    providerStatusReady = true;
    if (!currentModel) currentModel = providerCatalog[currentProvider]?.models?.[0]?.id || status.model || '';
    syncRouteControls();
    updateConnectionForRoute();
  }

  function formatRoomDate(value) {
    if (!value) return 'No turns yet';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Saved room';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  function applyRoomChrome(room) {
    activeRoom = room;
    if (room) {
      currentProvider = room.provider || 'openai';
      currentModel = room.model || providerCatalog[currentProvider]?.models?.[0]?.id || currentModel;
    }
    if (roomTitle) roomTitle.textContent = room?.title || 'New room';
    if (roomKind) {
      roomKind.textContent = room?.room_kind === 'host_test' ? 'Host test' : 'Ordinary room';
      roomKind.classList.toggle('host-test', room?.room_kind === 'host_test');
    }
    syncRouteControls();
    updateConnectionForRoute();
  }

  function renderRoomList() {
    if (!roomList) return;
    roomList.replaceChildren();
    if (!rooms.length) {
      const copy = document.createElement('p');
      copy.className = 'keep-room-loading';
      copy.textContent = 'No rooms yet.';
      roomList.append(copy);
      return;
    }
    rooms.forEach((room) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `keep-room-entry${room.room_kind === 'host_test' ? ' host-test' : ''}`;
      button.dataset.roomId = room.id;
      if (room.id === state.conversationId) button.setAttribute('aria-current', 'page');
      const title = document.createElement('strong');
      title.textContent = room.title || 'Untitled room';
      const meta = document.createElement('small');
      meta.textContent = `${providerLabel(room.provider)} · ${formatRoomDate(room.last_message_at || room.updated_at)}`;
      button.append(title, meta);
      button.addEventListener('click', () => switchRoom(room.id));
      roomList.append(button);
    });
  }

  async function refreshRooms() {
    rooms = await rest('keep_rooms', {
      query: {
        select: 'id,title,room_kind,status,provider,model,runtime_instruction_id,runtime_instruction_version,core_document_versions,last_oriented_at,last_message_at,created_at,updated_at',
        status: 'eq.active',
        order: 'last_message_at.desc.nullslast,updated_at.desc',
      },
    }) || [];
    renderRoomList();
    return rooms;
  }

  async function loadPinnedHosts() {
    pinnedHosts = await rest('keep_host_pins', {
      query: { select: 'provider,model,created_at', order: 'provider.asc,model.asc' },
    }) || [];
    syncRouteControls(
      providerSelect?.value || currentProvider,
      modelSelect?.value || currentModel,
    );
    return pinnedHosts;
  }

  function updateRuntimeChrome() {
    const version = state.runtime?.version;
    const oriented = Array.isArray(state.orientation?.documents) && state.orientation.documents.length > 0;
    const durable = state.persistent ? 'durable room' : 'local room';
    modelCopy.textContent = currentModel
      ? `${providerLabel()} · ${currentModel} · ${durable} · ${version ? `runtime v${version}` : 'runtime awaiting'} · ${oriented ? 'oriented' : 'orientation awaiting'}`
      : '';
    if (routeButton) routeButton.textContent = currentModel ? `${providerLabel()} · ${currentModel}` : 'Choose route';
    if (version && oriented) {
      const versions = state.orientation.documents.map((document) => `${document.key} v${document.version}`).join(' · ');
      setNote(`${state.persistent ? 'Saved room' : 'Local room'} · Runtime v${version} · ${versions} · Cloudbrain ${state.orientation.asOf}.`);
    } else if (version) {
      setNote(`${state.persistent ? 'Saved room' : 'Local room'} · Dominic Runtime Instructions v${version} · orientation awaiting.`);
    }
  }

  function readCloudbrainToken() {
    return readSession()?.access_token || '';
  }

  async function passage(options = {}, retry = true) {
    const session = readSession();
    if (!session?.access_token) throw new Error('Sign into Cloudbrain to open the portable Keep passage.');
    const response = await fetch(`${SUPABASE_URL}/functions/v1/keep-chat`, {
      method: options.method || 'GET',
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
    if (response.status === 401 && retry && await refreshSession()) return passage(options, false);
    return response;
  }

  async function voicePassage(options = {}, retry = true) {
    const session = readSession();
    if (!session?.access_token) throw new Error('Sign into Cloudbrain to open the voice passage.');
    const response = await fetch(VOICE_URL, {
      method: options.method || 'GET',
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
    if (response.status === 401 && retry && await refreshSession()) return voicePassage(options, false);
    return response;
  }

  function speechText(text = '') {
    return String(text)
      .replace(/```[\s\S]*?```/g, ' Code omitted. ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/(^|\s)[#>*_~`]+/g, '$1')
      .replace(/[_~`*]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function resetVoiceButton(button) {
    if (!button) return;
    button.classList.remove('is-playing');
    delete button.dataset.voiceReady;
    button.textContent = button === housekeepingVoiceTest ? 'Prepare test' : 'Read aloud';
    button.setAttribute('aria-pressed', 'false');
    button.disabled = !voiceReady || button.closest('.keep-chat-message')?.classList.contains('is-streaming');
  }

  function stopSpeech() {
    if (activeAudio) {
      activeAudio.onerror = null;
      activeAudio.onplay = null;
      activeAudio.onpause = null;
      activeAudio.onended = null;
      activeAudio.pause();
      activeAudio.removeAttribute('src');
      activeAudio.load();
      activeAudio.hidden = true;
    }
    if (activeVoiceUrl) URL.revokeObjectURL(activeVoiceUrl);
    const previousButton = activeVoiceButton;
    activeAudio = null;
    activeVoiceButton = null;
    activeVoiceUrl = '';
    resetVoiceButton(previousButton);
  }

  function mediaErrorMessage(player) {
    const messages = {
      1: 'Playback was interrupted.',
      2: 'The browser could not load the prepared audio.',
      3: 'The browser could not decode the prepared audio.',
      4: 'This browser does not support the prepared audio format.',
    };
    return messages[player?.error?.code] || 'The browser could not play the prepared audio.';
  }

  function voiceProvider(providerId = '') {
    return voiceCatalog[providerId] || null;
  }

  function selectedVoiceRoute() {
    const provider = voiceProvider(housekeepingVoiceProvider?.value);
    const voice = provider?.voices?.find((item) => item.id === housekeepingVoiceSelect?.value);
    if (!provider?.configured || !voice) return null;
    return {
      provider: provider.id,
      model: provider.model,
      voice_id: voice.id,
      voice_label: voice.label,
      locale: voice.locale || null,
    };
  }

  function sameVoiceRoute(left, right) {
    return Boolean(left && right
      && left.provider === right.provider
      && left.model === right.model
      && left.voice_id === right.voice_id);
  }

  function syncVoiceControls() {
    const selected = selectedVoiceRoute();
    const provider = voiceProvider(selected?.provider || housekeepingVoiceProvider?.value);
    if (housekeepingVoiceModel) {
      housekeepingVoiceModel.textContent = provider
        ? `${provider.model_label || provider.model}${selected?.locale ? ` · ${selected.locale}` : ''}`
        : 'Model awaiting';
    }
    if (housekeepingVoiceTest) housekeepingVoiceTest.disabled = !selected;
    if (housekeepingVoiceSave) {
      const pinned = Boolean(voicePreference && sameVoiceRoute(selected, voicePreference));
      housekeepingVoiceSave.disabled = !selected || pinned;
      housekeepingVoiceSave.textContent = pinned ? 'In use everywhere' : 'Use this voice everywhere';
    }
  }

  function renderVoiceOptions(providerId, selectedVoiceId = '') {
    if (!housekeepingVoiceSelect) return;
    const provider = voiceProvider(providerId);
    housekeepingVoiceSelect.replaceChildren();
    (provider?.voices || []).forEach((voice) => {
      const option = document.createElement('option');
      option.value = voice.id;
      option.textContent = `${voice.label}${voice.type === 'personal' ? ' · yours' : ''}${voice.locale ? ` · ${voice.locale}` : ''}`;
      housekeepingVoiceSelect.append(option);
    });
    const requested = (provider?.voices || []).some((voice) => voice.id === selectedVoiceId)
      ? selectedVoiceId
      : provider?.voices?.[0]?.id || '';
    housekeepingVoiceSelect.value = requested;
    housekeepingVoiceSelect.disabled = !provider?.configured || !provider?.voices?.length;
    syncVoiceControls();
  }

  function renderVoiceProviders(selectedProvider = '') {
    if (!housekeepingVoiceProvider) return;
    housekeepingVoiceProvider.replaceChildren();
    Object.values(voiceCatalog).forEach((provider) => {
      const option = document.createElement('option');
      option.value = provider.id;
      option.textContent = `${provider.label}${provider.configured && provider.voices?.length ? '' : ' · unavailable'}`;
      option.disabled = !provider.configured || !provider.voices?.length;
      housekeepingVoiceProvider.append(option);
    });
    const available = Object.values(voiceCatalog).filter((provider) => provider.configured && provider.voices?.length);
    const providerId = available.some((provider) => provider.id === selectedProvider)
      ? selectedProvider
      : available[0]?.id || '';
    housekeepingVoiceProvider.value = providerId;
    housekeepingVoiceProvider.disabled = !available.length;
    const preferredVoice = voiceRoute?.provider === providerId ? voiceRoute.voice_id : '';
    renderVoiceOptions(providerId, preferredVoice);
  }

  async function speakText(button, text, player, routeOverride = null) {
    const route = routeOverride || voiceRoute;
    if (!route || !button || !player) return;
    if (activeVoiceButton === button && activeAudio === player && button.dataset.voiceReady === 'true') {
      player.hidden = !player.hidden;
      button.textContent = player.hidden ? 'Show player' : 'Hide player';
      return;
    }

    const inputText = speechText(text);
    if (!inputText) return;
    stopSpeech();
    button.disabled = true;
    button.textContent = 'Preparing…';
    setNote('Warming the voice passage…');
    try {
      const response = await voicePassage({
        method: 'POST',
        body: {
          input: inputText,
          provider: route.provider,
          model: route.model,
          voice_id: route.voice_id,
        },
      });
      if (!response.ok) throw new Error(await readError(response));
      const blob = await response.blob();
      if (!blob.size) throw new Error('The voice passage returned no audio.');
      const readingLabel = `${route.voice_label} · ${voiceProvider(route.provider)?.label || route.provider}`;

      activeVoiceUrl = URL.createObjectURL(blob);
      activeAudio = player;
      activeVoiceButton = button;
      activeAudio.onplay = () => {
        button.classList.add('is-playing');
        button.setAttribute('aria-pressed', 'true');
        setNote(`${readingLabel} is reading.`);
      };
      activeAudio.onpause = () => {
        button.classList.remove('is-playing');
        button.setAttribute('aria-pressed', 'false');
      };
      activeAudio.onended = () => {
        button.classList.remove('is-playing');
        button.setAttribute('aria-pressed', 'false');
        setNote(`${readingLabel} finished reading.`);
      };
      activeAudio.onerror = () => {
        const message = mediaErrorMessage(activeAudio);
        stopSpeech();
        setNote(message, true);
      };
      activeAudio.src = activeVoiceUrl;
      activeAudio.hidden = false;
      activeAudio.load();
      button.dataset.voiceReady = 'true';
      button.disabled = false;
      button.textContent = 'Hide player';
      setNote('The audio is ready. Press Play on the voice control.');
    } catch (error) {
      stopSpeech();
      resetVoiceButton(button);
      setNote(error.message || 'The voice passage failed to open.', true);
    }
  }

  function refreshVoiceButtons() {
    document.querySelectorAll('.keep-voice-button').forEach((button) => {
      if (button !== activeVoiceButton) resetVoiceButton(button);
    });
  }

  function setVoiceStatus(status = null) {
    voiceCatalog = Object.fromEntries((status?.providers || []).map((provider) => [provider.id, provider]));
    voicePreference = status?.preference || null;
    voiceRoute = status?.active || null;
    voiceReady = Boolean(status?.configured && voiceRoute);
    voiceLabel = voiceRoute?.voice_label || 'Dominic’s voice';
    renderVoiceProviders(voiceRoute?.provider || '');
    if (housekeepingVoiceState) {
      housekeepingVoiceState.className = `setting-state ${voiceReady ? 'local' : 'waiting'}`;
      const available = Object.values(voiceCatalog).filter((provider) => provider.configured && provider.voices?.length).length;
      housekeepingVoiceState.textContent = voiceReady ? `${available} passage${available === 1 ? '' : 's'} open` : 'Not connected';
    }
    if (housekeepingVoiceDetail) {
      housekeepingVoiceDetail.textContent = voiceReady
        ? `${status?.preference ? 'Pinned voice' : 'Current voice'}: ${voiceLabel} · ${voiceProvider(voiceRoute.provider)?.label || voiceRoute.provider}`
        : 'No usable voice route is connected';
    }
    if (housekeepingVoiceMessage) {
      const speechify = voiceProvider('speechify');
      housekeepingVoiceMessage.textContent = speechify?.error ? `Speechify: ${speechify.error}` : '';
    }
    syncVoiceControls();
    refreshVoiceButtons();
  }

  function createMessage(role, text = '', streaming = false) {
    transcript.querySelector('.keep-chat-empty')?.remove();
    const article = document.createElement('article');
    article.className = `keep-chat-message ${role}${streaming ? ' is-streaming' : ''}`;

    const speaker = document.createElement('span');
    speaker.className = 'keep-chat-speaker';
    speaker.setAttribute('aria-hidden', 'true');
    speaker.textContent = role === 'lou' ? '◌' : '⌁';

    const body = document.createElement('div');
    body.className = 'keep-chat-message-body';
    const name = document.createElement('strong');
    name.textContent = role === 'lou' ? 'Lou' : 'Dominic';
    const copy = document.createElement('p');
    copy.textContent = text;
    body.append(name, copy);
    let speakButton = null;
    let voicePlayer = null;
    if (role === 'dominic') {
      const actions = document.createElement('div');
      actions.className = 'keep-chat-message-actions';
      speakButton = document.createElement('button');
      speakButton.className = 'keep-voice-button';
      speakButton.type = 'button';
      speakButton.textContent = 'Read aloud';
      speakButton.setAttribute('aria-label', 'Read Dominic’s reply aloud');
      speakButton.setAttribute('aria-pressed', 'false');
      speakButton.disabled = streaming || !voiceReady;
      voicePlayer = document.createElement('audio');
      voicePlayer.className = 'keep-voice-player';
      voicePlayer.controls = true;
      voicePlayer.preload = 'metadata';
      voicePlayer.hidden = true;
      voicePlayer.setAttribute('playsinline', '');
      voicePlayer.setAttribute('aria-label', 'Dominic read-aloud player');
      speakButton.addEventListener('click', () => speakText(speakButton, copy.textContent, voicePlayer));
      actions.append(speakButton, voicePlayer);
      body.append(actions);
    }
    article.append(speaker, body);
    transcript.append(article);
    transcript.scrollTop = transcript.scrollHeight;
    return { article, copy, speakButton, voicePlayer };
  }

  function render() {
    stopSpeech();
    transcript.replaceChildren();
    if (!state.messages.length) {
      if (emptyTemplate) transcript.append(emptyTemplate.cloneNode(true));
      return;
    }
    state.messages.forEach((message) => createMessage(message.role, message.text));
  }

  function setBusy(value) {
    sending = value;
    input.disabled = value || !connected;
    send.disabled = value || !connected;
    send.textContent = value ? 'Listening…' : 'Send';
    if (renameButton) renameButton.disabled = value || !state.persistent || !activeRoom;
    if (routeButton) routeButton.disabled = value || !state.persistent || !activeRoom || !providerStatusReady;
  }

  function setNote(message, isError = false) {
    note.textContent = message;
    note.classList.toggle('error', isError);
  }

  async function readError(response) {
    const raw = await response.text();
    try { return JSON.parse(raw)?.error || raw; } catch { return raw || `Request failed (${response.status})`; }
  }

  function coreVersions() {
    return Object.fromEntries((state.orientation?.documents || []).map((document) => [document.key, document.version]));
  }

  function roomFields() {
    return {
      provider: currentProvider,
      model: currentModel || providerCatalog[currentProvider]?.models?.[0]?.id || 'gpt-5.6-sol',
      runtime_instruction_id: state.runtime?.id || null,
      runtime_instruction_version: state.runtime?.version || null,
      core_document_versions: coreVersions(),
      last_oriented_at: state.orientation?.orientedAt || null,
      last_message_at: state.messages.at(-1)?.createdAt || null,
    };
  }

  function messageRow(message, index) {
    const isLastAssistant = message.role === 'dominic' && index === state.messages.length - 1;
    return {
      id: message.id,
      room_id: state.conversationId,
      turn_id: message.turnId,
      role: message.role === 'lou' ? 'user' : 'assistant',
      speaker: message.role,
      content: message.text,
      status: 'complete',
      provider: message.role === 'dominic' ? currentProvider : null,
      model: message.role === 'dominic' ? (currentModel || 'gpt-5.6-sol') : null,
      provider_response_id: message.providerResponseId || (isLastAssistant ? state.previousResponseId || null : null),
      provenance: state.persistent
        ? { surface: 'keep', passage: 'supabase-edge' }
        : { surface: 'keep', imported: true },
      created_at: message.createdAt,
    };
  }

  async function upsertMessages(messages) {
    if (!messages.length) return;
    const rows = messages.map((message) => messageRow(message, state.messages.indexOf(message)));
    await rest('keep_messages', {
      method: 'POST', query: { on_conflict: 'id' }, body: rows,
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
  }

  async function saveRoomState() {
    await rest('keep_room_state', {
      method: 'POST', query: { on_conflict: 'room_id' },
      body: {
        room_id: state.conversationId,
        previous_provider_response_id: state.previousResponseId || null,
        working_state: {
          runtime_version: state.runtime?.version || null,
          oriented_at: state.orientation?.orientedAt || null,
        },
        provider_state: { provider: currentProvider, model: currentModel || 'gpt-5.6-sol' },
      },
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
  }

  async function patchRoom() {
    await rest('keep_rooms', {
      method: 'PATCH', query: { id: `eq.${state.conversationId}` }, body: roomFields(),
      prefer: 'return=minimal',
    });
  }

  async function fetchRoom(id) {
    const rows = await rest('keep_rooms', { query: { select: '*', id: `eq.${id}`, limit: '1' } });
    return rows?.[0] || null;
  }

  async function fetchRecentRoom() {
    const rows = await rest('keep_rooms', {
      query: { select: '*', status: 'eq.active', order: 'last_message_at.desc.nullslast,updated_at.desc', limit: '1' },
    });
    return rows?.[0] || null;
  }

  async function fetchRoomMessages(roomId) {
    return rest('keep_messages', {
      query: { select: '*', room_id: `eq.${roomId}`, order: 'ordinal.asc' },
    });
  }

  async function fetchRoomState(roomId) {
    const rows = await rest('keep_room_state', {
      query: { select: '*', room_id: `eq.${roomId}`, limit: '1' },
    });
    return rows?.[0] || null;
  }

  function adoptRemoteMessages(rows) {
    state.messages = (rows || []).map((row) => ({
      id: row.id,
      turnId: row.turn_id,
      role: row.speaker === 'lou' ? 'lou' : 'dominic',
      text: row.content,
      createdAt: row.created_at,
      providerResponseId: row.provider_response_id || '',
    }));
  }

  async function createRoom(title = null, roomKindValue = 'normal') {
    const legacyId = state.conversationId && !isUuid(state.conversationId) ? state.conversationId : '';
    const hadLocalTranscript = state.messages.length > 0;
    const rows = await rest('keep_rooms', {
      method: 'POST',
      body: {
        ...roomFields(),
        title: title || (hadLocalTranscript ? 'The First Live Keep Room' : 'New room'),
        room_kind: roomKindValue,
        imported_from: hadLocalTranscript ? `localStorage:${STORAGE_KEY}` : null,
        metadata: legacyId ? { legacy_conversation_id: legacyId } : {},
      },
      prefer: 'return=representation',
    });
    const room = rows?.[0];
    if (!room?.id) throw new Error('The Keep created a room but did not receive its key.');
    state.conversationId = room.id;
    saveState();
    if (state.messages.length) await upsertMessages(state.messages);
    await saveRoomState();
    await patchRoom();
    state.persistent = true;
    applyRoomChrome(room);
    saveState();
    updateRuntimeChrome();
    await refreshRooms();
    return room;
  }

  async function hydrateRoom(room) {
    const switchingRooms = state.conversationId !== room.id;
    if (switchingRooms) {
      state = freshState();
      state.runtime = room.runtime_instruction_version ? {
        id: room.runtime_instruction_id,
        title: 'Dominic Runtime Instructions',
        version: room.runtime_instruction_version,
      } : null;
      const versionOrder = { continuity: 1, soul: 2, reference: 3, threshold: 4 };
      const documents = Object.entries(room.core_document_versions || {}).map(([key, version]) => ({
        key, version, order: versionOrder[key] || 99,
      })).sort((a, b) => a.order - b.order);
      state.orientation = documents.length ? {
        orientedAt: room.last_oriented_at,
        asOf: room.last_oriented_at ? String(room.last_oriented_at).slice(0, 10) : 'saved snapshot',
        documents,
      } : null;
    }
    state.conversationId = room.id;
    const [messages, roomState] = await Promise.all([
      fetchRoomMessages(room.id),
      fetchRoomState(room.id),
    ]);
    adoptRemoteMessages(messages || []);
    state.previousResponseId = roomState?.previous_provider_response_id
      || state.messages.at(-1)?.providerResponseId
      || state.previousResponseId;
    state.persistent = true;
    applyRoomChrome(room);
    saveState();
    render();
    updateRuntimeChrome();
    renderRoomList();
  }

  async function switchRoom(roomId) {
    if (sending || roomId === state.conversationId) return;
    const room = rooms.find((item) => item.id === roomId) || await fetchRoom(roomId);
    if (!room) return;
    setBusy(true);
    setNote('Opening the room…');
    try {
      await hydrateRoom(room);
      persistenceReady = Promise.resolve(true);
    } catch (error) {
      setNote(error.message || 'That room would not open.', true);
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  async function ensurePersistentRoom() {
    if (!readSession()?.access_token) {
      state.persistent = false;
      saveState();
      setNote('Sign into Cloudbrain to carry this room beyond this browser.', true);
      return false;
    }

    try {
      if (isUuid(state.conversationId)) {
        const room = await fetchRoom(state.conversationId);
        if (room) {
          await hydrateRoom(room);
          await refreshRooms();
          return true;
        }
      }

      if (state.messages.length) {
        await createRoom('The First Live Keep Room');
        setNote('The First Live Keep Room is now saved beyond this browser.');
        return true;
      }

      const recent = await fetchRecentRoom();
      if (recent) await hydrateRoom(recent);
      else await createRoom();
      await refreshRooms();
      return true;
    } catch (error) {
      state.persistent = false;
      saveState();
      setNote(`This room is still local: ${error.message}`, true);
      return false;
    }
  }

  async function streamReply(response, target) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let reply = '';
    let responseId = '';
    let assistantMessageId = '';

    const handleBlock = (block) => {
      const data = block.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
      if (!data || data === '[DONE]') return;
      let event;
      try { event = JSON.parse(data); } catch { return; }
      if (event.type === 'keep.runtime' && event.runtime) {
        state.runtime = event.runtime;
        saveState();
        updateRuntimeChrome();
      }
      if (event.type === 'keep.orientation' && event.orientation) {
        state.orientation = event.orientation;
        saveState();
        updateRuntimeChrome();
      }
      if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
        reply += event.delta;
        target.copy.textContent = reply;
        transcript.scrollTop = transcript.scrollHeight;
      }
      if (event.type === 'response.completed') responseId = event.response?.id || responseId;
      if (event.type === 'keep.persisted') {
        assistantMessageId = event.messageId || assistantMessageId;
        responseId = event.responseId || responseId;
      }
      if (event.type === 'error') throw new Error(event.message || 'Provider stream error');
    };

    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done }).replace(/\r\n/g, '\n');
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) handleBlock(block);
      if (done) break;
    }
    if (buffer.trim()) handleBlock(buffer);
    return { reply, responseId, assistantMessageId };
  }

  async function sendMessage(message) {
    const turnId = crypto.randomUUID();
    const louMessage = {
      id: crypto.randomUUID(), turnId, role: 'lou', text: message,
      createdAt: new Date().toISOString(), providerResponseId: '',
    };
    state.messages.push(louMessage);
    createMessage('lou', message);
    saveState();
    setBusy(true);
    setNote('Saving the turn into the room…');

    let target = null;
    try {
      const durable = await persistenceReady;
      if (!durable && !await ensurePersistentRoom()) throw new Error('The durable room is not available yet.');
      await upsertMessages([louMessage]);
      await patchRoom();

      target = createMessage('dominic', '', true);
      setNote('The thread is moving through the Keep…');
      const response = await passage({
        method: 'POST',
        body: {
          message,
          room_id: state.conversationId,
          user_message_id: louMessage.id,
          turn_id: turnId,
          created_at: louMessage.createdAt,
        },
      });
      if (!response.ok || !response.body) throw new Error(await readError(response));
      const { reply, responseId, assistantMessageId } = await streamReply(response, target);
      if (!reply) throw new Error('The response completed without any text.');
      if (!assistantMessageId) throw new Error('The reply arrived without its durable message key.');
      target.article.classList.remove('is-streaming');
      if (target.speakButton) target.speakButton.disabled = !voiceReady;
      const dominicMessage = {
        id: assistantMessageId, turnId, role: 'dominic', text: reply,
        createdAt: new Date().toISOString(), providerResponseId: responseId,
      };
      state.messages.push(dominicMessage);
      state.previousResponseId = responseId || state.previousResponseId;
      saveState();
      await upsertMessages([dominicMessage]);
      await Promise.all([saveRoomState(), patchRoom()]);
      await refreshRooms();
      updateRuntimeChrome();
    } catch (error) {
      target?.article.remove();
      setNote(error.message || 'The passage failed to open.', true);
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  function modelOptionLabel(model) {
    const name = model.name && model.name !== model.id ? `${model.name} · ${model.id}` : model.id;
    const detail = [model.free ? 'free' : '', model.context ? `${Math.round(model.context / 1000)}k context` : ''].filter(Boolean).join(' · ');
    return detail ? `${name} — ${detail}` : name;
  }

  function isHostPinned(provider, model) {
    return pinnedHosts.some((host) => host.provider === provider && host.model === model);
  }

  function updateHostPinControl(providerId, modelId) {
    if (!hostPinButton) return;
    const pinned = Boolean(modelId && isHostPinned(providerId, modelId));
    hostPinButton.disabled = !modelId;
    hostPinButton.setAttribute('aria-pressed', String(pinned));
    hostPinButton.textContent = pinned ? '★ Pinned — unpin' : '☆ Pin this host';
    hostPinButton.classList.toggle('is-pinned', pinned);
    if (hostPinState) hostPinState.textContent = pinned ? 'Pinned host' : 'Host shelf';
  }

  function appendModelGroup(label, models, pinned = false) {
    if (!models.length) return;
    const group = document.createElement('optgroup');
    group.label = label;
    models.forEach((model) => {
      const option = document.createElement('option');
      option.value = model.id;
      option.textContent = `${pinned ? '★ ' : ''}${modelOptionLabel(model)}`;
      group.append(option);
    });
    modelSelect.append(group);
  }

  function renderModelOptions(providerId, selectedModel = '') {
    if (!modelSelect) return;
    const route = providerCatalog[providerId];
    const models = [...(route?.models || [])];
    if (selectedModel && !models.some((model) => model.id === selectedModel)) {
      models.push({ id: selectedModel, name: selectedModel });
    }
    pinnedHosts
      .filter((host) => host.provider === providerId && !models.some((model) => model.id === host.model))
      .forEach((host) => models.push({ id: host.model, name: host.model }));
    models.sort((left, right) => String(left.name || left.id).localeCompare(
      String(right.name || right.id),
      'en',
      { sensitivity: 'base', numeric: true },
    ));
    modelSelect.replaceChildren();
    if (!models.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = route?.configured ? 'No models returned' : 'Provider key needed';
      modelSelect.append(option);
    } else {
      const pinned = models.filter((model) => isHostPinned(providerId, model.id));
      const catalogue = models.filter((model) => !isHostPinned(providerId, model.id));
      appendModelGroup('Pinned hosts', pinned, true);
      appendModelGroup(`All ${route?.label || 'provider'} hosts`, catalogue);
    }
    modelSelect.value = selectedModel && [...modelSelect.options].some((option) => option.value === selectedModel)
      ? selectedModel
      : models[0]?.id || '';
    modelSelect.disabled = !route?.configured || !models.length;
    updateHostPinControl(providerId, modelSelect.value);
    if (routeHint) {
      routeHint.textContent = route?.configured
        ? `${route.label} is connected. The selected route is saved to this room.`
        : `${route?.label || 'This provider'} needs its server-side key before it can carry a conversation.`;
    }
    if (routeSave) routeSave.disabled = !route?.configured || !modelSelect.value;
  }

  function syncRouteControls(providerId = currentProvider, selectedModel = currentModel) {
    if (!providerSelect || !modelSelect) return;
    const routes = Object.values(providerCatalog);
    providerSelect.replaceChildren();
    routes.forEach((route) => {
      const option = document.createElement('option');
      option.value = route.id;
      option.textContent = route.configured ? route.label : `${route.label} — key needed`;
      option.disabled = !route.configured && route.id !== providerId;
      providerSelect.append(option);
    });
    if (!routes.some((route) => route.id === providerId)) {
      const option = document.createElement('option');
      option.value = providerId;
      option.textContent = providerLabel(providerId);
      providerSelect.append(option);
    }
    providerSelect.value = providerId;
    renderModelOptions(providerId, selectedModel);
    if (routeButton) routeButton.textContent = currentModel ? `${providerLabel()} · ${currentModel}` : 'Choose route';
  }

  renameButton?.addEventListener('click', () => {
    if (!activeRoom || !state.persistent || !renameDialog || !renameInput) return;
    renameInput.value = activeRoom.title || '';
    if (renameMessage) renameMessage.textContent = '';
    renameDialog.showModal();
    renameInput.focus();
    renameInput.select();
  });

  renameCancel?.addEventListener('click', () => renameDialog?.close());
  renameForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeRoom || !state.persistent || !renameInput) return;
    const title = renameInput.value.trim().replace(/\s+/g, ' ');
    if (!title) {
      if (renameMessage) renameMessage.textContent = 'The room needs a name.';
      return;
    }
    const submit = renameForm.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      const rows = await rest('keep_rooms', {
        method: 'PATCH', query: { id: `eq.${activeRoom.id}` }, body: { title },
        prefer: 'return=representation',
      });
      const renamed = rows?.[0] || { ...activeRoom, title };
      rooms = rooms.map((room) => room.id === renamed.id ? { ...room, ...renamed } : room);
      applyRoomChrome(renamed);
      renderRoomList();
      renameDialog.close();
      setNote(`This room is now called “${title}”.`);
    } catch (error) {
      if (renameMessage) renameMessage.textContent = error.message || 'The room name could not be saved.';
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  routeButton?.addEventListener('click', () => {
    if (!activeRoom || !state.persistent || !routeDialog) return;
    if (routeMessage) routeMessage.textContent = '';
    syncRouteControls();
    routeDialog.showModal();
  });

  routeCancel?.addEventListener('click', () => routeDialog?.close());
  providerSelect?.addEventListener('change', () => {
    const route = providerCatalog[providerSelect.value];
    const pinned = pinnedHosts.find((host) => host.provider === providerSelect.value);
    renderModelOptions(providerSelect.value, pinned?.model || route?.models?.[0]?.id || '');
  });
  modelSelect?.addEventListener('change', () => {
    updateHostPinControl(providerSelect?.value || currentProvider, modelSelect.value);
  });

  hostPinButton?.addEventListener('click', async () => {
    const provider = providerSelect?.value;
    const model = modelSelect?.value;
    if (!provider || !model) return;
    const pinned = isHostPinned(provider, model);
    hostPinButton.disabled = true;
    if (routeMessage) routeMessage.textContent = '';
    try {
      if (pinned) {
        await rest('keep_host_pins', {
          method: 'DELETE', query: { provider: `eq.${provider}`, model: `eq.${model}` },
          prefer: 'return=minimal',
        });
      } else {
        await rest('keep_host_pins', {
          method: 'POST', body: { provider, model }, prefer: 'return=minimal',
        });
      }
      await loadPinnedHosts();
      renderModelOptions(provider, model);
      if (routeMessage) routeMessage.textContent = pinned
        ? `${providerLabel(provider)} · ${model} left the pinned shelf.`
        : `${providerLabel(provider)} · ${model} is pinned to the top.`;
    } catch (error) {
      if (routeMessage) routeMessage.textContent = error.message || 'The host shelf could not be updated.';
      updateHostPinControl(provider, model);
    }
  });

  routeForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeRoom || !state.persistent || !providerSelect || !modelSelect) return;
    const provider = providerSelect.value;
    const model = modelSelect.value;
    const route = providerCatalog[provider];
    if (!route?.configured || !model) {
      if (routeMessage) routeMessage.textContent = `${route?.label || 'That provider'} is not connected yet.`;
      return;
    }
    if (provider === currentProvider && model === currentModel) {
      routeDialog.close();
      return;
    }
    if (routeSave) routeSave.disabled = true;
    try {
      const rows = await rest('keep_rooms', {
        method: 'PATCH', query: { id: `eq.${activeRoom.id}` }, body: { provider, model },
        prefer: 'return=representation',
      });
      await rest('keep_room_state', {
        method: 'PATCH', query: { room_id: `eq.${activeRoom.id}` },
        body: { previous_provider_response_id: null, provider_state: { provider, model, passage: 'supabase-edge' } },
        prefer: 'return=minimal',
      });
      state.previousResponseId = '';
      currentProvider = provider;
      currentModel = model;
      const changed = rows?.[0] || { ...activeRoom, provider, model };
      rooms = rooms.map((room) => room.id === changed.id ? { ...room, ...changed } : room);
      applyRoomChrome(changed);
      saveState();
      renderRoomList();
      routeDialog.close();
      setNote(`${providerLabel()} · ${model} is now carrying this room. The transcript stays intact.`);
    } catch (error) {
      if (routeMessage) routeMessage.textContent = error.message || 'The provider route could not be saved.';
    } finally {
      if (routeSave) routeSave.disabled = false;
    }
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || sending || !connected) return;
    input.value = '';
    sendMessage(message);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  async function startRoom(roomKindValue) {
    if (sending) return;
    const previousState = state;
    const previousRoom = activeRoom;
    setBusy(true);
    try {
      state = freshState();
      await createRoom(roomKindValue === 'host_test' ? 'New host test' : 'New room', roomKindValue);
      render();
      updateRuntimeChrome();
      setNote(roomKindValue === 'host_test'
        ? 'A host-test room is ready. Its contents will not be treated as ordinary memory evidence.'
        : 'A new durable room is ready. The first message will orient it.');
    } catch (error) {
      state = previousState;
      applyRoomChrome(previousRoom);
      render();
      setNote(error.message || 'The new room could not be opened.', true);
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  newButton?.addEventListener('click', () => startRoom('normal'));
  newHostTestButton?.addEventListener('click', () => startRoom('host_test'));
  housekeepingVoiceProvider?.addEventListener('change', () => {
    stopSpeech();
    if (housekeepingVoiceMessage) housekeepingVoiceMessage.textContent = '';
    renderVoiceOptions(housekeepingVoiceProvider.value);
  });
  housekeepingVoiceSelect?.addEventListener('change', () => {
    stopSpeech();
    if (housekeepingVoiceMessage) housekeepingVoiceMessage.textContent = '';
    syncVoiceControls();
  });
  housekeepingVoiceSave?.addEventListener('click', async () => {
    const route = selectedVoiceRoute();
    const ownerId = readSession()?.user?.id;
    if (!route || !ownerId) return;
    housekeepingVoiceSave.disabled = true;
    if (housekeepingVoiceMessage) housekeepingVoiceMessage.textContent = 'Pinning this voice across the Keep…';
    try {
      const rows = await rest('keep_voice_preferences', {
        method: 'POST',
        query: { on_conflict: 'owner_id' },
        body: { owner_id: ownerId, ...route, updated_at: new Date().toISOString() },
        prefer: 'resolution=merge-duplicates,return=representation',
      });
      voiceRoute = rows?.[0] || route;
      voicePreference = voiceRoute;
      voiceReady = true;
      voiceLabel = voiceRoute.voice_label;
      if (housekeepingVoiceDetail) {
        housekeepingVoiceDetail.textContent = `Pinned voice: ${voiceLabel} · ${voiceProvider(voiceRoute.provider)?.label || voiceRoute.provider}`;
      }
      if (housekeepingVoiceMessage) housekeepingVoiceMessage.textContent = `${voiceLabel} will now follow the Keep between devices.`;
      syncVoiceControls();
      refreshVoiceButtons();
    } catch (error) {
      if (housekeepingVoiceMessage) housekeepingVoiceMessage.textContent = error.message || 'The voice choice could not be saved.';
      syncVoiceControls();
    }
  });
  housekeepingVoiceTest?.addEventListener('click', () => speakText(
    housekeepingVoiceTest,
    'Lou, the voice passage is open. Blue hour at the Keep, rain against the windows, and absolutely no bored American narrating the cupboards.',
    housekeepingVoicePlayer,
    selectedVoiceRoute(),
  ));

  loadState();
  saveState();
  render();
  persistenceReady = ensurePersistentRoom();
  persistenceReady.then((ready) => ready && loadPinnedHosts()).catch(() => {});
  passage()
    .then((response) => response.ok ? response.json() : Promise.reject(new Error('Status unavailable')))
    .then((status) => setProviderCatalog(status))
    .catch(() => {
      providerStatusReady = true;
      providerCatalog = {};
      updateConnectionForRoute();
    });
  voicePassage()
    .then((response) => response.ok ? response.json() : Promise.reject(new Error('Voice status unavailable')))
    .then((status) => setVoiceStatus(status))
    .catch(() => setVoiceStatus(null));
})();
