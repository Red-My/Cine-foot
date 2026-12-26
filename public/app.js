const state = {
  user: null,
  catalog: [],
  rooms: [],
  publicRooms: [],
  ads: { match: [], film: [] },
  filter: 'all',
  livesFilter: 'all',
  livesQuery: '',
  pendingPrivateRoomId: null,
  activeRoom: null,
  ws: null,
  speaking: false,
  animFrame: null,
  screenStream: null,
  peers: new Map()
};

function normText(str) {
  return String(str || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const ICE_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 3400);
}

function getMaxVideoSlots() {
  return window.innerWidth < 768 ? 4 : 28;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

async function ensureUser() {
  if (state.user) return state.user;
  const saved = localStorage.getItem('cs_user');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed)
      });
      if (res.ok) {
        const data = await res.json();
        state.user = data.user;
        updateAccountButton();
        return state.user;
      }
    } catch {}
  }
  let pseudo = '';
  while (!pseudo) {
    pseudo = (window.prompt('Choisis ton Pseudo ★ (il sera visible dans les rooms) :', '') || '').trim().slice(0, 40);
  }
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: pseudo,
      email: `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@cine-supporteurs.app`,
      platforms: []
    })
  });
  const data = await res.json();
  state.user = data.user;
  localStorage.setItem('cs_user', JSON.stringify(state.user));
  updateAccountButton();
  return state.user;
}

function updateAccountButton() {
  $('btn-open-account').textContent = state.user && state.user.name ? `${state.user.name} ★` : 'Mon Pseudo ★';
}

async function loadBootstrap() {
  const res = await fetch('/api/bootstrap');
  const data = await res.json();
  state.catalog = data.catalog;
  state.rooms = Array.isArray(data.rooms) ? data.rooms : (data.publicRooms || []);
  state.publicRooms = data.publicRooms || [];
  state.ads = data.ads;
  renderCatalog();
  renderPublicRooms();
  renderAdBanner($('home-ad-banner'), state.ads.match[0] || state.ads.film[0]);
  populateCreateSelect();
}

function populateCreateSelect() {
  const inp = $('create-content');
  if (inp) inp.value = '';
}

function renderCatalog() {
  const grid = $('catalog-grid');
  grid.innerHTML = '';
  const items = state.catalog.filter((c) => state.filter === 'all' || c.type === state.filter);
  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <div>
        <div class="card-meta">
          <span class="badge badge-platform">${item.type === 'match' ? '⚽ Match' : '🎬 Film'}</span>
          <span>${item.category}</span>
        </div>
        <h3>${item.title}</h3>
        <p>${item.summary}</p>
      </div>
      <button class="btn btn-primary btn-sm" data-create-for="${item.id}">Créer une room pour ce ${item.type === 'match' ? 'match' : 'film'}</button>
    `;
    card.querySelector('button').addEventListener('click', () => {
      state.selectedCatalogId = item.id;
      state.selectedCatalogTitle = item.title;
      $('create-content').value = item.title;
      $('create-name').value = `Salon ${item.title.split('—')[0].trim()}`;
      $('create-error').classList.add('hidden');
      $('modal-create-room').showModal();
    });
    grid.appendChild(card);
  }
}

function formatWebAgeBadge(rule) {
  if (rule === '18+') return '<span class="badge" style="background:rgba(239,68,68,0.22);color:#fca5a5;border:1px solid rgba(239,68,68,0.5);">🔞 +18</span>';
  if (rule === '-18') return '<span class="badge" style="background:rgba(56,189,248,0.2);color:#7dd3fc;border:1px solid rgba(56,189,248,0.45);">🧒 -18</span>';
  return '<span class="badge">🌍 Tous âges</span>';
}

let pendingWebAgeRetry = null;

function openWebAgeModal(ageRestriction, roomName, retryFn) {
  pendingWebAgeRetry = typeof retryFn === 'function' ? retryFn : null;
  const dlg = $('modal-age-verify');
  if (!dlg) return;
  $('web-age-title').textContent = ageRestriction === '18+' ? '🔞 Vérification +18 ans' : '🧒 Vérification -18 ans';
  $('web-age-sub').textContent = ageRestriction === '18+'
    ? `La room « ${roomName || 'Live'} » est réservée aux personnes de 18 ans et plus (+18). Indiquez votre âge :`
    : `La room « ${roomName || 'Live'} » est réservée aux moins de 18 ans (-18). Indiquez votre âge :`;
  $('web-age-input').value = state.user && state.user.age != null ? String(state.user.age) : '';
  $('web-age-error').classList.add('hidden');
  dlg.showModal();
}

function renderPublicRooms() {
  const grid = $('public-rooms-grid');
  grid.innerHTML = '';
  const q = normText(state.livesQuery);
  const list = state.rooms.filter((r) => {
    const rule = r.ageRestriction || 'all';
    if (state.livesFilter === 'public' && r.visibility === 'private') return false;
    if (state.livesFilter === 'private' && r.visibility !== 'private') return false;
    if (state.livesFilter === '18+' && rule !== '18+') return false;
    if (state.livesFilter === '-18' && rule !== '-18') return false;
    if (q) {
      const ageKw = rule === '18+' ? '+18 18+ majeur adulte' : rule === '-18' ? '-18 mineur jeune' : 'tous ages';
      const hay = normText(`${r.name} ${r.contentTitle || ''} ${r.adminName} ${r.adminPlatform || ''} ${ageKw} ${r.content ? r.content.title : ''}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (!list.length) {
    grid.innerHTML = q
      ? `<p class="hint">Aucun Live ouvert trouvé pour « ${escapeHtml(state.livesQuery.trim())} ».</p>`
      : '<p class="hint">Aucun Live actif dans cette catégorie pour le moment. Créez le premier !</p>';
    return;
  }
  for (const room of list) {
    const isPriv = room.visibility === 'private';
    const topicBadge = room.adminPlatform
      ? `<span class="badge badge-platform">${escapeHtml(room.adminPlatform)}</span>`
      : (room.contentTitle ? `<span class="badge badge-platform">${escapeHtml(room.contentTitle)}</span>` : '');
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <div>
        <div class="card-meta">
          <span class="badge">${isPriv ? '🔒 Privé (Code requis)' : '🌐 Public (Libre)'}</span>
          ${formatWebAgeBadge(room.ageRestriction)}
          ${topicBadge}
          ${room.screenSharing ? '<span class="badge">📺 Écran en direct</span>' : ''}
        </div>
        <h3>${escapeHtml(room.name)}</h3>
        <p>Admin : ${escapeHtml(room.adminName)} • ${room.participantsCount} spectateurs en direct</p>
      </div>
      <button class="btn ${isPriv ? 'btn-primary' : 'btn-outline'} btn-sm">${isPriv ? '🔑 Entrer avec code' : '▶ Regarder & Écrire'}</button>
    `;
    card.querySelector('button').addEventListener('click', () => {
      if (isPriv) openPrivateModal(room);
      else joinPublicRoom(room.id);
    });
    grid.appendChild(card);
  }
}

function renderAdBanner(el, ad) {
  if (!ad) return;
  el.innerHTML = `
    <div>
      <span class="badge">${ad.tag}</span>
      <strong style="margin-left:8px">${ad.sponsor}</strong> — ${ad.headline}
    </div>
    <button class="btn btn-outline btn-sm" type="button">${ad.cta}</button>
  `;
  el.querySelector('button').addEventListener('click', () => showToast(`Offre partenaire ${ad.sponsor} ouverte.`));
}

async function joinPublicRoom(roomId, inviteCode) {
  await ensureUser();
  const body = { userId: state.user.id, userAge: state.user.age };
  if (inviteCode) body.inviteCode = inviteCode;
  const res = await fetch(`/api/rooms/${roomId}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) {
    if (data.code === 'AGE_REQUIRED') {
      openWebAgeModal(data.ageRestriction, data.roomName, () => joinPublicRoom(roomId, inviteCode));
      return;
    }
    return showToast(data.error || 'Impossible de rejoindre le Live.');
  }
  enterRoom(data.room);
}

function enterRoom(room) {
  state.activeRoom = room;
  state.speaking = false;
  $('view-home').classList.add('hidden');
  $('view-room').classList.remove('hidden');
  connectRoomSocket(room.id);
  renderActiveRoom();
  startStageLoop();
}

let webHudTimer = null;
let webLiveTvActive = false;
let webActiveStreamKey = '';
let webActiveStreamMedia = null;

function postWebStreamMsg(payload) {
  const f = $('web-stream-frame');
  if (f && f.contentWindow && !f.classList.contains('hidden')) {
    try { f.contentWindow.postMessage(payload, '*'); } catch {}
  }
}

