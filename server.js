const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const DATA_FILE = path.join(__dirname, 'data.json');

const CATALOG = [
  {
    id: 'match-ucl-1',
    type: 'match',
    title: 'Real Madrid vs PSG — Quart de finale',
    platform: 'beIN Sports',
    durationSec: 5400,
    category: 'Football Live',
    liveScore: '2 - 1',
    defaultStreamUrl: 'https://www.youtube.com/watch?v=KjC2ywJpulI',
    summary: 'Choc européen en direct avec ambiance tribune partagée.'
  },
  {
    id: 'match-pl-2',
    type: 'match',
    title: 'Arsenal vs Liverpool — Premier League',
    platform: 'Sky',
    durationSec: 5400,
    category: 'Football Live',
    liveScore: '1 - 1',
    defaultStreamUrl: 'https://www.youtube.com/watch?v=Zt1VugPdwFw',
    summary: 'Duel au sommet en direct de Londres.'
  },
  {
    id: 'film-dune-1',
    type: 'film',
    title: 'Chroniques du Désert — Édition Cinéma',
    platform: 'Netflix',
    durationSec: 7200,
    category: 'Sci-Fi • 4K',
    defaultStreamUrl: 'https://www.youtube.com/watch?v=R6MlUcmOul8',
    summary: 'Épopée cinématographique idéale entre amis ou en couple à distance.'
  },
  {
    id: 'film-atlas-2',
    type: 'film',
    title: 'Nuit sur Casablanca — Thriller',
    platform: 'Amazon Prime',
    durationSec: 7200,
    category: 'Thriller • HD',
    defaultStreamUrl: 'https://www.youtube.com/watch?v=eRsGyueVLvQ',
    summary: 'Suspense intense à regarder ensemble avec réactions en direct.'
  }
];

const TARGETED_ADS = {
  match: [
    {
      id: 'ad-sport-1',
      sponsor: 'MaillotPro',
      headline: 'Collection officielle des maillots de la saison disponible ce soir',
      cta: 'Voir la boutique',
      tag: 'Publicité ciblée • Sport'
    },
    {
      id: 'ad-sport-2',
      sponsor: 'PizzaMatch',
      headline: 'Menu Soirée Match pour 4 personnes livré avant la mi-temps',
      cta: 'Commander',
      tag: 'Publicité ciblée • Livraison'
    }
  ],
  film: [
    {
      id: 'ad-film-1',
      sponsor: 'CineSnack Box',
      headline: 'Coffret Pop-Corn & Boissons livré chez vous pour vos soirées films',
      cta: 'Découvrir',
      tag: 'Publicité ciblée • Cinéma'
    },
    {
      id: 'ad-film-2',
      sponsor: 'AudioHome',
      headline: 'Casques sans fil basse latence pour vos séances en couple à distance',
      cta: 'En savoir plus',
      tag: 'Publicité ciblée • Audio'
    }
  ]
};

function generateInviteCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function defaultState() {
  return {
    users: [
      { id: 'u-imad', name: 'Imad', email: 'imad@cine-supporteurs.local', platforms: ['Netflix', 'beIN Sports', 'Amazon Prime', 'Sky'] },
      { id: 'u-sara', name: 'Sara', email: 'sara@cine-supporteurs.local', platforms: ['Netflix'] },
      { id: 'u-youssef', name: 'Youssef', email: 'youssef@cine-supporteurs.local', platforms: ['beIN Sports'] }
    ],
    rooms: [
      {
        id: 'room-public-foot',
        name: 'Tribune Supporters — Real vs PSG',
        contentId: 'match-ucl-1',
        visibility: 'public',
        inviteCode: 'UCL2026',
        adminId: 'u-imad',
        adminName: 'Imad',
        adminPlatform: 'beIN Sports',
        mode: 'supporters',
        createdAt: Date.now(),
        playback: { playing: true, currentTime: 24, duration: 5400, updatedAt: Date.now() },
        participants: [
          { id: 'u-imad', name: 'Imad', role: 'admin', speaking: false, cameraOn: true, micOn: true },
          { id: 'u-youssef', name: 'Youssef', role: 'member', speaking: false, cameraOn: false, micOn: true },
          { id: 'bot-amine', name: 'Amine', role: 'member', speaking: false, cameraOn: true, micOn: false },
          { id: 'bot-nadia', name: 'Nadia', role: 'member', speaking: false, cameraOn: true, micOn: false }
        ],
        kickedUserIds: [],
        messages: [
          { id: 'm1', userId: 'u-imad', userName: 'Imad', text: 'Bienvenue dans la tribune publique ! Tout le monde peut regarder, parler et écrire ici.', ts: Date.now() - 60000 },
          { id: 'm2', userId: 'u-youssef', userName: 'Youssef', text: 'Quelle ambiance ce soir !', ts: Date.now() - 30000 }
        ]
      },
      {
        id: 'room-public-film',
        name: 'Ciné-Club entre Amis — Soirée Sci-Fi',
        contentId: 'film-dune-1',
        visibility: 'public',
        inviteCode: 'CINE44',
        adminId: 'u-sara',
        adminName: 'Sara',
        adminPlatform: 'Netflix',
        mode: 'friends',
        createdAt: Date.now(),
        playback: { playing: true, currentTime: 10, duration: 7200, updatedAt: Date.now() },
        participants: [
          { id: 'u-sara', name: 'Sara', role: 'admin', speaking: false, cameraOn: true, micOn: true },
          { id: 'bot-karim', name: 'Karim', role: 'member', speaking: false, cameraOn: true, micOn: false }
        ],
        kickedUserIds: [],
        messages: [
          { id: 'm3', userId: 'u-sara', userName: 'Sara', text: 'Live public ouvert à tous ! Installez-vous et discutez dans le chat.', ts: Date.now() - 45000 }
        ]
      },
      {
        id: 'room-private-couple',
        name: 'Salon Privé VIP — Cinéma à distance',
        contentId: 'film-atlas-2',
        visibility: 'private',
        inviteCode: 'LOVE24',
        adminId: 'u-imad',
        adminName: 'Imad',
        adminPlatform: 'Amazon Prime',
        mode: 'couple',
        createdAt: Date.now(),
        playback: { playing: true, currentTime: 15, duration: 7200, updatedAt: Date.now() },
        participants: [
          { id: 'u-imad', name: 'Imad', role: 'admin', speaking: false, cameraOn: true, micOn: true }
        ],
        kickedUserIds: [],
        messages: [
          { id: 'm4', userId: 'u-imad', userName: 'Imad', text: 'Salon privé protégé par code. Bienvenue !', ts: Date.now() - 20000 }
        ]
      }
    ]
  };
}

function parseStreamUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str || !/^https?:\/\//i.test(str)) return null;
  let parsed;
  try {
    parsed = new URL(str);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '';

  // YouTube (watch, youtu.be, shorts, live, embed)
  let ytId = null;
  if (host.includes('youtu.be')) {
    const m = pathname.match(/^\/([A-Za-z0-9_-]{11})(?:[/?]|$)/);
    if (m) ytId = m[1];
  } else if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
    const v = parsed.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) ytId = v;
    else {
      const m = pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})(?:[/?]|$)/);
      if (m) ytId = m[1];
    }
  }
  if (ytId) {
    return {
      url: str,
      kind: 'youtube',
      embedUrl: `https://www.youtube.com/embed/${ytId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`
    };
  }

  // Vimeo
  if (host.includes('vimeo.com')) {
    const vm = pathname.match(/\/(\d{6,12})(?:[/?]|$)/);
    if (vm) {
      return {
        url: str,
        kind: 'embed',
        embedUrl: `https://player.vimeo.com/video/${vm[1]}?autoplay=1`
      };
    }
  }

  // Dailymotion
  if (host.includes('dailymotion.com') || host === 'dai.ly') {
    const dm = host === 'dai.ly'
      ? pathname.match(/^\/([A-Za-z0-9]+)(?:[/?]|$)/)
      : pathname.match(/\/video\/([A-Za-z0-9]+)/);
    if (dm) {
      return {
        url: str,
        kind: 'embed',
        embedUrl: `https://www.dailymotion.com/embed/video/${dm[1]}?autoplay=1`
      };
    }
  }

  if (/\.m3u8$/i.test(pathname)) {
    return { url: str, kind: 'hls', embedUrl: str };
  }
  if (/\.(mp4|webm|ogg|mov|m4v)$/i.test(pathname)) {
    return { url: str, kind: 'video', embedUrl: str };
  }
  return { url: str, kind: 'embed', embedUrl: str };
}

function buildStreamMedia(rawUrl, title, actorName) {
  const parsed = parseStreamUrl(rawUrl);
  if (!parsed) return null;
  return {
    ...parsed,
    title: String(title || '').trim().slice(0, 90),
    setBy: actorName || 'Admin',
    playing: true,
    currentTime: 0,
    updatedAt: Date.now()
  };
}

let state = defaultState();
if (fs.existsSync(DATA_FILE)) {
  try {
    const loaded = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (loaded && Array.isArray(loaded.rooms) && Array.isArray(loaded.users)) {
      state = loaded;
    }
  } catch {
    state = defaultState();
  }
}

for (const r of state.rooms) {
  if (r && r.contentId && r.contentId !== 'custom' && !r.streamMedia) {
    const catItem = CATALOG.find((c) => c.id === r.contentId);
    if (catItem && catItem.defaultStreamUrl) {
      r.streamMedia = buildStreamMedia(catItem.defaultStreamUrl, catItem.title, r.adminName || 'Admin');
    }
  }
}

function persist() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error('Persist error:', err.message);
  }
}

const roomSockets = new Map(); // roomId -> Set<ws>

function broadcastToRoom(roomId, payload) {
  const clients = roomSockets.get(roomId);
  if (!clients) return;
  const serialized = JSON.stringify(payload);
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(serialized);
    }
  }
}

function getEffectiveTime(room) {
  if (!room.playback.playing) return room.playback.currentTime;
  const elapsed = (Date.now() - room.playback.updatedAt) / 1000;
  return Math.min(room.playback.duration, room.playback.currentTime + elapsed);
}

function destroyRoom(roomId, reason = 'Le programme est terminé : la room a été détruite automatiquement.') {
  const idx = state.rooms.findIndex((r) => r.id === roomId);
  if (idx === -1) return false;
  state.rooms.splice(idx, 1);
  persist();
  broadcastToRoom(roomId, { type: 'room_destroyed', roomId, reason });
  roomSockets.delete(roomId);
  return true;
}

// Auto-destroy check every 2 seconds when playback reaches the end
setInterval(() => {
  const finishedIds = [];
  for (const room of state.rooms) {
    const t = getEffectiveTime(room);
    if (t >= room.playback.duration) {
      finishedIds.push(room.id);
    }
  }
  for (const id of finishedIds) {
    destroyRoom(id);
  }
}, 2000);

function generateAdminCode() {
  return 'ADM' + crypto.randomBytes(2).toString('hex').toUpperCase();
}

function ensureRoomAdminMeta(room) {
  if (!room.adminCode) room.adminCode = room.id.startsWith('room-') ? 'ADMIN26' : generateAdminCode();
  if (!Array.isArray(room.adminIds)) room.adminIds = [room.adminId];
  else if (room.adminId && !room.adminIds.includes(room.adminId)) room.adminIds.unshift(room.adminId);
  if (typeof room.chatLocked !== 'boolean') room.chatLocked = false;
  if (!Array.isArray(room.adminLogs)) {
    room.adminLogs = [
      {
        id: 'log-init-' + room.id,
        actorId: room.adminId,
        actorName: room.adminName || 'Admin',
        action: 'create',
        detail: `a ouvert la room « ${room.name} »`,
        ts: room.createdAt || Date.now()
      }
    ];
  }
  return room;
}

function getActorName(room, userId, fallbackName) {
  const p = (room.participants || []).find((x) => x.id === userId);
  if (p && p.name) return p.name;
  const u = state.users.find((x) => x.id === userId);
  if (u && u.name) return u.name;
  return fallbackName || room.adminName || 'Admin';
}

function recordAdminLog(room, actorId, actorName, action, detail) {
  ensureRoomAdminMeta(room);
  const entry = {
    id: 'log-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6),
    actorId: actorId || 'system',
    actorName: actorName || 'Admin',
    action,
    detail,
    ts: Date.now()
  };
  room.adminLogs.unshift(entry);
  if (room.adminLogs.length > 50) room.adminLogs = room.adminLogs.slice(0, 50);
  return entry;
}

function isRoomAdmin(room, userId) {
  if (!room || !userId) return false;
  ensureRoomAdminMeta(room);
  return room.adminId === userId || room.adminIds.includes(userId);
}

function canUserSpeak(room, userId) {
  if (!room || !userId) return false;
  if (isRoomAdmin(room, userId)) return true;
  const p = (room.participants || []).find((x) => x.id === userId);
  return Boolean(p && p.micAllowed);
}

