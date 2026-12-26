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
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Imad',
      email: 'imad@cine-supporteurs.local',
      platforms: ['Netflix', 'Amazon Prime', 'beIN Sports', 'Sky']
    })
  });
  const data = await res.json();
  state.user = data.user;
  localStorage.setItem('cs_user', JSON.stringify(state.user));
  updateAccountButton();
  return state.user;
}

function updateAccountButton() {
  $('btn-open-account').textContent = state.user ? `${state.user.name} (${state.user.platforms.length} plateformes)` : 'Mon compte';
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
  const sel = $('create-content');
  sel.innerHTML = '';
  for (const item of state.catalog) {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = `[${item.platform}] ${item.title}`;
    sel.appendChild(opt);
  }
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
          <span class="badge badge-platform">${item.platform}</span>
          <span>${item.category}</span>
        </div>
        <h3>${item.title}</h3>
        <p>${item.summary}</p>
      </div>
      <button class="btn btn-primary btn-sm" data-create-for="${item.id}">Créer une room pour ce ${item.type === 'match' ? 'match' : 'film'}</button>
    `;
    card.querySelector('button').addEventListener('click', () => {
      $('create-content').value = item.id;
      $('create-name').value = `Salon ${item.title.split('—')[0].trim()}`;
      $('create-error').classList.add('hidden');
      $('modal-create-room').showModal();
    });
    grid.appendChild(card);
  }
}

function renderPublicRooms() {
  const grid = $('public-rooms-grid');
  grid.innerHTML = '';
  const q = normText(state.livesQuery);
  const list = state.rooms.filter((r) => {
    if (state.livesFilter === 'public' && r.visibility === 'private') return false;
    if (state.livesFilter === 'private' && r.visibility !== 'private') return false;
    if (q) {
      const hay = normText(`${r.name} ${r.adminName} ${r.adminPlatform} ${r.content ? r.content.title : ''}`);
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
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <div>
        <div class="card-meta">
          <span class="badge">${isPriv ? '🔒 Privé (Code requis)' : '🌐 Public (Libre)'}</span>
          <span class="badge badge-platform">${room.adminPlatform}</span>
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
  const body = { userId: state.user.id };
  if (inviteCode) body.inviteCode = inviteCode;
  const res = await fetch(`/api/rooms/${roomId}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || 'Impossible de rejoindre le Live.');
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