function buildWebEmbedUrl(sm) {
  if (!sm || !sm.embedUrl) return '';
  const t = sm.currentTime && sm.currentTime > 2 ? '&t=' + Math.floor(sm.currentTime) : '';
  return `/embed-player.html?kind=${encodeURIComponent(sm.kind || 'embed')}&src=${encodeURIComponent(sm.embedUrl)}${t}`;
}

function renderWebStream(sm, force) {
  webActiveStreamMedia = sm || null;
  const f = $('web-stream-frame');
  const frame = document.querySelector('.player-frame');
  if (!f || !frame) return;
  const screenActive = Boolean(state.screenStream) || !$('mobile-screen-img').classList.contains('hidden');
  if (!force && screenActive) return;

  if (sm && sm.embedUrl) {
    const key = (sm.kind || 'embed') + '|' + sm.embedUrl;
    f.classList.remove('hidden');
    $('stage-canvas').classList.add('hidden');
    $('screen-video').classList.add('hidden');
    $('mobile-screen-img').classList.add('hidden');
    frame.classList.add('stream-mode');
    $('live-pill').textContent = `● STREAM HD • ${(sm.title || 'LIVE').toUpperCase()}`;
    if (key !== webActiveStreamKey) {
      f.src = buildWebEmbedUrl(sm);
      webActiveStreamKey = key;
    }
    setWebLiveTv(true);
    setTimeout(() => {
      postWebStreamMsg({ type: 'fit', mode: webStageFitMode });
      postWebStreamMsg({ type: 'muted', muted: !webSoundEnabled });
    }, 350);
  } else {
    if (webActiveStreamKey || !f.classList.contains('hidden')) {
      f.src = 'about:blank';
      f.classList.add('hidden');
      webActiveStreamKey = '';
    }
    frame.classList.remove('stream-mode');
    if (!screenActive) {
      $('stage-canvas').classList.remove('hidden');
      $('live-pill').textContent = 'EN DIRECT • SYNC';
      setWebLiveTv(false);
    }
  }
}

function setWebLiveTv(active) {
  const frame = document.querySelector('.player-frame');
  const next = Boolean(active);
  const turnedOn = next && !webLiveTvActive;
  webLiveTvActive = next;
  if (webHudTimer) { clearTimeout(webHudTimer); webHudTimer = null; }
  if (!frame) return;
  frame.classList.toggle('live-tv', next);
  if (!next) {
    frame.classList.remove('hud-hidden');
  } else if (turnedOn) {
    frame.classList.remove('hud-hidden');
    webHudTimer = setTimeout(() => {
      if (webLiveTvActive) frame.classList.add('hud-hidden');
    }, 2600);
  }
}

function pokeWebHud() {
  if (!webLiveTvActive) return;
  const frame = document.querySelector('.player-frame');
  if (!frame) return;
  frame.classList.remove('hud-hidden');
  if (webHudTimer) clearTimeout(webHudTimer);
  webHudTimer = setTimeout(() => {
    if (webLiveTvActive) frame.classList.add('hud-hidden');
  }, 3000);
}

function stopScreenShare(notify = true) {
  if (state.screenStream) {
    state.screenStream.getTracks().forEach((t) => t.stop());
    state.screenStream = null;
  }
  for (const pc of state.peers.values()) pc.close();
  state.peers.clear();
  const vid = $('screen-video');
  vid.srcObject = null;
  vid.style.aspectRatio = '';
  vid.classList.add('hidden');
  $('btn-share-screen').textContent = '📺 Partager l’écran';
  if (webActiveStreamMedia) {
    renderWebStream(webActiveStreamMedia, true);
  } else {
    $('stage-canvas').classList.remove('hidden');
    $('live-pill').textContent = 'EN DIRECT • SYNC';
    setWebLiveTv(false);
  }
  if (notify && state.ws && state.activeRoom && state.user) {
    state.ws.send(JSON.stringify({
      type: 'screen_share_state',
      roomId: state.activeRoom.id,
      userId: state.user.id,
      active: false
    }));
  }
}

function showSharedStream(stream, label) {
  const f = $('web-stream-frame');
  if (f) f.classList.add('hidden');
  const frame = document.querySelector('.player-frame');
  if (frame) frame.classList.remove('stream-mode');
  const vid = $('screen-video');
  vid.srcObject = stream;
  vid.classList.remove('hidden');
  $('stage-canvas').classList.add('hidden');
  $('live-pill').textContent = label || 'ÉCRAN PARTAGÉ • EN DIRECT';
  setWebLiveTv(true);
}

async function createOfferForPeer(targetUserId) {
  if (!state.screenStream || !state.ws || !state.activeRoom) return;
  const pc = new RTCPeerConnection(ICE_CONFIG);
  state.peers.set(targetUserId, pc);
  state.screenStream.getTracks().forEach((track) => pc.addTrack(track, state.screenStream));
  pc.onicecandidate = (ev) => {
    if (ev.candidate && state.ws) {
      state.ws.send(JSON.stringify({
        type: 'webrtc_ice',
        roomId: state.activeRoom.id,
        fromUserId: state.user.id,
        targetUserId,
        candidate: ev.candidate
      }));
    }
  };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  state.ws.send(JSON.stringify({
    type: 'webrtc_offer',
    roomId: state.activeRoom.id,
    fromUserId: state.user.id,
    targetUserId,
    sdp: offer
  }));
}

async function startScreenShare() {
  if (state.screenStream) {
    stopScreenShare(true);
    return;
  }
  if (!isWebRoomCreator()) {
    showToast('Seul le créateur de la room peut partager son écran.');
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    showToast('Le partage d’écran nécessite un navigateur compatible (Chrome, Edge, Firefox, Safari).');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    state.screenStream = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => stopScreenShare(true));
    showSharedStream(stream, `ÉCRAN PARTAGÉ PAR ${state.user.name.toUpperCase()}`);
    $('btn-share-screen').textContent = 'Arrêter le partage d’écran';
    if (state.ws && state.activeRoom) {
      state.ws.send(JSON.stringify({
        type: 'screen_share_state',
        roomId: state.activeRoom.id,
        userId: state.user.id,
        active: true
      }));
      for (const p of state.activeRoom.participants) {
        if (p.id !== state.user.id) {
          createOfferForPeer(p.id).catch(() => {});
        }
      }
    }
    showToast('Partage d’écran WebRTC démarré !');
  } catch (err) {
    showToast('Partage d’écran annulé ou refusé.');
  }
}

let browserWakeLock = null;

async function acquireBrowserWakeLock() {
  try {
    if (navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
      if (browserWakeLock) {
        try { await browserWakeLock.release(); } catch {}
        browserWakeLock = null;
      }
      browserWakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {}
}

async function releaseBrowserWakeLock() {
  try {
    if (browserWakeLock) {
      await browserWakeLock.release();
      browserWakeLock = null;
    }
  } catch {}
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.activeRoom) {
    acquireBrowserWakeLock();
  }
});

function leaveRoom(notice) {
  stopScreenShare(true);
  releaseBrowserWakeLock();
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  cancelAnimationFrame(state.animFrame);
  state.activeRoom = null;
  state.speaking = false;
  $('view-room').classList.add('hidden');
  $('view-home').classList.remove('hidden');
  loadBootstrap();
  if (notice) showToast(notice);
}

let webAudioCtx = null;
let webNextScreenAudioTime = 0;
let webNextVoiceTime = 0;
let webSoundEnabled = true;
let webWsKeepalive = null;
let webWsReconnect = null;
const webRemoteCamFrames = new Map();

function unlockWebAudio() {
  try {
    if (!webAudioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) webAudioCtx = new AC();
    }
    if (webAudioCtx && webAudioCtx.state === 'suspended') {
      webAudioCtx.resume().catch(() => {});
    }
  } catch {}
}

function playWebPcm16(bytes, isVoice) {
  if (!webSoundEnabled) return;
  unlockWebAudio();
  if (!webAudioCtx) return;
  try {
    const len = Math.floor(bytes.byteLength / 2);
    if (len <= 0) return;
    const now = webAudioCtx.currentTime;
    let nextT = isVoice ? webNextVoiceTime : webNextScreenAudioTime;
    if (nextT > now + 0.35) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const floatBuf = new Float32Array(len);
    for (let i = 0; i < len; i++) floatBuf[i] = view.getInt16(i * 2, true) / 32768.0;
    const ab = webAudioCtx.createBuffer(1, len, 16000);
    ab.getChannelData(0).set(floatBuf);
    const src = webAudioCtx.createBufferSource();
    src.buffer = ab;
    src.connect(webAudioCtx.destination);
    if (nextT < now + 0.015) nextT = now + 0.025;
    src.start(nextT);
    nextT += ab.duration;
    if (isVoice) webNextVoiceTime = nextT;
    else webNextScreenAudioTime = nextT;
  } catch {}
}