function normalizeAgeRestriction(v) {
  if (v === '18+' || v === '+18') return '18+';
  if (v === '-18' || v === 'under18') return '-18';
  return 'all';
}

function normalizeAge(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const age = Math.floor(n);
  if (age < 5 || age > 120) return null;
  return age;
}

function formatAgeBadge(rule) {
  if (rule === '18+') return '🔞 +18 ans';
  if (rule === '-18') return '🧒 -18 ans';
  return '🌍 Tous âges';
}

function checkRoomAgeAccess(room, user, providedAge) {
  const rule = normalizeAgeRestriction(room && room.ageRestriction);
  if (rule === 'all') return { ok: true };
  if (user && isRoomAdmin(room, user.id)) return { ok: true };
  const cleanProvided = normalizeAge(providedAge);
  if (cleanProvided !== null && user) {
    user.age = cleanProvided;
  }
  const age = cleanProvided !== null ? cleanProvided : (user ? normalizeAge(user.age) : null);
  if (age === null) {
    return {
      ok: false,
      code: 'AGE_REQUIRED',
      ageRestriction: rule,
      error: rule === '18+'
        ? '🔞 Cette room est réservée aux +18 ans. Indiquez votre âge pour entrer.'
        : '🧒 Cette room est réservée aux moins de 18 ans (-18). Indiquez votre âge pour entrer.'
    };
  }
  if (rule === '18+' && age < 18) {
    return {
      ok: false,
      code: 'AGE_RESTRICTED',
      ageRestriction: rule,
      error: `🔞 Accès refusé (${age} ans) : cette room est réservée uniquement aux +18 ans.`
    };
  }
  if (rule === '-18' && age >= 18) {
    return {
      ok: false,
      code: 'AGE_RESTRICTED',
      ageRestriction: rule,
      error: `🧒 Accès refusé (${age} ans) : cette room est réservée uniquement aux moins de 18 ans (-18).`
    };
  }
  return { ok: true, age };
}

function buildRoomContent(room) {
  if (room.contentTitle) {
    const looksLikeMatch = room.contentType === 'match' || /\b(vs|match|foot|derby|ligue|coupe|final|stade|goal|botola|wydad|raja|real|barca|psg)\b/i.test(room.contentTitle) || room.mode === 'supporters';
    return {
      id: room.contentId || 'custom',
      type: looksLikeMatch ? 'match' : 'film',
      title: room.contentTitle,
      platform: '',
      durationSec: (room.playback && room.playback.duration) || 7200,
      category: looksLikeMatch ? 'Match Live' : 'Film / Live',
      summary: room.contentTitle
    };
  }
  return CATALOG.find((c) => c.id === room.contentId) || CATALOG[0];
}

function serializeRoom(room, includePrivateDetails = false, requesterId = null) {
  ensureRoomAdminMeta(room);
  const content = buildRoomContent(room);
  const ads = TARGETED_ADS[content.type] || TARGETED_ADS.film;
  const currentTime = Math.floor(getEffectiveTime(room));
  const requesterIsAdmin = requesterId ? isRoomAdmin(room, requesterId) : false;
  const activeAdmins = room.adminIds.map((aid) => ({
    id: aid,
    name: getActorName(room, aid, aid === room.adminId ? room.adminName : 'Admin')
  }));
  const ageRestriction = normalizeAgeRestriction(room.ageRestriction);
  return {
    id: room.id,
    name: room.name,
    contentId: room.contentId,
    contentTitle: room.contentTitle || content.title,
    content,
    visibility: room.visibility,
    ageRestriction,
    requiresCode: room.visibility === 'private',
    isLive: true,
    screenSharing: Boolean(room.screenSharerId),
    screenSharerName: room.screenSharerName || null,
    streamMedia: room.streamMedia
      ? {
          ...room.streamMedia,
          currentTime: Math.max(
            0,
            Math.floor(
              room.streamMedia.playing
                ? (Number(room.streamMedia.currentTime) || 0) + (Date.now() - (Number(room.streamMedia.updatedAt) || Date.now())) / 1000
                : (Number(room.streamMedia.currentTime) || 0)
            )
          )
        }
      : null,
    inviteCode: includePrivateDetails || room.visibility === 'public' ? room.inviteCode : undefined,
    adminCode: includePrivateDetails && requesterIsAdmin ? room.adminCode : undefined,
    adminId: room.adminId,
    adminIds: room.adminIds,
    activeAdmins,
    adminName: room.adminName,
    adminPlatform: room.adminPlatform || '',
    chatLocked: Boolean(room.chatLocked),
    mode: room.mode,
    createdAt: room.createdAt,
    playback: {
      playing: room.playback.playing,
      currentTime,
      duration: room.playback.duration
    },
    participantsCount: room.participants.length,
    participants: includePrivateDetails
      ? room.participants.map((p) => ({
          ...p,
          micAllowed: isRoomAdmin(room, p.id) ? true : Boolean(p.micAllowed),
          micRequested: Boolean(p.micRequested)
        }))
      : undefined,
    messages: includePrivateDetails ? room.messages : undefined,
    adminLogs: includePrivateDetails ? room.adminLogs : undefined,
    ad: ads[Math.floor(Date.now() / 30000) % ads.length]
  };
}

// REST API
app.get('/api/bootstrap', (req, res) => {
  const rooms = state.rooms.map((r) => serializeRoom(r, false));
  const publicRooms = rooms.filter((r) => r.visibility === 'public');
  res.json({
    catalog: CATALOG,
    rooms,
    publicRooms,
    ads: TARGETED_ADS,
    limits: { desktopMaxVideos: 28, mobileMaxVideos: 4 }
  });
});