function stopScreenShare(notify = true) {
  if (state.screenStream) {
    state.screenStream.getTracks().forEach((t) => t.stop());
    state.screenStream = null;
  }
  for (const pc of state.peers.values()) pc.close();
  state.peers.clear();
  const vid = $('screen-video');
  vid.srcObject = null;
  vid.classList.add('hidden');
  $('stage-canvas').classList.remove('hidden');
  $('btn-share-screen').textContent = 'Partager l’écran';
  $('live-pill').textContent = 'EN DIRECT • SYNC';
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
  const vid = $('screen-video');
  vid.srcObject = stream;
  vid.classList.remove('hidden');
  $('stage-canvas').classList.add('hidden');
  $('live-pill').textContent = label || 'ÉCRAN PARTAGÉ • EN DIRECT';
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

function leaveRoom(notice) {
  stopScreenShare(true);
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

function connectRoomSocket(roomId) {
  if (state.ws) state.ws.close();
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.binaryType = 'arraybuffer';
  state.ws = ws;
  let lastWebBlobUrl = null;
  let webAudioCtx = null;
  let webNextAudioTime = 0;
  function playWebPcm16(bytes) {
    try {
      if (!webAudioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) webAudioCtx = new AC();
      }
      if (!webAudioCtx) return;
      if (webAudioCtx.state === 'suspended') webAudioCtx.resume().catch(() => {});
      const len = Math.floor(bytes.byteLength / 2);
      if (len <= 0) return;
      const now = webAudioCtx.currentTime;
      if (webNextAudioTime > now + 0.35) return;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const floatBuf = new Float32Array(len);
      for (let i = 0; i < len; i++) floatBuf[i] = view.getInt16(i * 2, true) / 32768.0;
      const ab = webAudioCtx.createBuffer(1, len, 16000);
      ab.getChannelData(0).set(floatBuf);
      const src = webAudioCtx.createBufferSource();
      src.buffer = ab;
      src.connect(webAudioCtx.destination);
      if (webNextAudioTime < now + 0.015) webNextAudioTime = now + 0.025;
      src.start(webNextAudioTime);
      webNextAudioTime += ab.duration;
    } catch {}
  }
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'subscribe', roomId, userId: state.user?.id }));
  });
  ws.addEventListener('message', async (ev) => {
    if (ev.data instanceof ArrayBuffer) {
      const u8 = new Uint8Array(ev.data);
      if (u8.length < 2) return;
      if (u8[0] === 0x02 || u8[0] === 0x03) {
        playWebPcm16(u8.subarray(1));
        return;
      }
      let blob = null;
      if (u8[0] === 0x01) blob = new Blob([u8.subarray(1)], { type: 'image/jpeg' });
      else if (u8[0] === 0xFF && u8[1] === 0xD8) blob = new Blob([u8], { type: 'image/jpeg' });
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const loader = new Image();
      loader.onload = () => {
        const img = $('mobile-screen-img');
        img.src = url;
        img.classList.remove('hidden');
        $('stage-canvas').classList.add('hidden');
        $('screen-video').classList.add('hidden');
        $('live-pill').textContent = 'ÉCRAN MOBILE • EN DIRECT';
        if (lastWebBlobUrl) URL.revokeObjectURL(lastWebBlobUrl);
        lastWebBlobUrl = url;
      };
      loader.onerror = () => URL.revokeObjectURL(url);
      loader.src = url;
      return;
    }
    const msg = JSON.parse(ev.data);
    if (msg.type === 'room_update' && msg.room) {
      state.activeRoom = msg.room;
      renderActiveRoom();
    } else if (msg.type === 'screen_frame') {
      const img = $('mobile-screen-img');
      if (!msg.active) {
        img.classList.add('hidden');
        img.removeAttribute('src');
        if (!state.screenStream) {
          $('stage-canvas').classList.remove('hidden');
          $('live-pill').textContent = 'EN DIRECT • SYNC';
        }
      } else if (msg.dataUrl) {
        img.src = msg.dataUrl;
        img.classList.remove('hidden');
        $('stage-canvas').classList.add('hidden');
        $('screen-video').classList.add('hidden');
        $('live-pill').textContent = `ÉCRAN MOBILE • ${(msg.sharerName || 'ADMIN').toUpperCase()}`;
      }
    } else if (msg.type === 'screen_share_state') {
      if (!msg.active) {
        if (!state.screenStream) {
          const vid = $('screen-video');
          vid.srcObject = null;
          vid.classList.add('hidden');
          $('stage-canvas').classList.remove('hidden');
          $('live-pill').textContent = 'EN DIRECT • SYNC';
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

function renderActiveRoom() {
  const room = state.activeRoom;
  if (!room) return;
  const isAdmin = state.user && room.adminId === state.user.id;
  $('room-title').textContent = room.name;
  $('room-visibility-badge').textContent = room.visibility === 'private' ? 'Privée (Invitation)' : 'Publique';
  $('room-platform-badge').textContent = room.adminPlatform;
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
    if (state.user && p.id === state.user.id && state.cameraStream) {
      const vid = document.createElement('video');
      vid.autoplay = true;
      vid.playsInline = true;
      vid.muted = true;
      vid.style.cssText = 'width:100%;height:96px;object-fit:cover;border-radius:8px;margin-bottom:6px;background:#000;';
      vid.srcObject = state.cameraStream;
      tile.appendChild(vid);
    }
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center';
    header.innerHTML = `
      <div class="cam-avatar">${p.name.slice(0, 2).toUpperCase()}</div>
      <span class="badge">${p.speaking ? 'Cam ON • Parle' : (state.user && p.id === state.user.id && state.cameraStream) || p.cameraOn ? 'Cam ON' : 'Audio/Chat'}</span>
    `;
    const footer = document.createElement('div');
    footer.className = 'cam-footer';
    footer.innerHTML = `<span>${p.name}${p.role === 'admin' ? ' ★' : ''}</span>`;
    if (isAdmin && p.id !== room.adminId) {
      const kick = document.createElement('button');
      kick.className = 'kick-btn';
      kick.textContent = 'Retirer';
      kick.addEventListener('click', () => kickParticipant(p.id));
      footer.appendChild(kick);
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
      ctx.fillText(`Lecture synchronisée • ${state.activeRoom.adminPlatform}`, canvas.width / 2, canvas.height / 2 + 26);
    }

    state.animFrame = requestAnimationFrame(draw);
  }
  draw();
}

function stopLocalCamera() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((t) => t.stop());
    state.cameraStream = null;
  }
  const btn = $('btn-toggle-camera');
  if (btn) btn.textContent = '📷 Activer la caméra';
}

async function startLocalCamera(withAudio = true) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('Caméra non prise en charge sur ce navigateur.');
    return false;
  }
  try {
    if (!state.cameraStream) {
      state.cameraStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: withAudio });
    }
    const btn = $('btn-toggle-camera');
    if (btn) btn.textContent = '📷 Couper la caméra';
    renderActiveRoom();
    return true;
  } catch {
    showToast('Autorisez l’accès à la caméra et au microphone.');
    return false;
  }
}