function connectRoomSocket(roomId) {
  acquireBrowserWakeLock();
  if (webWsKeepalive) { clearInterval(webWsKeepalive); webWsKeepalive = null; }
  if (webWsReconnect) { clearTimeout(webWsReconnect); webWsReconnect = null; }
  if (state.ws) { try { state.ws.onclose = null; state.ws.close(); } catch {} state.ws = null; }
  webNextScreenAudioTime = 0;
  webNextVoiceTime = 0;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.binaryType = 'arraybuffer';
  state.ws = ws;
  let lastWebBlobUrl = null;
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'subscribe', roomId, userId: state.user?.id }));
    webWsKeepalive = setInterval(() => {
      if (state.ws && state.ws.readyState === 1) {
        try { state.ws.send(JSON.stringify({ type: 'ping' })); } catch {}
      }
    }, 20000);
  });
  ws.addEventListener('close', () => {
    if (webWsKeepalive) { clearInterval(webWsKeepalive); webWsKeepalive = null; }
    if (state.activeRoom && state.activeRoom.id === roomId) {
      webWsReconnect = setTimeout(() => {
        if (state.activeRoom && state.activeRoom.id === roomId) connectRoomSocket(roomId);
      }, 2000);
    }
  });
  ws.addEventListener('message', async (ev) => {
    if (ev.data instanceof ArrayBuffer) {
      const u8 = new Uint8Array(ev.data);
      if (u8.length < 2) return;
      if (u8[0] === 0x02) {
        playWebPcm16(u8.subarray(1), false);
        return;
      }
      if (u8[0] === 0x03) {
        playWebPcm16(u8.subarray(1), true);
        return;
      }
      if (u8[0] === 0x04) {
        const idLen = u8[1];
        if (u8.length > 2 + idLen + 10) {
          const remoteUid = new TextDecoder().decode(u8.subarray(2, 2 + idLen));
          if (remoteUid && remoteUid !== state.user?.id) {
            const url = URL.createObjectURL(new Blob([u8.subarray(2 + idLen)], { type: 'image/jpeg' }));
            const prev = webRemoteCamFrames.get(remoteUid);
            webRemoteCamFrames.set(remoteUid, url);
            const img = document.getElementById('web-rcam-' + remoteUid);
            if (img) {
              img.src = url;
              img.classList.remove('hidden');
              if (prev) URL.revokeObjectURL(prev);
            } else {
              if (prev) URL.revokeObjectURL(prev);
              renderActiveRoom();
            }
          }
        }
        return;
      }
      let blob = null;
      if (u8[0] === 0x01) blob = new Blob([u8.subarray(1)], { type: 'image/jpeg' });
      else if (u8[0] === 0xFF && u8[1] === 0xD8) blob = new Blob([u8], { type: 'image/jpeg' });
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const loader = new Image();
      loader.onload = () => {
        const sf = $('web-stream-frame');
        if (sf) sf.classList.add('hidden');
        const pf = document.querySelector('.player-frame');
        if (pf) pf.classList.remove('stream-mode');
        const img = $('mobile-screen-img');
        img.src = url;
        const isPortraitShare = loader.naturalHeight > loader.naturalWidth;
        img.classList.toggle('portrait-web', isPortraitShare);
        img.style.aspectRatio = (!isPortraitShare && loader.naturalWidth > 0 && loader.naturalHeight > 0)
          ? (loader.naturalWidth + ' / ' + loader.naturalHeight)
          : '';
        img.classList.remove('hidden');
        $('stage-canvas').classList.add('hidden');
        $('screen-video').classList.add('hidden');
        $('live-pill').textContent = 'ÉCRAN MOBILE • EN DIRECT';
        setWebLiveTv(true);
        if (lastWebBlobUrl) URL.revokeObjectURL(lastWebBlobUrl);
        lastWebBlobUrl = url;
      };
      loader.onerror = () => URL.revokeObjectURL(url);
      loader.src = url;
      return;
    }
    const msg = JSON.parse(ev.data);
    if (msg.type === 'pong') return;
    if (msg.type === 'room_update' && msg.room) {
      state.activeRoom = msg.room;
      renderActiveRoom();
    } else if (msg.type === 'stream_media') {
      if (state.activeRoom) state.activeRoom.streamMedia = msg.streamMedia || null;
      renderWebStream(msg.streamMedia || null, false);
      showToast(msg.streamMedia ? `🎬 Streaming HD lancé : ${msg.streamMedia.title || msg.streamMedia.kind}` : '⏹️ Lien streaming arrêté.');
    } else if (msg.type === 'stream_sync') {
      if (msg.fromUserId && state.user && msg.fromUserId === state.user.id) return;
      postWebStreamMsg({ type: 'sync', playing: Boolean(msg.playing), currentTime: Number(msg.currentTime) || 0 });
    } else if (msg.type === 'mic_request') {
      if (isWebAdmin() && msg.userId !== state.user?.id) {
        showToast(`✋ ${msg.userName || 'Un participant'} demande la parole !`);
      }
    } else if (msg.type === 'mic_permission' && msg.targetUserId === state.user?.id) {
      if (msg.allowed) {
        showToast(`🎤 ${msg.actorName || 'Admin'} vous a autorisé à parler ! Cliquez sur Activer le Micro.`);
      } else {
        if (state.speaking) stopWebMic();
        showToast(`❌ ${msg.actorName || 'Admin'} a refusé / retiré l’accès au micro.`);
      }
      updateWebMicButton();
    } else if (msg.type === 'admin_mute') {
      const iAmAdmin = state.user && state.activeRoom && (state.activeRoom.adminId === state.user.id || (state.activeRoom.adminIds || []).includes(state.user.id));
      const targeted = msg.targetUserId === state.user?.id || (msg.targetUserId === '*' && !iAmAdmin);
      if (targeted && state.speaking) {
        stopWebMic();
        showToast(`🔇 Votre micro a été coupé par ${msg.actorName || 'l’administrateur'}.`);
      }
    } else if (msg.type === 'screen_frame') {
      const img = $('mobile-screen-img');
      if (!msg.active) {
        img.classList.add('hidden');
        img.removeAttribute('src');
        img.style.aspectRatio = '';
        if (!state.screenStream) {
          if (webActiveStreamMedia) {
            renderWebStream(webActiveStreamMedia, true);
          } else {
            $('stage-canvas').classList.remove('hidden');
            $('live-pill').textContent = 'EN DIRECT • SYNC';
            setWebLiveTv(false);
          }
        }
      } else if (msg.dataUrl) {
        const sf = $('web-stream-frame');
        if (sf) sf.classList.add('hidden');
        const pf = document.querySelector('.player-frame');
        if (pf) pf.classList.remove('stream-mode');
        img.src = msg.dataUrl;
        img.classList.remove('hidden');
        $('stage-canvas').classList.add('hidden');
        $('screen-video').classList.add('hidden');
        $('live-pill').textContent = `ÉCRAN MOBILE • ${(msg.sharerName || 'ADMIN').toUpperCase()}`;
        setWebLiveTv(true);
      }
    } else if (msg.type === 'screen_share_state') {
      if (!msg.active) {
        if (!state.screenStream) {
          const vid = $('screen-video');
          vid.srcObject = null;
          vid.classList.add('hidden');
          if (webActiveStreamMedia) {
            renderWebStream(webActiveStreamMedia, true);
          } else {
            $('stage-canvas').classList.remove('hidden');
            $('live-pill').textContent = 'EN DIRECT • SYNC';
            setWebLiveTv(false);
          }
        }
      } else if (msg.sharerId && state.user && msg.sharerId !== state.user.id) {
        ws.send(JSON.stringify({
          type: 'webrtc_request_offer',
          roomId,
          fromUserId: state.user.id,
          targetUserId: msg.sharerId
        }));
      }
    } else if (msg.type === 'webrtc_request_offer' && state.screenStream) {
      createOfferForPeer(msg.fromUserId).catch(() => {});
    } else if (msg.type === 'webrtc_offer' && state.user && msg.fromUserId !== state.user.id) {
      const pc = new RTCPeerConnection(ICE_CONFIG);
      state.peers.set(msg.fromUserId, pc);
      pc.ontrack = (e) => {
        if (e.streams && e.streams[0]) showSharedStream(e.streams[0], 'ÉCRAN PARTAGÉ • EN DIRECT');
      };
      pc.onicecandidate = (e) => {
        if (e.candidate && state.ws) {
          state.ws.send(JSON.stringify({
            type: 'webrtc_ice',
            roomId,
            fromUserId: state.user.id,
            targetUserId: msg.fromUserId,
            candidate: e.candidate
          }));
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({
        type: 'webrtc_answer',
        roomId,
        fromUserId: state.user.id,
        targetUserId: msg.fromUserId,
        sdp: answer
      }));
    } else if (msg.type === 'webrtc_answer') {
      const pc = state.peers.get(msg.fromUserId);
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
    } else if (msg.type === 'webrtc_ice') {
      const pc = state.peers.get(msg.fromUserId);
      if (pc && msg.candidate) {
        pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      }
    } else if (msg.type === 'user_kicked' && state.user && msg.userId === state.user.id) {
      leaveRoom('Vous avez été retiré de la room par l’administrateur.');
    } else if (msg.type === 'room_destroyed') {
      leaveRoom(msg.reason || 'La room a été détruite automatiquement.');
    }
  });
}