app.get('/api/lives', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ageFilter = req.query.age ? normalizeAgeRestriction(req.query.age) : null;
  let rooms = state.rooms.map((r) => serializeRoom(r, false));
  if (ageFilter && req.query.age !== 'any') {
    rooms = rooms.filter((r) => r.ageRestriction === ageFilter);
  }
  if (q) {
    rooms = rooms.filter((r) => {
      const ageLabel = r.ageRestriction === '18+' ? '+18 18+ majeur adulte' : r.ageRestriction === '-18' ? '-18 mineur jeune enfant' : 'tous ages';
      const hay = `${r.name} ${r.contentTitle || ''} ${r.adminName} ${r.adminPlatform || ''} ${ageLabel} ${r.content ? r.content.title : ''}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return hay.includes(q);
    });
  }
  res.json({ rooms });
});

app.post('/api/users', (req, res) => {
  const { name, email, platforms, age } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 40);
  const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 80);
  if (!cleanName || !cleanEmail) {
    return res.status(400).json({ error: 'Nom et email requis pour créer un compte cine-supporteurs.' });
  }
  let existing = state.users.find((u) => u.email === cleanEmail);
  const validPlatforms = ['Netflix', 'Amazon Prime', 'beIN Sports', 'Sky'];
  const cleanPlatforms = Array.isArray(platforms)
    ? platforms.filter((p) => validPlatforms.includes(p))
    : [];
  const cleanAge = normalizeAge(age);
  if (existing) {
    existing.name = cleanName;
    existing.platforms = cleanPlatforms;
    if (cleanAge !== null) existing.age = cleanAge;
  } else {
    existing = {
      id: 'u-' + crypto.randomBytes(4).toString('hex'),
      name: cleanName,
      email: cleanEmail,
      age: cleanAge,
      platforms: cleanPlatforms
    };
    state.users.push(existing);
  }
  persist();
  res.json({ user: existing });
});

app.post('/api/rooms', (req, res) => {
  const { name, contentId, contentTitle, contentType, visibility, userId, mode, adminCode, ageRestriction, userAge, streamUrl } = req.body || {};
  const user = state.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(401).json({ error: 'Un compte cine-supporteurs est requis.' });
  }
  const cleanUserAge = normalizeAge(userAge);
  if (cleanUserAge !== null) user.age = cleanUserAge;
  const cleanCustomTitle = String(contentTitle || '').trim().slice(0, 90);
  const catalogMatch = contentId ? CATALOG.find((c) => c.id === contentId) : null;
  const finalTitle = cleanCustomTitle || (catalogMatch ? catalogMatch.title : '') || String(name || '').trim().slice(0, 70) || `Live de ${user.name}`;
  const finalName = String(name || '').trim().slice(0, 70) || finalTitle;
  const cleanAdminCode = String(adminCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12) || generateAdminCode();
  const cleanAgeRule = normalizeAgeRestriction(ageRestriction);
  const useCustom = Boolean(cleanCustomTitle) || !catalogMatch;
  let initialStreamMedia = null;
  if (streamUrl && String(streamUrl).trim()) {
    initialStreamMedia = buildStreamMedia(streamUrl, finalTitle, user.name);
  } else if (!useCustom && catalogMatch && catalogMatch.defaultStreamUrl) {
    initialStreamMedia = buildStreamMedia(catalogMatch.defaultStreamUrl, catalogMatch.title, user.name);
  } else if (catalogMatch && catalogMatch.defaultStreamUrl) {
    initialStreamMedia = buildStreamMedia(catalogMatch.defaultStreamUrl, finalTitle, user.name);
  }
  const room = {
    id: 'room-' + crypto.randomBytes(4).toString('hex'),
    name: finalName,
    contentId: useCustom ? 'custom' : catalogMatch.id,
    contentTitle: finalTitle,
    contentType: contentType === 'match' || contentType === 'film' ? contentType : undefined,
    visibility: visibility === 'private' ? 'private' : 'public',
    ageRestriction: cleanAgeRule,
    inviteCode: generateInviteCode(),
    adminCode: cleanAdminCode,
    adminId: user.id,
    adminIds: [user.id],
    adminName: user.name,
    adminPlatform: useCustom ? '' : catalogMatch.platform,
    streamMedia: initialStreamMedia,
    chatLocked: false,
    mode: ['couple', 'friends', 'family', 'supporters'].includes(mode) ? mode : 'friends',
    createdAt: Date.now(),
    playback: { playing: true, currentTime: 0, duration: catalogMatch ? catalogMatch.durationSec : 7200, updatedAt: Date.now() },
    participants: [
      { id: user.id, name: user.name, role: 'admin', speaking: false, cameraOn: true, micOn: true, micAllowed: true, micRequested: false }
    ],
    kickedUserIds: [],
    messages: [
      {
        id: 'm-' + Date.now(),
        userId: 'system',
        userName: 'Système',
        text: `Room créée par ${user.name} (${finalTitle} • ${formatAgeBadge(cleanAgeRule)}). Destruction automatique à la fin du programme.`,
        ts: Date.now()
      }
    ]
  };
  state.rooms.unshift(room);
  persist();
  res.status(201).json({ room: serializeRoom(room, true, user.id) });
});

app.post('/api/rooms/join-by-code', (req, res) => {
  const { inviteCode, userId, userAge } = req.body || {};
  const user = state.users.find((u) => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Compte cine-supporteurs requis.' });
  const code = String(inviteCode || '').trim().toUpperCase();
  let room = state.rooms.find((r) => r.inviteCode === code);
  let claimedAsAdmin = false;
  if (!room) {
    // Also allow entering directly using a room's Admin Code!
    room = state.rooms.find((r) => {
      ensureRoomAdminMeta(r);
      return r.adminCode === code;
    });
    if (room) claimedAsAdmin = true;
  }
  if (!room) return res.status(404).json({ error: 'Code invalide ou room déjà détruite.' });
  if (room.kickedUserIds.includes(user.id)) {
    return res.status(403).json({ error: 'Vous avez été retiré de cette room par l’administrateur.' });
  }
  ensureRoomAdminMeta(room);
  if (claimedAsAdmin && !room.adminIds.includes(user.id)) {
    room.adminIds.push(user.id);
  }
  if (!claimedAsAdmin) {
    const ageCheck = checkRoomAgeAccess(room, user, userAge);
    if (!ageCheck.ok) {
      return res.status(403).json({
        error: ageCheck.error,
        code: ageCheck.code,
        ageRestriction: ageCheck.ageRestriction,
        roomId: room.id,
        roomName: room.name
      });
    }
  }
  const existing = room.participants.find((p) => p.id === user.id);
  if (!existing) {
    room.participants.push({
      id: user.id,
      name: user.name,
      role: isRoomAdmin(room, user.id) ? 'admin' : 'member',
      speaking: false,
      cameraOn: false,
      micOn: false,
      micAllowed: isRoomAdmin(room, user.id),
      micRequested: false
    });
    if (claimedAsAdmin) {
      room.messages.push({
        id: 'm-' + Date.now(),
        userId: 'system',
        userName: 'Système',
        text: `🛡️ ${user.name} a rejoint la room en tant qu’Administrateur.`,
        ts: Date.now()
      });
    }
    persist();
    broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  } else if (claimedAsAdmin && existing.role !== 'admin') {
    existing.role = 'admin';
    existing.micAllowed = true;
    persist();
    broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  }
  res.json({ room: serializeRoom(room, true, user.id) });
});

app.post('/api/rooms/:roomId/join', (req, res) => {
  const { userId, inviteCode, userAge } = req.body || {};
  const user = state.users.find((u) => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Compte cine-supporteurs requis.' });
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable ou déjà terminée.' });
  if (room.kickedUserIds.includes(user.id)) {
    return res.status(403).json({ error: 'Vous avez été retiré de cette room par l’administrateur.' });
  }
  ensureRoomAdminMeta(room);
  let claimedAsAdmin = false;
  const code = String(inviteCode || '').trim().toUpperCase();
  if (code && code === room.adminCode) {
    claimedAsAdmin = true;
    if (!room.adminIds.includes(user.id)) room.adminIds.push(user.id);
  } else if (room.visibility === 'private' && !isRoomAdmin(room, user.id)) {
    if (code !== room.inviteCode) {
      return res.status(403).json({ error: 'Code d’invitation obligatoire pour une room privée.' });
    }
  }
  if (!claimedAsAdmin) {
    const ageCheck = checkRoomAgeAccess(room, user, userAge);
    if (!ageCheck.ok) {
      return res.status(403).json({
        error: ageCheck.error,
        code: ageCheck.code,
        ageRestriction: ageCheck.ageRestriction,
        roomId: room.id,
        roomName: room.name
      });
    }
  }
  const existing = room.participants.find((p) => p.id === user.id);
  if (!existing) {
    room.participants.push({
      id: user.id,
      name: user.name,
      role: isRoomAdmin(room, user.id) ? 'admin' : 'member',
      speaking: false,
      cameraOn: false,
      micOn: false,
      micAllowed: isRoomAdmin(room, user.id),
      micRequested: false
    });
    persist();
    broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  } else if (claimedAsAdmin && existing.role !== 'admin') {
    existing.role = 'admin';
    existing.micAllowed = true;
    persist();
    broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  }
  res.json({ room: serializeRoom(room, true, user.id) });
});

app.post('/api/rooms/:roomId/claim-admin', (req, res) => {
  const { userId, userName, adminCode } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  ensureRoomAdminMeta(room);
  const code = String(adminCode || '').trim().toUpperCase();
  if (!code || code !== room.adminCode) {
    return res.status(403).json({ error: 'Code Admin incorrect.' });
  }
  if (!userId) return res.status(401).json({ error: 'Compte requis.' });
  if (!room.adminIds.includes(userId)) room.adminIds.push(userId);
  let participant = room.participants.find((p) => p.id === userId);
  if (!participant) {
    const u = state.users.find((x) => x.id === userId);
    participant = {
      id: userId,
      name: (u && u.name) || String(userName || 'Admin').slice(0, 40),
      role: 'admin',
      speaking: false,
      cameraOn: false,
      micOn: true
    };
    room.participants.push(participant);
  } else {
    participant.role = 'admin';
  }
  recordAdminLog(room, participant.id, participant.name, 'claim_admin', 'est devenu Administrateur via le code Admin');
  room.messages.push({
    id: 'm-' + Date.now(),
    userId: 'system',
    userName: 'Administration',
    text: `🛡️ ${participant.name} est devenu Administrateur via le code Admin.`,
    ts: Date.now()
  });
  persist();
  broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  res.json({ ok: true, room: serializeRoom(room, true, userId) });
});

app.post('/api/rooms/:roomId/request-mic', (req, res) => {
  const { userId, userName, cancel } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  if (!userId) return res.status(401).json({ error: 'Compte requis.' });
  if (room.kickedUserIds.includes(userId)) {
    return res.status(403).json({ error: 'Vous avez été retiré de cette room.' });
  }
  let p = room.participants.find((x) => x.id === userId);
  if (!p) {
    const u = state.users.find((x) => x.id === userId);
    p = {
      id: userId,
      name: (u && u.name) || String(userName || 'Spectateur').slice(0, 40),
      role: isRoomAdmin(room, userId) ? 'admin' : 'member',
      speaking: false,
      cameraOn: false,
      micOn: false,
      micAllowed: isRoomAdmin(room, userId),
      micRequested: false
    };
    room.participants.push(p);
  }
  if (isRoomAdmin(room, userId) || p.micAllowed) {
    p.micAllowed = true;
    p.micRequested = false;
    return res.json({ ok: true, allowed: true, room: serializeRoom(room, true, userId) });
  }
  p.micRequested = !Boolean(cancel);
  persist();
  if (p.micRequested) {
    broadcastToRoom(room.id, { type: 'mic_request', roomId: room.id, userId: p.id, userName: p.name });
  }
  broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  res.json({ ok: true, requested: p.micRequested, room: serializeRoom(room, true, userId) });
});

app.post('/api/rooms/:roomId/admin-action', (req, res) => {
  const { adminId, action, targetUserId } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  if (!isRoomAdmin(room, adminId)) {
    return res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
  }
  const actorName = getActorName(room, adminId, 'Admin');
  if (action === 'approve_mic' && targetUserId) {
    const p = room.participants.find((x) => x.id === targetUserId);
    if (!p) return res.status(404).json({ error: 'Participant introuvable.' });
    p.micAllowed = true;
    p.micRequested = false;
    broadcastToRoom(room.id, { type: 'mic_permission', roomId: room.id, targetUserId, allowed: true, actorName });
    recordAdminLog(room, adminId, actorName, 'approve_mic', `a autorisé ${p.name} à activer le micro`);
    room.messages.push({
      id: 'm-' + Date.now(),
      userId: 'system',
      userName: 'Administration',
      text: `🎤 ${actorName} (Admin) a autorisé ${p.name} à prendre la parole.`,
      ts: Date.now()
    });
  } else if (action === 'deny_mic' && targetUserId) {
    const p = room.participants.find((x) => x.id === targetUserId);
    const targetName = p ? p.name : 'un participant';
    if (p) {
      p.micAllowed = false;
      p.micRequested = false;
      p.speaking = false;
      p.micOn = false;
    }
    broadcastToRoom(room.id, { type: 'mic_permission', roomId: room.id, targetUserId, allowed: false, actorName });
    recordAdminLog(room, adminId, actorName, 'deny_mic', `a refusé la demande de parole de ${targetName}`);
  } else if (action === 'mute_user' && targetUserId) {
    const p = room.participants.find((x) => x.id === targetUserId);
    const targetName = p ? p.name : 'un participant';
    if (p) {
      p.speaking = false;
      p.micOn = false;
      if (!isRoomAdmin(room, targetUserId)) {
        p.micAllowed = false;
        p.micRequested = false;
      }
    }
    broadcastToRoom(room.id, { type: 'admin_mute', roomId: room.id, targetUserId, actorName });
    recordAdminLog(room, adminId, actorName, 'mute_user', `a coupé le micro et retiré la parole à ${targetName}`);
    room.messages.push({
      id: 'm-' + Date.now(),
      userId: 'system',
      userName: 'Administration',
      text: `🔇 ${actorName} (Admin) a coupé le micro de ${targetName}.`,
      ts: Date.now()
    });
  } else if (action === 'mute_all') {
    for (const p of room.participants) {
      if (!isRoomAdmin(room, p.id)) {
        p.speaking = false;
        p.micOn = false;
        p.micAllowed = false;
        p.micRequested = false;
      }
    }
    broadcastToRoom(room.id, { type: 'admin_mute', roomId: room.id, targetUserId: '*', excludeAdmins: room.adminIds, actorName });
    recordAdminLog(room, adminId, actorName, 'mute_all', 'a coupé et verrouillé tous les micros');
    room.messages.push({
      id: 'm-' + Date.now(),
      userId: 'system',
      userName: 'Administration',
      text: `🔇 ${actorName} (Admin) a coupé tous les micros des participants.`,
      ts: Date.now()
    });
  } else if (action === 'toggle_chat_lock') {
    room.chatLocked = !room.chatLocked;
    recordAdminLog(room, adminId, actorName, 'toggle_chat_lock', room.chatLocked ? 'a mis le chat en pause' : 'a rouvert le chat à tous');
    room.messages.push({
      id: 'm-' + Date.now(),
      userId: 'system',
      userName: 'Administration',
      text: room.chatLocked ? `🔒 ${actorName} (Admin) a mis le chat en pause.` : `💬 ${actorName} (Admin) a rouvert le chat à tous !`,
      ts: Date.now()
    });
  } else if (action === 'make_admin' && targetUserId) {
    ensureRoomAdminMeta(room);
    const p = room.participants.find((x) => x.id === targetUserId);
    if (!p) return res.status(404).json({ error: 'Participant introuvable.' });
    if (!room.adminIds.includes(targetUserId)) room.adminIds.push(targetUserId);
    p.role = 'admin';
    p.micAllowed = true;
    p.micRequested = false;
    recordAdminLog(room, adminId, actorName, 'make_admin', `a donné le rôle Admin à ${p.name}`);
    room.messages.push({
      id: 'm-' + Date.now(),
      userId: 'system',
      userName: 'Administration',
      text: `⭐ ${actorName} (Admin) a nommé ${p.name} Administrateur !`,
      ts: Date.now()
    });
  } else if (action === 'set_age_restriction') {
    const nextRule = normalizeAgeRestriction(req.body.ageRestriction);
    room.ageRestriction = nextRule;
    recordAdminLog(room, adminId, actorName, 'set_age_restriction', `a réglé la limite d’âge sur ${formatAgeBadge(nextRule)}`);
    room.messages.push({
      id: 'm-' + Date.now(),
      userId: 'system',
      userName: 'Administration',
      text: `🛡️ ${actorName} (Admin) a changé l’accès de la room : ${formatAgeBadge(nextRule)}.`,
      ts: Date.now()
    });
  } else {
    return res.status(400).json({ error: 'Action admin inconnue.' });
  }
  persist();
  broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  res.json({ ok: true, room: serializeRoom(room, true, adminId) });
});

app.post('/api/rooms/:roomId/chat', (req, res) => {
  const { userId, userName, text } = req.body || {};
  const cleanText = String(text || '').trim().slice(0, 280);
  if (!cleanText) return res.status(400).json({ error: 'Message vide.' });
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  if (userId && room.kickedUserIds.includes(userId)) {
    return res.status(403).json({ error: 'Vous avez été retiré de cette room.' });
  }
  if (room.chatLocked && !isRoomAdmin(room, userId)) {
    return res.status(403).json({ error: 'Le chat est temporairement bloqué par l’administrateur.' });
  }
  let participant = room.participants.find((p) => p.id === userId);
  if (!participant) {
    const user = state.users.find((u) => u.id === userId);
    const name = (user && user.name) || String(userName || 'Spectateur').trim().slice(0, 40) || 'Spectateur';
    participant = {
      id: userId || ('guest-' + crypto.randomBytes(3).toString('hex')),
      name,
      role: isRoomAdmin(room, userId) ? 'admin' : 'member',
      speaking: false,
      cameraOn: false,
      micOn: true
    };
    room.participants.push(participant);
  }
  room.messages.push({
    id: 'm-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6),
    userId: participant.id,
    userName: participant.name,
    text: cleanText,
    ts: Date.now()
  });
  if (room.messages.length > 100) room.messages = room.messages.slice(-100);
  persist();
  broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  res.json({ ok: true, room: serializeRoom(room, true, userId) });
});

app.post('/api/rooms/:roomId/kick', (req, res) => {
  const { adminId, targetUserId } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  if (!isRoomAdmin(room, adminId)) {
    return res.status(403).json({ error: 'Seul l’administrateur peut retirer un participant.' });
  }
  if (isRoomAdmin(room, targetUserId)) {
    return res.status(400).json({ error: 'Impossible de retirer un administrateur.' });
  }
  const actorName = getActorName(room, adminId, 'Admin');
  const target = room.participants.find((p) => p.id === targetUserId);
  const targetName = target ? target.name : 'un participant';
  room.participants = room.participants.filter((p) => p.id !== targetUserId);
  if (!room.kickedUserIds.includes(targetUserId)) room.kickedUserIds.push(targetUserId);
  recordAdminLog(room, adminId, actorName, 'kick', `a retiré ${targetName} de la room`);
  room.messages.push({
    id: 'm-' + Date.now(),
    userId: 'system',
    userName: 'Modération',
    text: `🚫 ${actorName} (Admin) a retiré ${targetName} de la room.`,
    ts: Date.now()
  });
  persist();
  broadcastToRoom(room.id, { type: 'user_kicked', userId: targetUserId, actorName });
  broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  res.json({ room: serializeRoom(room, true, adminId) });
});

app.post('/api/rooms/:roomId/screen-frame', express.json({ limit: '4mb' }), (req, res) => {
  const { userId, dataUrl, active } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  const participant = room.participants.find((p) => p.id === userId);
  if (!participant) return res.status(403).json({ error: 'Participant non autorisé.' });
  if (room.adminId !== userId) {
    return res.status(403).json({ error: 'Seul le créateur de la room peut partager son écran.' });
  }
  if (active === false) {
    room.screenSharerId = null;
    room.screenSharerName = null;
    broadcastToRoom(room.id, { type: 'screen_frame', roomId: room.id, active: false });
    return res.json({ ok: true });
  }
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg;base64,')) {
    return res.status(400).json({ error: 'Image JPEG base64 requise.' });
  }
  room.screenSharerId = participant.id;
  room.screenSharerName = participant.name;
  broadcastToRoom(room.id, {
    type: 'screen_frame',
    roomId: room.id,
    active: true,
    sharerName: participant.name,
    dataUrl
  });
  res.json({ ok: true });
});

app.post('/api/rooms/:roomId/screen-bin', express.raw({ type: 'application/octet-stream', limit: '2mb' }), (req, res) => {
  const userId = String(req.query.userId || '');
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).end();
  const participant = room.participants.find((p) => p.id === userId);
  if (!participant) return res.status(403).end();
  if (room.adminId !== userId) return res.status(403).end();
  if (!Buffer.isBuffer(req.body) || req.body.length < 100) return res.status(400).end();

  room.screenSharerId = participant.id;
  room.screenSharerName = participant.name;
  const clients = roomSockets.get(room.id);
  if (clients) {
    for (const client of clients) {
      if (client.readyState === 1 && client.userId !== userId && client.bufferedAmount < 512 * 1024) {
        client.send(req.body, { binary: true });
      }
    }
  }
  res.status(200).send('ok');
});

app.post('/api/rooms/:roomId/screen-audio', express.json({ limit: '2mb' }), (req, res) => {
  const { userId, pcmBase64, sampleRate } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  if (room.adminId !== userId) {
    return res.status(403).json({ error: 'Seul le créateur de la room peut partager le son.' });
  }
  const clients = roomSockets.get(room.id);
  if (clients && typeof pcmBase64 === 'string' && pcmBase64.length > 0) {
    const payload = JSON.stringify({
      type: 'screen_audio',
      roomId: room.id,
      fromUserId: userId,
      pcmBase64,
      sampleRate: Number(sampleRate) || 16000
    });
    for (const client of clients) {
      if (client.readyState === 1 && client.userId !== userId) {
        client.send(payload);
      }
    }
  }
  res.json({ ok: true });
});

app.post('/api/rooms/:roomId/stream-url', (req, res) => {
  const { userId, url, title, active } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  if (room.adminId !== userId) {
    return res.status(403).json({ error: 'Seul le créateur de la room peut lancer ou modifier un lien streaming.' });
  }
  const actorName = getActorName(room, userId, room.adminName || 'Admin');
  if (active === false || !String(url || '').trim()) {
    room.streamMedia = null;
    recordAdminLog(room, userId, actorName, 'stream_stop', 'a arrêté le lien streaming');
    persist();
    broadcastToRoom(room.id, { type: 'stream_media', roomId: room.id, streamMedia: null });
    broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
    return res.json({ ok: true, room: serializeRoom(room, true, userId) });
  }
  const sm = buildStreamMedia(url, title || room.contentTitle || room.name, actorName);
  if (!sm) {
    return res.status(400).json({ error: 'Lien invalide. Entrez un lien https:// (YouTube, MP4, M3U8 ou lecteur streaming).' });
  }
  room.streamMedia = sm;
  recordAdminLog(room, userId, actorName, 'stream_start', `a lancé le streaming « ${sm.title || sm.kind} »`);
  persist();
  broadcastToRoom(room.id, { type: 'stream_media', roomId: room.id, streamMedia: sm });
  broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
  res.json({ ok: true, room: serializeRoom(room, true, userId) });
});

app.post('/api/rooms/:roomId/end', (req, res) => {
  const { adminId } = req.body || {};
  const room = state.rooms.find((r) => r.id === req.params.roomId);
  if (!room) return res.status(404).json({ error: 'Room introuvable.' });
  if (!isRoomAdmin(room, adminId)) {
    return res.status(403).json({ error: 'Seul l’administrateur peut terminer le programme.' });
  }
  destroyRoom(room.id, 'Le film/match est terminé. La room a été détruite automatiquement.');
  res.json({ destroyed: true });
});

// WebSocket realtime handlers
wss.on('connection', (ws) => {
  let joinedRoomId = null;

  ws.on('message', (raw, isBinary) => {
    if (isBinary) {
      if (!joinedRoomId) return;
      const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      if (buf.length < 2) return;
      const kind = buf[0]; // 1 = JPEG video, 2 = screen audio, 3 = live mic voice, 4 = square cam
      if (kind === 1 || kind === 2) {
        const room = state.rooms.find((r) => r.id === joinedRoomId);
        if (!room || room.adminId !== ws.userId) return; // Creator-only screen share!
      }
      if (kind === 3) {
        const room = state.rooms.find((r) => r.id === joinedRoomId);
        if (!room || !canUserSpeak(room, ws.userId)) return; // Enforce mic permission!
      }
      if (kind === 1 && !ws.isScreenSharer) {
        const room = state.rooms.find((r) => r.id === joinedRoomId);
        if (room) {
          ws.isScreenSharer = true;
          const participant = room.participants.find((p) => p.id === ws.userId);
          room.screenSharerId = ws.userId || room.adminId;
          room.screenSharerName = participant ? participant.name : room.adminName;
        }
      }
      const clients = roomSockets.get(joinedRoomId);
      if (!clients) return;
      const limit = kind === 1 ? 256 * 1024 : 64 * 1024;
      for (const client of clients) {
        if (client !== ws && client.readyState === 1 && client.userId !== ws.userId && client.bufferedAmount < limit) {
          client.send(buf, { binary: true });
        }
      }
      return;
    }

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'subscribe' && msg.roomId) {
      const room = state.rooms.find((r) => r.id === msg.roomId);
      if (room && normalizeAgeRestriction(room.ageRestriction) !== 'all') {
        const alreadyIn = msg.userId && room.participants.some((p) => p.id === msg.userId);
        if (!alreadyIn && !isRoomAdmin(room, msg.userId)) {
          const user = state.users.find((u) => u.id === msg.userId);
          const check = checkRoomAgeAccess(room, user, msg.userAge);
          if (!check.ok) {
            ws.send(JSON.stringify({ type: 'age_rejected', roomId: room.id, error: check.error, ageRestriction: check.ageRestriction }));
            return;
          }
        }
      }
      joinedRoomId = msg.roomId;
      ws.userId = msg.userId || null;
      if (!roomSockets.has(joinedRoomId)) roomSockets.set(joinedRoomId, new Set());
      roomSockets.get(joinedRoomId).add(ws);
      if (room) {
        ws.send(JSON.stringify({ type: 'room_update', room: serializeRoom(room, true, ws.userId) }));
        if (ws.userId) {
          const clients = roomSockets.get(room.id);
          for (const client of clients) {
            if (client !== ws && client.readyState === 1) {
              client.send(JSON.stringify({ type: 'peer_joined', roomId: room.id, userId: ws.userId }));
            }
          }
        }
        if (room.screenSharerId) {
          ws.send(JSON.stringify({
            type: 'screen_share_state',
            roomId: room.id,
            active: true,
            sharerId: room.screenSharerId,
            sharerName: room.screenSharerName
          }));
        }
      } else {
        ws.send(JSON.stringify({ type: 'room_destroyed', roomId: joinedRoomId, reason: 'Cette room n’existe plus.' }));
      }
      return;
    }

    const room = state.rooms.find((r) => r.id === (msg.roomId || joinedRoomId));
    if (!room) return;

    if (msg.type === 'media_state') {
      const participant = room.participants.find((p) => p.id === msg.userId);
      if (!participant) return;
      const allowed = canUserSpeak(room, msg.userId);
      if (typeof msg.cameraOn === 'boolean') participant.cameraOn = msg.cameraOn;
      if (typeof msg.micOn === 'boolean') participant.micOn = allowed ? msg.micOn : false;
      if (typeof msg.speaking === 'boolean') participant.speaking = allowed ? msg.speaking : false;
      broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
      return;
    }

    if (msg.type === 'screen_share_state') {
      const participant = room.participants.find((p) => p.id === msg.userId);
      if (!participant || room.adminId !== msg.userId) return;
      room.screenSharerId = msg.active ? participant.id : null;
      room.screenSharerName = msg.active ? participant.name : null;
      broadcastToRoom(room.id, {
        type: 'screen_share_state',
        roomId: room.id,
        active: Boolean(msg.active),
        sharerId: room.screenSharerId,
        sharerName: room.screenSharerName
      });
      return;
    }

    if (msg.type === 'stream_sync') {
      if (room.adminId !== msg.userId || !room.streamMedia) return;
      room.streamMedia.playing = Boolean(msg.playing);
      room.streamMedia.currentTime = Math.max(0, Number(msg.currentTime) || 0);
      room.streamMedia.updatedAt = Date.now();
      const clients = roomSockets.get(room.id);
      if (clients) {
        const serialized = JSON.stringify({
          type: 'stream_sync',
          roomId: room.id,
          playing: room.streamMedia.playing,
          currentTime: room.streamMedia.currentTime,
          updatedAt: room.streamMedia.updatedAt,
          fromUserId: msg.userId
        });
        for (const client of clients) {
          if (client !== ws && client.readyState === 1) {
            client.send(serialized);
          }
        }
      }
      return;
    }

    if (['webrtc_offer', 'webrtc_answer', 'webrtc_ice', 'webrtc_request_offer'].includes(msg.type)) {
      const clients = roomSockets.get(room.id);
      if (!clients) return;
      const serialized = JSON.stringify(msg);
      for (const client of clients) {
        if (client !== ws && client.readyState === 1) {
          if (!msg.targetUserId || client.userId === msg.targetUserId) {
            client.send(serialized);
          }
        }
      }
      return;
    }

    if (msg.type === 'ping') {
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      return;
    }

    if (msg.type === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 280);
      if (!text) return;
      if (room.chatLocked && !isRoomAdmin(room, msg.userId)) return;
      let participant = room.participants.find((p) => p.id === msg.userId);
      if (!participant) {
        const u = state.users.find((x) => x.id === msg.userId);
        const name = (u && u.name) || String(msg.userName || 'Spectateur').trim().slice(0, 40) || 'Spectateur';
        participant = {
          id: msg.userId || ('guest-' + crypto.randomBytes(3).toString('hex')),
          name,
          role: isRoomAdmin(room, msg.userId) ? 'admin' : 'member',
          speaking: false,
          cameraOn: false,
          micOn: false,
          micAllowed: isRoomAdmin(room, msg.userId),
          micRequested: false
        };
        room.participants.push(participant);
      }
      room.messages.push({
        id: 'm-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6),
        userId: participant.id,
        userName: participant.name,
        text,
        ts: Date.now()
      });
      if (room.messages.length > 100) room.messages = room.messages.slice(-100);
      persist();
      broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
    }

    if (msg.type === 'speaking') {
      const participant = room.participants.find((p) => p.id === msg.userId);
      if (!participant) return;
      const allowed = canUserSpeak(room, msg.userId);
      participant.speaking = allowed ? Boolean(msg.speaking) : false;
      if (participant.speaking) {
        participant.micOn = true;
      }
      broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
    }

    if (msg.type === 'playback' && isRoomAdmin(room, msg.userId)) {
      const now = Date.now();
      const current = typeof msg.currentTime === 'number'
        ? Math.max(0, Math.min(room.playback.duration, msg.currentTime))
        : getEffectiveTime(room);
      room.playback.currentTime = current;
      room.playback.playing = typeof msg.playing === 'boolean' ? msg.playing : room.playback.playing;
      room.playback.updatedAt = now;
      persist();
      broadcastToRoom(room.id, { type: 'room_update', room: serializeRoom(room, true) });
    }
  });

  ws.on('close', () => {
    if (joinedRoomId && roomSockets.has(joinedRoomId)) {
      roomSockets.get(joinedRoomId).delete(ws);
    }
    if (ws.isScreenSharer && joinedRoomId) {
      const room = state.rooms.find((r) => r.id === joinedRoomId);
      if (room && room.screenSharerId === ws.userId) {
        room.screenSharerId = null;
        room.screenSharerName = null;
        broadcastToRoom(room.id, { type: 'screen_frame', roomId: room.id, active: false });
      }
    }
  });
});

const PORT = Number(process.env.PORT) || 8080;
const HOST = (process.env.K_SERVICE || process.env.RENDER || process.env.NODE_ENV === 'production') ? '0.0.0.0' : '127.0.0.1';
server.listen(PORT, HOST, () => {
  console.log(`cine-supporteurs running at http://localhost:${PORT}`);
});