async function toggleCamera() {
  if (state.cameraStream) {
    stopLocalCamera();
    renderActiveRoom();
    showToast('Caméra désactivée.');
  } else {
    const ok = await startLocalCamera(true);
    if (ok) showToast('Caméra activée en direct dans la room !');
  }
}

const _origLeaveRoom = leaveRoom;
leaveRoom = function (notice) {
  stopLocalCamera();
  _origLeaveRoom(notice);
};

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

$('btn-open-account').addEventListener('click', () => $('modal-account').showModal());
$('form-account').addEventListener('submit', async (e) => {
  e.preventDefault();
  const platforms = [...document.querySelectorAll('input[name="platform"]:checked')].map((el) => el.value);
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: $('acc-name').value, email: $('acc-email').value, platforms })
  });
  const data = await res.json();
  if (res.ok) {
    state.user = data.user;
    localStorage.setItem('cs_user', JSON.stringify(state.user));
    updateAccountButton();
    $('modal-account').close();
    showToast('Compte mis à jour.');
  }
});

$('btn-create-room').addEventListener('click', () => {
  $('create-error').classList.add('hidden');
  $('modal-create-room').showModal();
});
$('form-create-room').addEventListener('submit', async (e) => {
  e.preventDefault();
  await ensureUser();
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: $('create-name').value,
      contentId: $('create-content').value,
      visibility: $('create-visibility').value,
      mode: $('create-mode').value,
      userId: state.user.id
    })
  });
  const data = await res.json();
  if (!res.ok) {
    $('create-error').textContent = data.error;
    $('create-error').classList.remove('hidden');
    return;
  }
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

$('form-private').addEventListener('submit', async (e) => {
  e.preventDefault();
  await ensureUser();
  const code = $('private-code-input').value.trim().toUpperCase();
  const url = state.pendingPrivateRoomId
    ? `/api/rooms/${state.pendingPrivateRoomId}/join`
    : '/api/rooms/join-by-code';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviteCode: code, userId: state.user.id })
  });
  const data = await res.json();
  if (!res.ok) {
    $('private-error').textContent = data.error;
    $('private-error').classList.remove('hidden');
    return;
  }
  state.pendingPrivateRoomId = null;
  $('modal-private').close();
  enterRoom(data.room);
});

$('btn-copy-code').addEventListener('click', () => {
  if (!state.activeRoom?.inviteCode) return;
  navigator.clipboard?.writeText(state.activeRoom.inviteCode);
  showToast(`Code ${state.activeRoom.inviteCode} copié !`);
});

$('btn-share-screen').addEventListener('click', startScreenShare);
$('btn-toggle-camera').addEventListener('click', toggleCamera);

$('btn-speak').addEventListener('click', async () => {
  if (!state.ws || !state.activeRoom) return;
  state.speaking = !state.speaking;
  if (state.speaking && !state.cameraStream) {
    await startLocalCamera(true);
  }
  $('btn-speak').textContent = state.speaking
    ? '🔇 Arrêter de parler (Caméra active)'
    : '🎙️ Prendre la parole (Micro → Caméra auto)';
  state.ws.send(JSON.stringify({
    type: 'speaking',
    roomId: state.activeRoom.id,
    userId: state.user.id,
    speaking: state.speaking
  }));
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

// Init
ensureUser().then(loadBootstrap);
setInterval(() => {
  if (!state.activeRoom) loadBootstrap().catch(() => {});
}, 8000);