function isWebAdmin() {
  const room = state.activeRoom;
  if (!room || !state.user) return false;
  return room.adminId === state.user.id || (Array.isArray(room.adminIds) && room.adminIds.includes(state.user.id));
}

function isWebRoomCreator() {
  const room = state.activeRoom;
  return Boolean(room && state.user && room.adminId === state.user.id);
}

function canWebUserSpeak() {
  const room = state.activeRoom;
  if (!room || !state.user) return false;
  if (isWebAdmin()) return true;
  const me = (room.participants || []).find((p) => p.id === state.user.id);
  return Boolean(me && me.micAllowed);
}

function hasWebPendingMicRequest() {
  const room = state.activeRoom;
  if (!room || !state.user) return false;
  const me = (room.participants || []).find((p) => p.id === state.user.id);
  return Boolean(me && me.micRequested);
}

function updateWebMicButton() {
  const btn = $('btn-speak');
  if (!btn) return;
  if (state.speaking) {
    btn.textContent = '🔇 Couper le Micro';
  } else if (canWebUserSpeak()) {
    btn.textContent = '🎙️ Activer le Micro';
  } else if (hasWebPendingMicRequest()) {
    btn.textContent = '⏳ Demande envoyée (Annuler)';
  } else {
    btn.textContent = '✋ Demander la parole';
  }
}

async function webAdminAction(action, targetUserId) {
  if (!state.activeRoom || !state.user) return;
  const res = await fetch(`/api/rooms/${state.activeRoom.id}/admin-action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminId: state.user.id, action, targetUserId })
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.room) {
    state.activeRoom = data.room;
    renderActiveRoom();
  } else if (data.error) {
    showToast(data.error);
  }
}

async function requestWebMicPermission(cancel) {
  if (!state.activeRoom || !state.user) return;
  const res = await fetch(`/api/rooms/${state.activeRoom.id}/request-mic`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: state.user.id, userName: state.user.name, cancel: Boolean(cancel) })
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.room) {
    state.activeRoom = data.room;
    renderActiveRoom();
  }
  showToast(cancel ? 'Demande annulée.' : '✋ Demande de parole envoyée à l’administrateur !');
}

function renderActiveRoom() {
  const room = state.activeRoom;
  if (!room) return;
  const isAdmin = isWebAdmin();
  const isCreator = isWebRoomCreator();
  updateWebMicButton();
  if ($('btn-share-screen')) $('btn-share-screen').classList.toggle('hidden', !isCreator);
  const streamBtn = $('btn-web-stream-link');
  if (streamBtn) {
    streamBtn.classList.toggle('hidden', !isCreator);
    streamBtn.textContent = room.streamMedia ? '🔗 Changer Lien' : '🔗 Lien Streaming';
  }
  renderWebStream(room.streamMedia || null, false);
  $('room-title').textContent = room.name;
  $('room-visibility-badge').textContent = room.visibility === 'private' ? 'Privée (Invitation)' : 'Publique';
  const ageEl = $('room-age-badge');
  if (ageEl) {
    const rule = room.ageRestriction || 'all';
    ageEl.textContent = rule === '18+' ? '🔞 +18 ans' : rule === '-18' ? '🧒 -18 ans' : '🌍 Tous âges';
    ageEl.style.cssText = rule === '18+'
      ? 'background:rgba(239,68,68,0.22);color:#fca5a5;border:1px solid rgba(239,68,68,0.5);'
      : rule === '-18'
        ? 'background:rgba(56,189,248,0.2);color:#7dd3fc;border:1px solid rgba(56,189,248,0.45);'
        : '';
  }
  const platEl = $('room-platform-badge');
  if (platEl) {
    const platText = room.adminPlatform || room.contentTitle || '';
    platEl.textContent = platText;
    platEl.classList.toggle('hidden', !platText);
  }
  $('room-mode-badge').textContent = `Mode : ${room.mode}`;
  $('room-code-display').textContent = room.inviteCode || '—';
  $('btn-end-room').classList.toggle('hidden', !isAdmin);
  $('admin-label').textContent = `Admin : ${room.adminName}`;
  $('btn-play-pause').textContent = room.playback.playing ? 'Pause' : 'Lecture';
  $('btn-play-pause').disabled = !isAdmin;
  $('player-seek').max = room.playback.duration;
  $('player-seek').value = room.playback.currentTime;
  $('player-seek').disabled = !isAdmin;
  $('player-time').textContent = `${formatTime(room.playback.currentTime)} / ${formatTime(room.playback.duration)}`;
  const remaining = Math.max(0, room.playback.duration - room.playback.currentTime);
  $('timer-remaining').textContent = `Auto-destruction dans ${formatTime(remaining)}`;

  const reqBox = $('web-mic-requests');
  if (reqBox) {
    const pending = isAdmin ? (room.participants || []).filter((p) => p.role !== 'admin' && p.micRequested) : [];
    reqBox.classList.toggle('hidden', pending.length === 0);
    reqBox.innerHTML = '';
    if (pending.length) {
      const title = document.createElement('div');
      title.style.cssText = 'font-weight:800;color:#eab338;margin-bottom:8px;font-size:0.86rem;';
      title.textContent = `✋ Demandes de parole (${pending.length})`;
      reqBox.appendChild(title);
      for (const p of pending) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;';
        row.innerHTML = `<strong>✋ ${escapeHtml(p.name)}</strong>`;
        const btns = document.createElement('div');
        btns.style.cssText = 'display:flex;gap:6px;';
        const okBtn = document.createElement('button');
        okBtn.className = 'btn btn-primary btn-sm';
        okBtn.textContent = '✅ Accepter';
        okBtn.onclick = () => webAdminAction('approve_mic', p.id);
        const noBtn = document.createElement('button');
        noBtn.className = 'btn btn-danger btn-sm';
        noBtn.textContent = '❌ Refuser';
        noBtn.onclick = () => webAdminAction('deny_mic', p.id);
        btns.appendChild(okBtn);
        btns.appendChild(noBtn);
        row.appendChild(btns);
        reqBox.appendChild(row);
      }
    }
  }

  const maxSlots = getMaxVideoSlots();
  $('max-video-count').textContent = String(maxSlots);
  $('video-cap-readout').textContent = maxSlots === 4 ? 'Mobile/Tablette (max 4 caméras)' : 'Ordinateur (max 28 caméras)';

  // Put active speakers first
  const sorted = [...room.participants].sort((a, b) => Number(b.speaking) - Number(a.speaking));
  const visible = sorted.slice(0, maxSlots);
  const overflow = Math.max(0, sorted.length - maxSlots);
  $('shown-count').textContent = String(visible.length);
  $('overflow-count').textContent = overflow > 0 ? `+${overflow} en micro/chat uniquement` : 'Tous affichés';

  const activeSpeaker = sorted.find((p) => p.speaking);
  if (activeSpeaker) {
    $('active-speaker-pip').classList.remove('hidden');
    $('pip-name').textContent = activeSpeaker.name;
  } else {
    $('active-speaker-pip').classList.add('hidden');
  }

  const grid = $('video-grid');
  grid.innerHTML = '';
  for (const p of visible) {
    const tile = document.createElement('div');
    tile.className = `cam-tile ${p.speaking ? 'speaking' : ''}`;
    const isMe = state.user && p.id === state.user.id;
    const remoteCamUrl = !isMe ? webRemoteCamFrames.get(p.id) : null;
    if (isMe && state.cameraStream) {
      const vid = document.createElement('video');
      vid.autoplay = true;
      vid.playsInline = true;
      vid.muted = true;
      vid.style.cssText = 'width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;margin:0 auto 6px;display:block;background:#000;transform:scaleX(-1);';
      vid.srcObject = state.cameraStream;
      tile.appendChild(vid);
    } else if (remoteCamUrl) {
      const img = document.createElement('img');
      img.id = 'web-rcam-' + p.id;
      img.src = remoteCamUrl;
      img.alt = p.name;
      img.style.cssText = 'width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;margin:0 auto 6px;display:block;background:#000;';
      tile.appendChild(img);
    } else if (!isMe) {
      const img = document.createElement('img');
      img.id = 'web-rcam-' + p.id;
      img.className = 'hidden';
      img.alt = p.name;
      img.style.cssText = 'width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;margin:0 auto 6px;display:block;background:#000;';
      tile.appendChild(img);
    }
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center';
    header.innerHTML = `
      <div class="cam-avatar">${p.name.slice(0, 2).toUpperCase()}</div>
      <span class="badge">${p.speaking ? 'Cam ON • Parle' : (state.user && p.id === state.user.id && state.cameraStream) || p.cameraOn ? 'Cam ON' : 'Audio/Chat'}</span>
    `;
    const footer = document.createElement('div');
    footer.className = 'cam-footer';
    const micTag = p.role === 'admin' ? ' ★' : p.micRequested ? ' ✋' : p.micAllowed ? ' 🎙️' : '';
    footer.innerHTML = `<span>${escapeHtml(p.name)}${micTag}</span>`;
    if (isAdmin && p.id !== room.adminId) {
      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:4px;align-items:center;';
      if (p.role !== 'admin') {
        const micBtn = document.createElement('button');
        micBtn.className = 'kick-btn';
        micBtn.style.cssText = p.micAllowed
          ? 'background:rgba(239,68,68,0.2);color:#fca5a5;'
          : 'background:rgba(34,197,94,0.22);color:#86efac;';
        micBtn.title = p.micAllowed ? 'Retirer la parole' : 'Autoriser à parler';
        micBtn.textContent = p.micAllowed ? '🔇' : '🎤';
        micBtn.addEventListener('click', () => webAdminAction(p.micAllowed ? 'mute_user' : 'approve_mic', p.id));
        actions.appendChild(micBtn);
      }
      const kick = document.createElement('button');
      kick.className = 'kick-btn';
      kick.textContent = 'Retirer';
      kick.addEventListener('click', () => kickParticipant(p.id));
      actions.appendChild(kick);
      footer.appendChild(actions);
    }
    tile.appendChild(header);
    tile.appendChild(footer);
    grid.appendChild(tile);
  }

  const chat = $('chat-messages');
  chat.innerHTML = '';
  for (const m of room.messages) {
    const div = document.createElement('div');
    div.className = 'chat-msg';
    div.innerHTML = `<strong>${m.userName}</strong>${escapeHtml(m.text)}`;
    chat.appendChild(div);
  }
  chat.scrollTop = chat.scrollHeight;

  renderAdBanner($('room-ad-banner'), room.ad);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function kickParticipant(targetUserId) {
  const res = await fetch(`/api/rooms/${state.activeRoom.id}/kick`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminId: state.user.id, targetUserId })
  });
  if (res.ok) showToast('Participant retiré de la room.');
}

function startStageLoop() {
  cancelAnimationFrame(state.animFrame);
  const canvas = $('stage-canvas');
  const ctx = canvas.getContext('2d');
  let tick = 0;

  function draw() {
    if (!state.activeRoom) return;
    tick += state.activeRoom.playback.playing ? 0.03 : 0.005;
    const isMatch = state.activeRoom.content.type === 'match';
    ctx.fillStyle = isMatch ? '#11301f' : '#13161c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (isMatch) {
      // Pitch markings
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      ctx.strokeRect(60, 45, canvas.width - 120, canvas.height - 90);
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2, 45);
      ctx.lineTo(canvas.width / 2, canvas.height - 45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2, 70, 0, Math.PI * 2);
      ctx.stroke();

      // Animated ball
      const bx = canvas.width / 2 + Math.cos(tick * 1.4) * 260;
      const by = canvas.height / 2 + Math.sin(tick * 2.1) * 140;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(bx, by, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(17,19,21,0.85)';
      ctx.fillRect(canvas.width / 2 - 190, 62, 380, 46);
      ctx.fillStyle = '#e59a24';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${state.activeRoom.content.title.split('—')[0]}  ${state.activeRoom.content.liveScore || '1 - 0'}`, canvas.width / 2, 92);
    } else {
      // Cinema screen visuals
      const grad = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, 40, canvas.width / 2, canvas.height / 2, 460);
      grad.addColorStop(0, '#3a2b18');
      grad.addColorStop(1, '#0b0d10');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle cinema bars
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, 52);
      ctx.fillRect(0, canvas.height - 52, canvas.width, 52);

      ctx.fillStyle = '#f3f4f6';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.activeRoom.content.title, canvas.width / 2, canvas.height / 2 - 10);
      ctx.fillStyle = '#e59a24';
      ctx.font = '16px sans-serif';
      ctx.fillText(`Lecture synchronisée • ${state.activeRoom.adminPlatform || 'En direct'}`, canvas.width / 2, canvas.height / 2 + 26);
    }

    state.animFrame = requestAnimationFrame(draw);
  }
  draw();
}

let webMicStream = null;
let webMicCtx = null;
let webMicSource = null;
let webMicProc = null;
let webMicZeroGain = null;
let webCamRelayTimer = null;
let webCamRelayVid = null;

function stopWebMic() {
  state.speaking = false;
  try { if (webMicProc) webMicProc.disconnect(); } catch {}
  try { if (webMicSource) webMicSource.disconnect(); } catch {}
  try { if (webMicZeroGain) webMicZeroGain.disconnect(); } catch {}
  try { if (webMicCtx) webMicCtx.close(); } catch {}
  if (webMicStream) {
    webMicStream.getTracks().forEach((t) => t.stop());
    webMicStream = null;
  }
  webMicProc = null;
  webMicSource = null;
  webMicZeroGain = null;
  webMicCtx = null;
  updateWebMicButton();
  const st = $('web-mic-status');
  if (st) st.classList.add('hidden');
  if (state.ws && state.ws.readyState === 1 && state.activeRoom && state.user) {
    state.ws.send(JSON.stringify({ type: 'speaking', roomId: state.activeRoom.id, userId: state.user.id, speaking: false }));
  }
}

async function startWebMic() {
  unlockWebAudio();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('Microphone non pris en charge (utilisez HTTPS sur Chrome/Safari/Firefox).');
    return false;
  }
  try {
    webMicStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
    const AC = window.AudioContext || window.webkitAudioContext;
    webMicCtx = new AC();
    if (webMicCtx.state === 'suspended') await webMicCtx.resume();
    webMicSource = webMicCtx.createMediaStreamSource(webMicStream);
    webMicProc = webMicCtx.createScriptProcessor(2048, 1, 1);
    webMicZeroGain = webMicCtx.createGain();
    webMicZeroGain.gain.value = 0;

    const inRate = webMicCtx.sampleRate || 48000;
    const outRate = 16000;
    const ratio = inRate / outRate;
    const barEl = $('web-mic-bar');

    webMicProc.onaudioprocess = (ev) => {
      if (!state.speaking) return;
      const input = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i += 8) sum += input[i] * input[i];
      const rms = Math.sqrt(sum / (input.length / 8));
      const pct = Math.min(100, Math.max(8, Math.round(rms * 380)));
      if (barEl) barEl.style.width = pct + '%';

      if (!state.ws || state.ws.readyState !== 1 || state.ws.bufferedAmount > 48 * 1024) return;
      const outLen = Math.max(1, Math.floor(input.length / ratio));
      const packet = new Uint8Array(1 + outLen * 2);
      packet[0] = 0x03; // Live microphone PCM16 voice
      const dv = new DataView(packet.buffer);
      for (let i = 0; i < outLen; i++) {
        const idx = Math.min(input.length - 1, Math.floor(i * ratio));
        const s = Math.max(-1, Math.min(1, input[idx]));
        dv.setInt16(1 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      }
      try { state.ws.send(packet.buffer); } catch {}
    };

    webMicSource.connect(webMicProc);
    webMicProc.connect(webMicZeroGain);
    webMicZeroGain.connect(webMicCtx.destination);
    state.speaking = true;

    const btn = $('btn-speak');
    if (btn) btn.textContent = '🔇 Couper le Micro';
    const st = $('web-mic-status');
    if (st) st.classList.remove('hidden');
    if (state.ws && state.ws.readyState === 1 && state.activeRoom && state.user) {
      state.ws.send(JSON.stringify({ type: 'speaking', roomId: state.activeRoom.id, userId: state.user.id, speaking: true }));
    }
    showToast('🎙️ Micro activé en direct ! Tout le monde dans la room vous entend.');
    return true;
  } catch (err) {
    stopWebMic();
    showToast('Autorisez le microphone dans votre navigateur pour parler dans la room.');
    return false;
  }
}

function stopWebCamRelay() {
  if (webCamRelayTimer) { clearInterval(webCamRelayTimer); webCamRelayTimer = null; }
  if (webCamRelayVid) { try { webCamRelayVid.srcObject = null; } catch {} webCamRelayVid = null; }
}

function startWebCamRelay(stream) {
  stopWebCamRelay();
  if (!stream || !stream.getVideoTracks().length) return;
  const vid = document.createElement('video');
  vid.muted = true;
  vid.playsInline = true;
  vid.autoplay = true;
  vid.srcObject = new MediaStream(stream.getVideoTracks());
  vid.play().catch(() => {});
  webCamRelayVid = vid;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 180;
  const ctx2d = canvas.getContext('2d');
  const enc = new TextEncoder();
  webCamRelayTimer = setInterval(() => {
    if (!state.cameraStream || !state.ws || state.ws.readyState !== 1 || !state.user?.id) return;
    if (state.ws.bufferedAmount > 96 * 1024) return;
    const vw = vid.videoWidth;
    const vh = vid.videoHeight;
    if (!vw || !vh) return;
    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const cw = Math.max(64, Math.round(vw * scale / 2) * 2);
    const ch = Math.max(64, Math.round(vh * scale / 2) * 2);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    ctx2d.save();
    ctx2d.translate(cw, 0);
    ctx2d.scale(-1, 1);
    ctx2d.drawImage(vid, 0, 0, vw, vh, 0, 0, cw, ch);
    ctx2d.restore();
    canvas.toBlob((blob) => {
      if (!blob || !state.cameraStream || !state.ws || state.ws.readyState !== 1) return;
      blob.arrayBuffer().then((ab) => {
        const idBytes = enc.encode(String(state.user.id).slice(0, 64));
        const out = new Uint8Array(2 + idBytes.length + ab.byteLength);
        out[0] = 0x04;
        out[1] = idBytes.length;
        out.set(idBytes, 2);
        out.set(new Uint8Array(ab), 2 + idBytes.length);
        try { state.ws.send(out.buffer); } catch {}
      }).catch(() => {});
    }, 'image/jpeg', 0.58);
  }, 350);
}

function stopLocalCamera() {
  stopWebCamRelay();
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((t) => t.stop());
    state.cameraStream = null;
  }
  const btn = $('btn-toggle-camera');
  if (btn) btn.textContent = '📷 Activer la caméra';
}

async function startLocalCamera() {
  unlockWebAudio();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('Caméra non prise en charge sur ce navigateur.');
    return false;
  }
  try {
    const isLand = window.innerWidth >= window.innerHeight;
    if (!state.cameraStream) {
      state.cameraStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: isLand ? 640 : 480 },
          height: { ideal: isLand ? 360 : 640 }
        },
        audio: false
      });
    }
    startWebCamRelay(state.cameraStream);
    const btn = $('btn-toggle-camera');
    if (btn) btn.textContent = '📷 Couper la caméra';
    renderActiveRoom();
    return true;
  } catch {
    showToast('Autorisez l’accès à la caméra dans votre navigateur.');
    return false;
  }
}

window.addEventListener('orientationchange', () => {
  if (!state.cameraStream || !state.activeRoom) return;
  setTimeout(async () => {
    stopLocalCamera();
    await startLocalCamera();
  }, 300);
});

async function toggleCamera() {
  if (state.cameraStream) {
    stopLocalCamera();
    renderActiveRoom();
    showToast('Caméra désactivée.');
  } else {
    const ok = await startLocalCamera();
    if (ok) showToast('📷 Caméra plein format activée en direct dans la room !');
  }
}

const _origLeaveRoom = leaveRoom;
leaveRoom = function (notice) {
  setWebLiveTv(false);
  webActiveStreamMedia = null;
  renderWebStream(null, true);
  if (webWsKeepalive) { clearInterval(webWsKeepalive); webWsKeepalive = null; }
  if (webWsReconnect) { clearTimeout(webWsReconnect); webWsReconnect = null; }
  stopWebMic();
  stopLocalCamera();
  for (const url of webRemoteCamFrames.values()) { try { URL.revokeObjectURL(url); } catch {} }
  webRemoteCamFrames.clear();
  _origLeaveRoom(notice);
};

// Unlock Web Audio on first user interaction anywhere on the page
document.addEventListener('click', unlockWebAudio, { passive: true });
document.addEventListener('touchstart', unlockWebAudio, { passive: true });

// Event wiring
$('btn-home').addEventListener('click', () => state.activeRoom && leaveRoom());
$('btn-leave-room').addEventListener('click', () => leaveRoom());

document.querySelectorAll('.tab[data-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab[data-filter]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.filter = btn.dataset.filter;
    renderCatalog();
  });
});

document.querySelectorAll('#lives-filter-tabs .tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#lives-filter-tabs .tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.livesFilter = btn.dataset.livesFilter;
    renderPublicRooms();
  });
});

const webLivesSearch = $('web-lives-search');
if (webLivesSearch) {
  webLivesSearch.addEventListener('input', () => {
    state.livesQuery = webLivesSearch.value;
    renderPublicRooms();
  });
  webLivesSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.livesQuery = webLivesSearch.value;
      loadBootstrap();
    }
  });
}
const btnWebLivesSearch = $('btn-web-lives-search');
if (btnWebLivesSearch && webLivesSearch) {
  btnWebLivesSearch.addEventListener('click', () => {
    state.livesQuery = webLivesSearch.value;
    loadBootstrap();
  });
}

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => btn.closest('dialog').close());
});

$('btn-open-account').addEventListener('click', () => {
  if (state.user) {
    $('acc-name').value = state.user.name || '';
    $('acc-email').value = state.user.email || '';
    if ($('acc-age')) $('acc-age').value = state.user.age != null ? String(state.user.age) : '';
  }
  $('modal-account').showModal();
});
$('form-account').addEventListener('submit', async (e) => {
  e.preventDefault();
  const platforms = [...document.querySelectorAll('input[name="platform"]:checked')].map((el) => el.value);
  const rawAge = $('acc-age') ? $('acc-age').value.trim() : '';
  const age = rawAge ? Math.floor(Number(rawAge)) : null;
  const pseudo = $('acc-name').value.trim();
  if (!pseudo) { showToast('Écris ton Pseudo ★'); return; }
  const email = $('acc-email').value.trim() || (state.user && state.user.email) || `u${Date.now().toString(36)}@cine-supporteurs.app`;
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: pseudo, email, age, platforms })
  });
  const data = await res.json();
  if (res.ok) {
    state.user = data.user;
    localStorage.setItem('cs_user', JSON.stringify(state.user));
    updateAccountButton();
    $('modal-account').close();
    showToast('Compte et âge mis à jour.');
  }
});

$('btn-create-room').addEventListener('click', () => {
  state.selectedCatalogId = null;
  state.selectedCatalogTitle = '';
  $('create-name').value = '';
  $('create-content').value = '';
  $('create-error').classList.add('hidden');
  $('modal-create-room').showModal();
});
$('form-create-room').addEventListener('submit', async (e) => {
  e.preventDefault();
  await ensureUser();
  const customTitle = $('create-content').value.trim();
  const roomName = $('create-name').value.trim() || customTitle || 'Live';
  const ageRestriction = $('create-age') ? $('create-age').value : 'all';
  const useCat = Boolean(state.selectedCatalogId && customTitle === state.selectedCatalogTitle);
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: roomName,
      contentId: useCat ? state.selectedCatalogId : 'custom',
      contentTitle: customTitle || roomName,
      visibility: $('create-visibility').value,
      ageRestriction,
      mode: $('create-mode').value,
      userId: state.user.id,
      userAge: state.user.age
    })
  });
  const data = await res.json();
  if (!res.ok) {
    $('create-error').textContent = data.error;
    $('create-error').classList.remove('hidden');
    return;
  }
  state.selectedCatalogId = null;
  state.selectedCatalogTitle = '';
  $('create-name').value = '';
  $('create-content').value = '';
  $('modal-create-room').close();
  enterRoom(data.room);
  showToast(`Live créé ! Code d’invitation : ${data.room.inviteCode}`);
});

const openPrivateModal = (room) => {
  state.pendingPrivateRoomId = room && room.id ? room.id : null;
  $('private-error').classList.add('hidden');
  $('private-code-input').value = '';
  const hint = $('modal-private').querySelector('.hint');
  if (hint) {
    hint.textContent = room && room.name
      ? `🔒 Live privé « ${room.name} » : saisissez le code pour regarder et discuter.`
      : 'Saisissez le code d’invitation transmis par l’administrateur de la room.';
  }
  $('modal-private').showModal();
};
$('btn-join-private').addEventListener('click', () => openPrivateModal(null));
$('btn-join-private-hero').addEventListener('click', () => openPrivateModal(null));

async function submitWebPrivateJoin(roomId, code) {
  await ensureUser();
  const url = roomId ? `/api/rooms/${roomId}/join` : '/api/rooms/join-by-code';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviteCode: code, userId: state.user.id, userAge: state.user.age })
  });
  const data = await res.json();
  if (!res.ok) {
    if (data.code === 'AGE_REQUIRED') {
      $('modal-private').close();
      openWebAgeModal(data.ageRestriction, data.roomName, () => submitWebPrivateJoin(roomId, code));
      return;
    }
    if ($('modal-private').open) {
      $('private-error').textContent = data.error;
      $('private-error').classList.remove('hidden');
    } else {
      showToast(data.error || 'Accès refusé.');
    }
    return;
  }
  state.pendingPrivateRoomId = null;
  if ($('modal-private').open) $('modal-private').close();
  enterRoom(data.room);
}

$('form-private').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('private-code-input').value.trim().toUpperCase();
  await submitWebPrivateJoin(state.pendingPrivateRoomId, code);
});

const formAgeVerify = $('form-age-verify');
if (formAgeVerify) {
  formAgeVerify.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = Math.floor(Number($('web-age-input').value));
    if (!Number.isFinite(n) || n < 5 || n > 120) {
      $('web-age-error').textContent = 'Indiquez un âge valide (entre 5 et 120 ans).';
      $('web-age-error').classList.remove('hidden');
      return;
    }
    await ensureUser();
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: state.user.name,
        email: state.user.email,
        age: n,
        platforms: state.user.platforms || []
      })
    });
    if (res.ok) {
      const data = await res.json();
      state.user = data.user;
      localStorage.setItem('cs_user', JSON.stringify(state.user));
    } else {
      state.user.age = n;
    }
    $('modal-age-verify').close();
    const retry = pendingWebAgeRetry;
    pendingWebAgeRetry = null;
    if (retry) await retry();
  });
}

$('btn-copy-code').addEventListener('click', () => {
  if (!state.activeRoom?.inviteCode) return;
  navigator.clipboard?.writeText(state.activeRoom.inviteCode);
  showToast(`Code ${state.activeRoom.inviteCode} copié !`);
});

$('btn-share-screen').addEventListener('click', startScreenShare);
$('btn-toggle-camera').addEventListener('click', toggleCamera);

const btnWebSound = $('btn-web-sound');
if (btnWebSound) {
  btnWebSound.addEventListener('click', () => {
    unlockWebAudio();
    webSoundEnabled = !webSoundEnabled;
    btnWebSound.textContent = webSoundEnabled ? '🔊 Son ON' : '🔇 Son OFF';
    postWebStreamMsg({ type: 'muted', muted: !webSoundEnabled });
    showToast(webSoundEnabled ? '🔊 Son de la room activé.' : '🔇 Son coupé.');
  });
}

let webStageFitMode = 'contain';
function applyWebStageFitMode() {
  const els = [$('screen-video'), $('mobile-screen-img')];
  for (const el of els) {
    if (!el) continue;
    el.classList.toggle('fit-cover', webStageFitMode === 'cover');
    el.classList.toggle('fit-fill', webStageFitMode === 'fill');
    el.classList.toggle('fit-contain', webStageFitMode === 'contain');
  }
  const btn = $('btn-web-fit');
  if (btn) {
    btn.textContent = webStageFitMode === 'cover' ? '🔍 Rempli' : webStageFitMode === 'fill' ? '🔍 Étiré' : '🔍 Normal';
  }
  postWebStreamMsg({ type: 'fit', mode: webStageFitMode });
}
const btnWebFit = $('btn-web-fit');
if (btnWebFit) {
  btnWebFit.addEventListener('click', () => {
    webStageFitMode = webStageFitMode === 'contain' ? 'cover' : webStageFitMode === 'cover' ? 'fill' : 'contain';
    applyWebStageFitMode();
    pokeWebHud();
  });
}
const btnWebStreamLink = $('btn-web-stream-link');
if (btnWebStreamLink) {
  btnWebStreamLink.addEventListener('click', () => {
    if (!state.activeRoom || !isWebRoomCreator()) return showToast('Seul le créateur de la room peut modifier le lien streaming.');
    const sm = state.activeRoom.streamMedia || webActiveStreamMedia;
    if ($('web-stream-url')) $('web-stream-url').value = sm && sm.url ? sm.url : '';
    if ($('web-stream-title')) $('web-stream-title').value = sm && sm.title ? sm.title : '';
    if ($('web-stream-error')) $('web-stream-error').classList.add('hidden');
    if ($('btn-web-stop-stream')) $('btn-web-stop-stream').classList.toggle('hidden', !sm);
    if ($('modal-stream-link')) $('modal-stream-link').showModal();
  });
}
const formStreamLink = $('form-stream-link');
if (formStreamLink) {
  formStreamLink.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeRoom || !state.user || !isWebRoomCreator()) return;
    const url = $('web-stream-url').value.trim();
    const title = $('web-stream-title').value.trim();
    const res = await fetch(`/api/rooms/${state.activeRoom.id}/stream-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: state.user.id, url, title, active: true })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if ($('web-stream-error')) {
        $('web-stream-error').textContent = data.error || 'Lien invalide.';
        $('web-stream-error').classList.remove('hidden');
      }
      return;
    }
    if (data.room) {
      state.activeRoom = data.room;
      renderActiveRoom();
    }
    $('modal-stream-link').close();
    showToast('🎬 Streaming HD lancé pour toute la room !');
  });
}
const btnWebStopStream = $('btn-web-stop-stream');
if (btnWebStopStream) {
  btnWebStopStream.addEventListener('click', async () => {
    if (!state.activeRoom || !state.user || !isWebRoomCreator()) return;
    const res = await fetch(`/api/rooms/${state.activeRoom.id}/stream-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: state.user.id, active: false })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.room) {
      state.activeRoom = data.room;
      renderWebStream(null, true);
      renderActiveRoom();
    }
    if ($('modal-stream-link')?.open) $('modal-stream-link').close();
    showToast('⏹️ Lien streaming arrêté.');
  });
}
window.addEventListener('message', (ev) => {
  const d = ev && ev.data;
  if (!d || d.type !== 'cs_player_event') return;
  if (!state.activeRoom || !state.user || !isWebRoomCreator() || !state.ws || state.ws.readyState !== 1) return;
  try {
    state.ws.send(JSON.stringify({
      type: 'stream_sync',
      roomId: state.activeRoom.id,
      userId: state.user.id,
      playing: Boolean(d.playing),
      currentTime: Math.max(0, Number(d.currentTime) || 0)
    }));
  } catch {}
});
const webPlayerFrame = document.querySelector('.player-frame');
if (webPlayerFrame) {
  ['mousemove', 'touchstart', 'click'].forEach((evt) => {
    webPlayerFrame.addEventListener(evt, pokeWebHud, { passive: true });
  });
}
const btnWebFs = $('btn-web-fs');
if (btnWebFs) {
  btnWebFs.addEventListener('click', () => {
    const frame = document.querySelector('.player-frame');
    if (!frame) return;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } else if (frame.requestFullscreen) {
      frame.requestFullscreen().catch(() => {});
    } else if (frame.webkitRequestFullscreen) {
      frame.webkitRequestFullscreen();
    }
  });
}

$('btn-speak').addEventListener('click', async () => {
  if (!state.activeRoom) return;
  if (state.speaking) {
    stopWebMic();
    showToast('Micro coupé.');
  } else if (!canWebUserSpeak()) {
    await requestWebMicPermission(hasWebPendingMicRequest());
  } else {
    await startWebMic();
  }
});

$('btn-play-pause').addEventListener('click', () => {
  if (!state.ws || !state.activeRoom) return;
  state.ws.send(JSON.stringify({
    type: 'playback',
    roomId: state.activeRoom.id,
    userId: state.user.id,
    playing: !state.activeRoom.playback.playing
  }));
});

$('player-seek').addEventListener('change', (e) => {
  if (!state.ws || !state.activeRoom) return;
  state.ws.send(JSON.stringify({
    type: 'playback',
    roomId: state.activeRoom.id,
    userId: state.user.id,
    currentTime: Number(e.target.value)
  }));
});

$('btn-end-room').addEventListener('click', async () => {
  if (!state.activeRoom) return;
  await fetch(`/api/rooms/${state.activeRoom.id}/end`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminId: state.user.id })
  });
});

$('chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('chat-input').value.trim();
  if (!text || !state.activeRoom) return;
  $('chat-input').value = '';
  try {
    const res = await fetch(`/api/rooms/${state.activeRoom.id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: state.user?.id, userName: state.user?.name, text })
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.room) {
        state.activeRoom = data.room;
        renderActiveRoom();
        return;
      }
    }
  } catch {}
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({
      type: 'chat',
      roomId: state.activeRoom.id,
      userId: state.user.id,
      userName: state.user.name,
      text
    }));
  }
});

window.addEventListener('resize', () => {
  if (state.activeRoom) renderActiveRoom();
});

// Opening Presentation (4 slides)
const WEB_INTRO_SLIDES = [
  {
    bg: 'img/ucl.jpg',
    isHeroLogo: true,
    tag: '🎬⚽ BIENVENUE • CINÉMA & TRIBUNE LIVE',
    title: 'Cine-Supporteurs',
    desc: 'Regardez vos matchs et vos films ensemble en direct, même à distance, comme dans le même salon ou au stade.',
    points: [
      '📺 Partage d’écran fluide & son sans écho',
      '📷 Caméras plein format & voix en direct',
      '💬 Chat temps réel ouvert à tous'
    ]
  },
  {
    bg: 'img/dune.jpg',
    img: 'img/dune.jpg',
    tag: '🔴 LIVES EN DIRECT',
    title: 'Rooms Publiques, Privées & Âge (+18 / -18)',
    desc: 'Écrivez librement le titre du film ou du match que vous voulez. Ouvrez une room publique ou privée par code avec filtre d’âge +18 / -18.',
    points: [
      '✏️ Titre libre de votre film ou match',
      '🌐 Public libre ou 🔒 Privé par code',
      '🔞 Vérification +18 / 🧒 -18 intégrée'
    ]
  },
  {
    bg: 'img/pl.jpg',
    img: 'img/pl.jpg',
    tag: '📱 EXPÉRIENCE IMMERSIVE',
    title: 'Écran plein format & Rotation automatique',
    desc: 'Tournez votre téléphone dans n’importe quel sens : la vidéo, le partage d’écran et les caméras plein format tournent automatiquement avec vous.',
    points: [
      '🔄 Rotation auto 4 directions + bouton manuel',
      '📷 Touchez une caméra pour l’agrandir',
      '⛶ Mode plein écran cinéma'
    ]
  },
  {
    bg: 'img/casa.jpg',
    img: 'img/casa.jpg',
    tag: '🛡️ CONTRÔLE ADMINISTRATEUR',
    title: 'Micro sur autorisation & Modération',
    desc: 'Gardez le contrôle : les spectateurs lèvent la main (✋) pour parler, les Admins acceptent en un clic et la room se détruit automatiquement à la fin.',
    points: [
      '✋ Demander la parole • ✅ Accepter / ❌ Refuser',
      '🛡️ Code Admin & nomination de co-admins',
      '⏱️ Auto-destruction à la fin du programme'
    ]
  }
];

const WEB_INTRO_SLIDE_MS = 4500;
let webIntroIdx = 0;
let webIntroTouchX = null;
let webIntroAutoPlay = true;
let webIntroTimer = null;

function stopWebIntroTimer() {
  if (webIntroTimer) {
    clearTimeout(webIntroTimer);
    webIntroTimer = null;
  }
}

function updateWebIntroProgress() {
  const track = $('intro-progress-track');
  if (track) {
    track.innerHTML = '';
    WEB_INTRO_SLIDES.forEach((_, i) => {
      const seg = document.createElement('div');
      seg.className = 'intro-progress-seg';
      const fill = document.createElement('div');
      fill.className = 'intro-progress-fill';
      if (i < webIntroIdx) {
        fill.classList.add('done');
      } else if (i === webIntroIdx) {
        fill.classList.add(webIntroAutoPlay ? 'running' : 'paused');
      }
      seg.appendChild(fill);
      track.appendChild(seg);
    });
  }
  const pBtn = $('btn-pause-intro');
  if (pBtn) {
    pBtn.textContent = webIntroAutoPlay ? '⏸️' : '▶️';
    pBtn.setAttribute('aria-label', webIntroAutoPlay ? 'Mettre en pause' : 'Reprendre la lecture');
  }
}

function startWebIntroTimer() {
  stopWebIntroTimer();
  const ov = $('app-intro');
  if (!webIntroAutoPlay || !ov || ov.classList.contains('hidden')) return;
  webIntroTimer = setTimeout(() => {
    const o = $('app-intro');
    if (!webIntroAutoPlay || !o || o.classList.contains('hidden')) return;
    webIntroIdx = (webIntroIdx + 1) % WEB_INTRO_SLIDES.length;
    renderWebIntro();
  }, WEB_INTRO_SLIDE_MS);
}

function toggleWebIntroAutoPlay() {
  webIntroAutoPlay = !webIntroAutoPlay;
  updateWebIntroProgress();
  if (webIntroAutoPlay) startWebIntroTimer();
  else stopWebIntroTimer();
}

function renderWebIntro() {
  const s = WEB_INTRO_SLIDES[webIntroIdx] || WEB_INTRO_SLIDES[0];
  const bg = $('intro-bg-img');
  if (bg) bg.src = s.bg;
  const step = $('intro-step-label');
  if (step) step.textContent = `${webIntroIdx + 1} / ${WEB_INTRO_SLIDES.length}`;
  const body = $('intro-slide-body');
  if (body) {
    body.style.animation = 'none';
    void body.offsetWidth;
    body.style.animation = '';
    const mediaHtml = s.isHeroLogo
      ? '<div class="intro-logo-stage"><div class="intro-logo-wrap"><img src="img/logo_official.png" alt="Logo Cine-Supporteurs" /></div></div>'
      : `<div class="intro-preview-img"><img src="${s.img}" alt="${escapeHtml(s.title)}" /></div>`;
    const pointsHtml = (s.points || []).map((p) => `<div class="intro-chip">${escapeHtml(p)}</div>`).join('');
    body.innerHTML = `${mediaHtml}<span class="intro-tag">${escapeHtml(s.tag)}</span><h1>${escapeHtml(s.title)}</h1><p>${escapeHtml(s.desc)}</p><div class="intro-points">${pointsHtml}</div>`;
  }
  const dots = $('intro-dots');
  if (dots) {
    dots.innerHTML = '';
    WEB_INTRO_SLIDES.forEach((_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'intro-dot' + (i === webIntroIdx ? ' active' : '');
      b.setAttribute('aria-label', `Diapositive ${i + 1}`);
      b.onclick = () => { webIntroIdx = i; renderWebIntro(); };
      dots.appendChild(b);
    });
  }
  const prevBtn = $('intro-prev-btn');
  if (prevBtn) {
    prevBtn.style.visibility = webIntroIdx === 0 ? 'hidden' : 'visible';
    prevBtn.disabled = webIntroIdx === 0;
  }
  const nextBtn = $('intro-next-btn');
  if (nextBtn) {
    nextBtn.textContent = webIntroIdx >= WEB_INTRO_SLIDES.length - 1 ? '🚀 Ouvrir l’application' : 'Suivant →';
  }
  updateWebIntroProgress();
  startWebIntroTimer();
}

function openWebIntro(force) {
  if (!force && localStorage.getItem('cs_skip_intro') === '1') return;
  const ov = $('app-intro');
  if (!ov) return;
  webIntroIdx = 0;
  webIntroAutoPlay = true;
  const chk = $('intro-dont-show');
  if (chk) chk.checked = false;
  ov.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  renderWebIntro();
}

function closeWebIntro() {
  stopWebIntroTimer();
  const ov = $('app-intro');
  if (!ov) return;
  const chk = $('intro-dont-show');
  if (chk && chk.checked) localStorage.setItem('cs_skip_intro', '1');
  else localStorage.removeItem('cs_skip_intro');
  ov.classList.add('hidden');
  document.body.style.overflow = '';
}

function nextWebIntro() {
  if (webIntroIdx < WEB_INTRO_SLIDES.length - 1) {
    webIntroIdx += 1;
    renderWebIntro();
  } else {
    closeWebIntro();
  }
}

function prevWebIntro() {
  if (webIntroIdx > 0) {
    webIntroIdx -= 1;
    renderWebIntro();
  }
}

if ($('btn-open-intro')) $('btn-open-intro').addEventListener('click', () => openWebIntro(true));
if ($('btn-pause-intro')) $('btn-pause-intro').addEventListener('click', toggleWebIntroAutoPlay);
if ($('btn-close-intro')) $('btn-close-intro').addEventListener('click', closeWebIntro);
if ($('intro-prev-btn')) $('intro-prev-btn').addEventListener('click', prevWebIntro);
if ($('intro-next-btn')) $('intro-next-btn').addEventListener('click', nextWebIntro);
if ($('app-intro')) {
  $('app-intro').addEventListener('touchstart', (e) => {
    if (e.changedTouches && e.changedTouches[0]) webIntroTouchX = e.changedTouches[0].clientX;
  }, { passive: true });
  $('app-intro').addEventListener('touchend', (e) => {
    if (webIntroTouchX === null || !e.changedTouches || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - webIntroTouchX;
    webIntroTouchX = null;
    if (dx < -45) nextWebIntro();
    else if (dx > 45) prevWebIntro();
  }, { passive: true });
}
document.addEventListener('keydown', (e) => {
  const ov = $('app-intro');
  if (!ov || ov.classList.contains('hidden')) return;
  if (e.key === 'ArrowRight') nextWebIntro();
  else if (e.key === 'ArrowLeft') prevWebIntro();
  else if (e.key === 'Escape') closeWebIntro();
});

// Init
applyWebStageFitMode();
ensureUser().then(loadBootstrap);
openWebIntro(false);
setInterval(() => {
  if (!state.activeRoom) loadBootstrap().catch(() => {});
}, 8000);
