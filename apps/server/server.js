require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const express = require('express');
const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');
const { Server } = require('socket.io');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');
const multer = require('multer');
const fs = require('fs');
const os = require('os');
const admin = require('firebase-admin');
const {
  CURATED_TINDER_DECK,
  initCoupleStore,
  getCoupleData,
  saveCoupleData,
  registerPartnerName,
  computeNextStreak,
} = require('./couple-store');

// ── Mode & Config ────────────────────────────────────────────────
const APP_MODE = (process.env.APP_MODE || 'personal').toLowerCase();
const LAUNCH_DATE = process.env.LAUNCH_DATE ? new Date(process.env.LAUNCH_DATE) : new Date('2026-05-20T00:00:00Z');
const APP_LIVE = process.env.APP_LIVE === 'true';
function isLaunched() {
  if (APP_MODE !== 'saas' || APP_LIVE) return true;
  return new Date() >= LAUNCH_DATE;
}

// ── Firebase Admin ───────────────────────────────────────────────
let db = null;
try {
  let sa = null;
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  } else if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    sa = {
      type: 'service_account',
      project_id: process.env.FIREBASE_PROJECT_ID,
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    };
  }
  if (sa) {
    admin.initializeApp({ credential: admin.credential.cert(sa) });
    db = admin.firestore();
    console.log('[Firestore] Connected');
  } else {
    console.warn('[Firestore] No credentials — using local JSON persistence for couple data');
  }
} catch (e) {
  console.warn('[Firestore] Init failed:', e.message);
}

initCoupleStore(db);

async function persistRoom(code, room) {
  if (!db) return;
  try {
    await db.collection('rooms').doc(code).set({
      videoUrl: room.videoUrl || null,
      videoType: room.videoType || null,
      currentTime: room.currentTime || 0,
      isPlaying: room.isPlaying || false,
      isPermanent: !!room.isPermanent,
      lastUpdate: Date.now(),
    }, { merge: true });
  } catch (e) {
    console.warn('[Firestore] persist error:', e.message);
  }
}

async function loadRoom(code) {
  if (!db) return null;
  try {
    const doc = await db.collection('rooms').doc(code).get();
    if (doc.exists) return doc.data();
  } catch (e) {
    console.warn('[Firestore] load error:', e.message);
  }
  return null;
}

async function deleteRoom(code) {
  if (!db) return;
  try { await db.collection('rooms').doc(code).delete(); } catch {}
}

// ── Setup ────────────────────────────────────────────────────────
const roomFiles = {};
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 4 * 1024 * 1024 * 1024 } });
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] }, maxHttpBufferSize: 2 * 1024 * 1024 });

app.use(cors());
const webDistPath = path.join(__dirname, '..', 'web', 'dist');

// Fast zero-dependency Brotli / Gzip memory cache for hashed Vite bundles & text responses
const COMPRESSIBLE_EXT = /\.(js|css|html|json|svg|txt|xml|ico)$/i;
const compressedAssetCache = new Map();
function sendCompressedStatic(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const cleanUrl = (req.path || '/').split('?')[0];
  if (cleanUrl !== '/' && !COMPRESSIBLE_EXT.test(cleanUrl)) return next();

  const ae = String(req.headers['accept-encoding'] || '');
  const enc = ae.includes('br') ? 'br' : ae.includes('gzip') ? 'gzip' : null;
  if (!enc) return next();

  const relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
  const fullPath = path.resolve(webDistPath, relPath);
  if (!fullPath.startsWith(path.resolve(webDistPath))) return next();

  const cacheKey = `${fullPath}:${enc}`;
  const cached = compressedAssetCache.get(cacheKey);
  const serve = (entry) => {
    res.setHeader('Content-Encoding', enc);
    res.setHeader('Vary', 'Accept-Encoding');
    res.type(path.extname(fullPath));
    if (cleanUrl.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
    return res.send(entry);
  };

  if (cached) return serve(cached);
  fs.readFile(fullPath, (err, raw) => {
    if (err || !raw || raw.length < 512) return next();
    const fn = enc === 'br' ? zlib.brotliCompress : zlib.gzip;
    const opts = enc === 'br'
      ? { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }
      : { level: 6 };
    fn(raw, opts, (cErr, out) => {
      if (cErr || !out) return next();
      if (compressedAssetCache.size < 200) compressedAssetCache.set(cacheKey, out);
      return serve(out);
    });
  });
}

app.use(sendCompressedStatic);
app.use('/assets', express.static(path.join(webDistPath, 'assets'), { maxAge: '1y', immutable: true }));
app.use(express.static(webDistPath, {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html') || filePath.endsWith('manifest.json')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  },
}));
app.use('/api/payment/webhook', express.raw({ type: 'application/json' }));
app.use(express.json({ limit: '2mb' }));

const paymentRoutes = require('./payments');
app.use('/api/payment', paymentRoutes);

const rooms = {};
const permanentRooms = {}; // slug -> true
const FOUNDERS = ['saddiq', 'diksad', 'musaadamsaddiq'];

function isFounder(userName) {
  if (!userName) return false;
  const lower = userName.toLowerCase();
  return FOUNDERS.some(f => lower.includes(f));
}

function createEmptyRoom(saved = null, isPermanent = false) {
  return {
    users: {},
    host: null,
    maxViewers: APP_MODE === 'saas' ? 2 : 10,
    videoUrl: saved?.videoUrl || null,
    videoType: saved?.videoType || null,
    currentTime: saved?.currentTime || 0,
    isPlaying: false,
    lastUpdate: Date.now(),
    pins: [],
    queue: [],
    isPermanent: isPermanent || !!saved?.isPermanent,
    controlMode: 'shared',
    activeStream: null,
    intermission: null,
    subtitle: null,
    bufferingUsers: {},
    camUsers: {},
    readyUsers: {},
    handHolders: {},
  };
}

// ── ICE / TURN cache ─────────────────────────────────────────────
const BASE_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
let meteredCache = { servers: null, expiresAt: 0 };

async function resolveIceServers() {
  const iceServers = [...BASE_STUN_SERVERS];
  let hasTurn = false;

  if (process.env.METERED_DOMAIN && process.env.METERED_API_KEY) {
    if (meteredCache.servers && Date.now() < meteredCache.expiresAt) {
      return { iceServers: meteredCache.servers, hasTurn: true };
    }
    try {
      const url = `https://${process.env.METERED_DOMAIN}/api/v1/turn/credentials?apiKey=${encodeURIComponent(process.env.METERED_API_KEY)}`;
      const r = await axios.get(url, { timeout: 6000 });
      if (Array.isArray(r.data) && r.data.length > 0) {
        const combined = [...BASE_STUN_SERVERS, ...r.data];
        meteredCache = { servers: combined, expiresAt: Date.now() + 30 * 60 * 1000 };
        return { iceServers: combined, hasTurn: true };
      }
    } catch (err) {
      console.warn('[ICE] Metered fetch failed:', err.message);
    }
  }

  if (process.env.TURN_URLS) {
    const urls = process.env.TURN_URLS.split(',').map(u => u.trim()).filter(Boolean);
    if (urls.length > 0) {
      const turnEntry = { urls };
      if (process.env.TURN_USERNAME) turnEntry.username = process.env.TURN_USERNAME;
      if (process.env.TURN_CREDENTIAL) turnEntry.credential = process.env.TURN_CREDENTIAL;
      iceServers.push(turnEntry);
      hasTurn = true;
    }
  }

  return { iceServers, hasTurn };
}

// ── API routes ───────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok', mode: APP_MODE, rooms: Object.keys(rooms).length }));

app.get('/api/config', (req, res) => {
  res.json({
    mode: APP_MODE,
    hasOmdb: !!process.env.OMDB_API_KEY,
    hasTurn: !!(process.env.TURN_URLS || (process.env.METERED_DOMAIN && process.env.METERED_API_KEY)),
  });
});

app.get('/api/ice-servers', async (req, res) => {
  const result = await resolveIceServers();
  res.json(result);
});

const waitlistEmails = new Set();
app.post('/api/waitlist', (req, res) => {
  const { email, source } = req.body || {};
  if (!email || !email.includes('@')) return res.status(400).json({ error: 'Invalid email' });
  const n = email.toLowerCase().trim();
  if (waitlistEmails.has(n)) return res.json({ ok: true, duplicate: true });
  waitlistEmails.add(n);
  console.log(`[Waitlist] ${n} (${source || 'unknown'})`);
  res.json({ ok: true, duplicate: false });
});

app.get('/api/proxy', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).send('url param required');
  try {
    const headers = { 'User-Agent': 'Mozilla/5.0', 'Referer': new URL(url).origin };
    if (req.headers.range) headers['Range'] = req.headers.range;
    const upstream = await axios.get(url, { responseType: 'stream', timeout: 30000, headers });
    ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach(h => {
      if (upstream.headers[h]) res.setHeader(h, upstream.headers[h]);
    });
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(upstream.status);
    upstream.data.pipe(res);
    upstream.data.on('error', () => res.end());
  } catch (err) {
    res.status(500).send('Proxy error: ' + err.message);
  }
});

app.post('/api/upload/:roomCode', upload.single('video'), (req, res) => {
  const code = req.params.roomCode.toUpperCase();
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  if (roomFiles[code]) fs.unlink(roomFiles[code].filePath, () => {});
  roomFiles[code] = {
    filePath: req.file.path,
    fileName: req.file.originalname,
    mimeType: req.file.mimetype || 'video/mp4',
    size: req.file.size,
  };
  io.to(code).emit('sync_url', { url: `/api/stream/${code}`, videoType: 'direct', from: 'upload' });
  io.to(code).emit('room_upload', { fileName: req.file.originalname });
  res.json({ url: `/api/stream/${code}`, fileName: req.file.originalname });
});

app.get('/api/stream/:roomCode', (req, res) => {
  const code = req.params.roomCode.toUpperCase();
  const file = roomFiles[code];
  if (!file) return res.status(404).send('No video for this room');
  const stat = fs.statSync(file.filePath);
  const fileSize = stat.size;
  const range = req.headers.range;
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (range) {
    const [s, e] = range.replace(/bytes=/, '').split('-');
    const start = parseInt(s, 10), end = e ? parseInt(e, 10) : fileSize - 1;
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${fileSize}`, 'Content-Length': end - start + 1 });
    fs.createReadStream(file.filePath, { start, end }).pipe(res);
  } else {
    res.setHeader('Content-Length', fileSize);
    fs.createReadStream(file.filePath).pipe(res);
  }
});

function resolveUrl(src, base) {
  if (!src) return null;
  src = src.trim();
  if (src.startsWith('//')) return 'https:' + src;
  if (src.startsWith('/')) { try { return new URL(base).origin + src; } catch { return src; } }
  if (!src.startsWith('http')) { try { return new URL(src, base).href; } catch { return src; } }
  return src;
}
function looksLikeVideo(u) { return /\.(mp4|webm|mkv|ogv|ogg|m3u8|mov|flv)([\?#]|$)/i.test(u); }
function looksLikeEmbed(u) { return /(youtube\.com\/embed|youtu\.be|vimeo\.com\/video|dailymotion\.com\/embed|streamtape\.com\/e\/|doodstream\.com\/e\/|mixdrop\.co\/e\/|filemoon\.sx\/e\/|embed\.su|rapid-cloud\.co\/e\/|megacloud\.tv\/embed)/i.test(u); }

app.get('/api/extract', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'url param required' });
  try {
    const response = await axios.get(url, {
      timeout: 12000,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Accept': 'text/html,application/xhtml+xml', 'Referer': url },
    });
    const html = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
    const $ = cheerio.load(html);
    let candidates = [];
    $('video[src]').each((_, el) => { const s = $(el).attr('src'); if (s) candidates.push({ u: s, t: 'direct' }); });
    $('video source[src]').each((_, el) => { const s = $(el).attr('src'); if (s) candidates.push({ u: s, t: 'direct' }); });
    $('source[src]').each((_, el) => { const s = $(el).attr('src'); if (s) candidates.push({ u: s, t: 'direct' }); });
    ['data-src', 'data-video', 'data-file', 'data-url', 'data-source', 'data-stream', 'data-hls', 'data-mp4'].forEach(attr => {
      $(`[${attr}]`).each((_, el) => { const s = $(el).attr(attr); if (s && (looksLikeVideo(s) || s.startsWith('http'))) candidates.push({ u: s, t: 'direct' }); });
    });
    ['og:video', 'og:video:url', 'og:video:secure_url', 'twitter:player'].forEach(prop => {
      const v = $(`meta[property="${prop}"],meta[name="${prop}"]`).attr('content');
      if (v) candidates.push({ u: v, t: looksLikeVideo(v) ? 'direct' : 'iframe' });
    });
    $('iframe[src]').each((_, el) => { const s = $(el).attr('src'); if (s && s !== 'about:blank' && s.length > 10) candidates.push({ u: s, t: 'iframe' }); });
    [/['"](https?:\/\/[^'"]+\.(?:mp4|webm|m3u8|mkv)(?:\?[^'"]*)?)['"]/gi, /file\s*:\s*['"]([^'"]+\.(?:mp4|webm|m3u8))['"]/gi].forEach(re => {
      let m;
      while ((m = re.exec(html)) !== null) {
        const u = m[1] || m[0];
        if (u && u.length < 500) candidates.push({ u, t: 'direct' });
      }
    });
    const resolved = candidates.map(c => ({ ...c, u: resolveUrl(c.u, url) })).filter(c => c.u && c.u.startsWith('http'));
    const best = resolved.find(c => c.t === 'direct' && looksLikeVideo(c.u))
      || resolved.find(c => c.t === 'iframe' && looksLikeEmbed(c.u))
      || resolved.find(c => c.t === 'direct')
      || resolved.find(c => c.t === 'iframe');
    if (!best) return res.status(404).json({ error: 'No video found on this page.' });
    res.json({ url: best.u, videoType: best.t });
  } catch (err) {
    res.status(500).json({ error: 'Failed: ' + err.message });
  }
});

app.get('/api/search', async (req, res) => {
  const { q } = req.query;
  if (!q) return res.status(400).json({ error: 'q param required' });
  try {
    const response = await axios.get('https://archive.org/advancedsearch.php', {
      params: { q: `${q} AND mediatype:movies`, fl: 'identifier,title,description,thumb', rows: 24, output: 'json', 'sort[]': 'downloads desc' },
      timeout: 10000,
    });
    const docs = response.data?.response?.docs || [];
    res.json(docs.map(doc => ({
      title: doc.title || doc.identifier,
      identifier: doc.identifier,
      url: `https://archive.org/details/${doc.identifier}`,
      thumbnail: doc.thumb || `https://archive.org/services/img/${doc.identifier}`,
      directUrl: `https://archive.org/download/${doc.identifier}/${doc.identifier}.mp4`,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Search failed: ' + err.message });
  }
});

// ── OMDb proxy endpoints ─────────────────────────────────────────
const OMDB_KEY = process.env.OMDB_API_KEY;

function omdbToMovie(m) {
  return {
    id: m.imdbID,
    imdbId: m.imdbID,
    title: m.Title || 'Untitled',
    year: m.Year ? m.Year.slice(0, 4) : '',
    rating: m.imdbRating && m.imdbRating !== 'N/A' ? m.imdbRating : null,
    votes: 0,
    overview: m.Plot && m.Plot !== 'N/A' ? m.Plot : '',
    poster: m.Poster && m.Poster !== 'N/A' ? m.Poster : null,
    backdrop: null,
    genres: m.Genre ? m.Genre.split(', ') : [],
    runtime: m.Runtime && m.Runtime !== 'N/A' ? m.Runtime : null,
    rated: m.Rated && m.Rated !== 'N/A' ? m.Rated : null,
    director: m.Director && m.Director !== 'N/A' ? m.Director : null,
    actors: m.Actors && m.Actors !== 'N/A' ? m.Actors : null,
    source: 'omdb',
  };
}

app.get('/api/omdb/search', async (req, res) => {
  if (!OMDB_KEY) return res.status(503).json({ error: 'OMDB_API_KEY not set' });
  const { q, page = 1 } = req.query;
  if (!q) return res.status(400).json({ error: 'q required' });
  try {
    const r = await axios.get('https://www.omdbapi.com/', { params: { apikey: OMDB_KEY, s: q, type: 'movie', page }, timeout: 8000 });
    if (r.data.Response === 'False') return res.json({ results: [], total: 0 });
    const ids = (r.data.Search || []).map(m => m.imdbID);
    const details = await Promise.allSettled(ids.slice(0, 10).map(id => axios.get('https://www.omdbapi.com/', { params: { apikey: OMDB_KEY, i: id }, timeout: 6000 })));
    const results = details.filter(d => d.status === 'fulfilled' && d.value.data.Response === 'True').map(d => omdbToMovie(d.value.data));
    res.json({ results, total: parseInt(r.data.totalResults || '0') });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/omdb/movie/:imdbId', async (req, res) => {
  if (!OMDB_KEY) return res.status(503).json({ error: 'OMDB_API_KEY not set' });
  try {
    const r = await axios.get('https://www.omdbapi.com/', { params: { apikey: OMDB_KEY, i: req.params.imdbId, plot: 'full' }, timeout: 8000 });
    if (r.data.Response === 'False') return res.status(404).json({ error: 'Not found' });
    res.json(omdbToMovie(r.data));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/movie/detail', async (req, res) => {
  const { imdbId, title, year } = req.query;
  if (!OMDB_KEY) return res.status(503).json({ error: 'OMDB_API_KEY not set' });
  try {
    const params = imdbId ? { apikey: OMDB_KEY, i: imdbId, plot: 'full' } : { apikey: OMDB_KEY, t: title, y: year, plot: 'full' };
    const r = await axios.get('https://www.omdbapi.com/', { params, timeout: 8000 });
    if (r.data.Response === 'True') return res.json({ ...omdbToMovie(r.data), source: 'omdb' });
    res.status(404).json({ error: 'Movie not found' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/archive/find', async (req, res) => {
  const { title, year } = req.query;
  if (!title) return res.status(400).json({ error: 'title required' });
  try {
    const q = `title:(${title}) AND mediatype:movies${year ? ` AND year:${year}` : ''}`;
    const r = await axios.get('https://archive.org/advancedsearch.php', { params: { q, fl: 'identifier,title', rows: 5, output: 'json' }, timeout: 8000 });
    const docs = r.data?.response?.docs || [];
    if (!docs.length) return res.json({ found: false });
    const id = docs[0].identifier;
    res.json({ found: true, identifier: id, archiveUrl: `https://archive.org/embed/${id}`, directUrl: `https://archive.org/download/${id}/${id}.mp4` });
  } catch {
    res.json({ found: false });
  }
});

// ── Couple Space REST endpoints ──────────────────────────────────
async function buildTinderDeck(genre = 'All') {
  const g = (genre || 'All').trim();
  let deck = [...CURATED_TINDER_DECK];
  if (g && g.toLowerCase() !== 'all') {
    const filtered = deck.filter(m => m.genres.some(mg => mg.toLowerCase().includes(g.toLowerCase())));
    if (filtered.length > 0) deck = filtered;
  }

  if (OMDB_KEY) {
    try {
      const q = g && g.toLowerCase() !== 'all' ? g : 'love';
      const r = await axios.get('https://www.omdbapi.com/', { params: { apikey: OMDB_KEY, s: q, type: 'movie' }, timeout: 6000 });
      if (r.data.Response === 'True' && Array.isArray(r.data.Search)) {
        const ids = r.data.Search.slice(0, 8).map(m => m.imdbID);
        const details = await Promise.allSettled(ids.map(id => axios.get('https://www.omdbapi.com/', { params: { apikey: OMDB_KEY, i: id }, timeout: 5000 })));
        const omdbMovies = details
          .filter(d => d.status === 'fulfilled' && d.value.data.Response === 'True')
          .map(d => omdbToMovie(d.value.data))
          .map(m => ({ id: m.id, title: m.title, year: m.year, rating: m.rating, genres: m.genres, overview: m.overview, poster: m.poster }));
        const seen = new Set(omdbMovies.map(m => m.id));
        deck = [...omdbMovies, ...deck.filter(m => !seen.has(m.id))];
      }
    } catch {}
  }

  return deck;
}

app.get('/api/tinder/deck', async (req, res) => {
  const deck = await buildTinderDeck(req.query.genre);
  res.json(deck);
});

app.get('/api/couple/:roomCode', async (req, res) => {
  const code = req.params.roomCode.toUpperCase().trim();
  const coupleData = await getCoupleData(code);
  const deck = await buildTinderDeck(req.query.genre);
  res.json({ coupleData, deck });
});

app.post('/api/couple/:roomCode/meta', async (req, res) => {
  const code = req.params.roomCode.toUpperCase().trim();
  const { cinemaName, welcomeNote, tonightTitle, nextDateNight } = req.body || {};
  const next = await saveCoupleData(code, (cur) => ({
    ...cur,
    cinemaName: typeof cinemaName === 'string' && cinemaName.trim() ? cinemaName.trim().slice(0, 80) : cur.cinemaName,
    welcomeNote: typeof welcomeNote === 'string' ? welcomeNote.trim().slice(0, 240) : cur.welcomeNote,
    tonightTitle: typeof tonightTitle === 'string' ? tonightTitle.trim().slice(0, 120) : cur.tonightTitle,
    nextDateNight: typeof nextDateNight === 'string' ? nextDateNight.trim().slice(0, 80) : cur.nextDateNight,
  }));
  io.to(code).emit('couple_state', next);
  res.json({ ok: true, coupleData: next });
});

app.get('/api/room/:code', async (req, res) => {
  const code = req.params.code.toUpperCase().trim();
  const room = rooms[code];
  const coupleData = await getCoupleData(code);
  const coupleMeta = {
    cinemaName: coupleData.cinemaName,
    welcomeNote: coupleData.welcomeNote,
    tonightTitle: coupleData.tonightTitle,
    nextDateNight: coupleData.nextDateNight,
    movieNightCount: coupleData.diary.length + 1,
    streak: coupleData.streak,
  };
  if (!room) {
    return res.json({
      roomId: code,
      videoUrl: null,
      videoType: null,
      users: [],
      userCount: 0,
      activeStream: null,
      coupleMeta,
    });
  }
  res.json({
    roomId: code,
    videoUrl: room.videoUrl,
    videoType: room.videoType,
    users: Object.values(room.users),
    userCount: Object.keys(room.users).length,
    activeStream: room.activeStream || null,
    coupleMeta,
  });
});

// ── Permanent room endpoints ─────────────────────────────────────
app.get('/api/check-slug/:slug', (req, res) => {
  const slug = req.params.slug.toLowerCase().trim();
  res.json({ taken: !!permanentRooms[slug] });
});

app.post('/api/create-permanent-room', (req, res) => {
  const { slug, videoUrl, userName } = req.body || {};
  if (!slug || !/^[a-z0-9-]{3,30}$/.test(slug)) return res.status(400).json({ error: 'Invalid slug' });
  const code = slug.toUpperCase();
  if (!rooms[code]) {
    rooms[code] = createEmptyRoom({ videoUrl: videoUrl || null }, true);
  } else {
    rooms[code].isPermanent = true;
  }
  permanentRooms[slug] = true;
  console.log(`[Room] Permanent room ready: ${slug} by ${userName || 'couple'}`);
  res.json({ roomId: slug });
});

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Dynamic Open Graph ticket preview for /join/:code (WhatsApp / iMessage)
app.get('/join/:code', async (req, res) => {
  const idx = path.join(webDistPath, 'index.html');
  if (!fs.existsSync(idx)) return res.status(404).send('Web app not built. Run: npm run build:web');
  try {
    const code = req.params.code.toUpperCase().trim();
    const coupleData = await getCoupleData(code);
    const cinema = (coupleData.cinemaName || "Pluto Cinema").trim();
    const movie = (req.query.movie || coupleData.tonightTitle || '').trim();
    const time = (req.query.time || coupleData.nextDateNight || '').trim();
    const note = (req.query.note || coupleData.welcomeNote || 'Your seat is ready tonight.').trim();

    const ogTitle = movie ? `🎟 ${cinema} — Tonight: ${movie}` : `🎟 ${cinema} — Admit Two`;
    const ogDesc = [time ? `🕒 ${time}` : '', note].filter(Boolean).join(' · ');

    const html = fs.readFileSync(idx, 'utf8');
    const ogTags = [
      `<meta property="og:type" content="website" />`,
      `<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />`,
      `<meta property="og:description" content="${escapeHtmlAttr(ogDesc)}" />`,
      `<meta name="twitter:card" content="summary" />`,
      `<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />`,
      `<meta name="twitter:description" content="${escapeHtmlAttr(ogDesc)}" />`,
    ].join('\n    ');

    const injected = html.replace('</head>', `    ${ogTags}\n  </head>`);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(injected);
  } catch {
    return res.sendFile(idx);
  }
});

// SPA fallback with launch gate
app.get('*', (req, res) => {
  if (req.path === '/' && !isLaunched()) {
    const cs = path.join(webDistPath, 'coming-soon.html');
    if (fs.existsSync(cs)) return res.sendFile(cs);
  }
  const idx = path.join(webDistPath, 'index.html');
  if (fs.existsSync(idx)) res.sendFile(idx);
  else res.status(404).send('Web app not built. Run: npm run build:web');
});

// ── Socket.io ────────────────────────────────────────────────────
io.on('connection', (socket) => {
  let currentRoom = null;
  let currentUser = null;
  let currentColor = '#f0c060';

  function canControl(room) {
    if (!room) return false;
    if (room.controlMode !== 'host') return true;
    return room.host === socket.id;
  }

  socket.on('join', async ({ roomCode, userName, userColor, maxViewers }) => {
    if (!roomCode) return;
    const code = roomCode.toUpperCase().trim();
    currentUser = (userName || 'Guest').trim();
    currentColor = userColor || '#f0c060';

    if (!rooms[code]) {
      const saved = await loadRoom(code);
      const isPerm = !!permanentRooms[code.toLowerCase()] || !!saved?.isPermanent;
      rooms[code] = createEmptyRoom(saved, isPerm);
      rooms[code].host = socket.id;
    }

    const room = rooms[code];
    if (APP_MODE === 'saas' && maxViewers) {
      room.maxViewers = Math.max(room.maxViewers || 2, maxViewers);
    } else if (APP_MODE !== 'saas') {
      room.maxViewers = 10;
    }

    const limit = room.maxViewers || 10;
    if (Object.keys(room.users).length >= limit) {
      socket.emit('room_full', { maxViewers: limit });
      return;
    }

    if (!room.host) room.host = socket.id;
    currentRoom = code;
    socket.join(code);
    room.users[socket.id] = { name: currentUser, id: socket.id, color: currentColor, isFounder: isFounder(currentUser) };
    console.log(`[JOIN] ${currentUser} joined ${code} (${Object.keys(room.users).length} users)`);

    const coupleData = await saveCoupleData(code, (cur) => ({
      ...cur,
      partnerNames: registerPartnerName(cur, currentUser),
    }));

    let liveTime = room.currentTime;
    if (room.isPlaying && room.lastUpdate) liveTime += (Date.now() - room.lastUpdate) / 1000;

    socket.emit('room_state', {
      videoUrl: room.videoUrl,
      videoType: room.videoType,
      currentTime: liveTime,
      isPlaying: room.isPlaying,
      users: Object.values(room.users),
      serverTime: Date.now(),
      controlMode: room.controlMode,
      activeStream: room.activeStream,
      intermission: room.intermission,
      subtitle: room.subtitle,
      coupleData,
    });
    socket.to(code).emit('user_joined', { name: currentUser, id: socket.id });
    if (!room.videoUrl && !room.activeStream) socket.to(code).emit('request_state_sync');
    io.to(code).emit('room_users', Object.values(room.users));
    io.to(code).emit('host_info', { hostSocketId: room.host });
  });

  socket.on('sync_ping', ({ clientTime } = {}) => {
    socket.emit('sync_pong', { clientTime: clientTime || Date.now(), serverTime: Date.now() });
  });

  socket.on('control_mode', ({ controlMode }) => {
    if (!currentRoom || !rooms[currentRoom]) return;
    if (rooms[currentRoom].host !== socket.id) return;
    const next = controlMode === 'host' ? 'host' : 'shared';
    rooms[currentRoom].controlMode = next;
    io.to(currentRoom).emit('control_mode', { controlMode: next });
  });

  socket.on('host_kick', ({ targetId }) => {
    if (!currentRoom || !rooms[currentRoom] || rooms[currentRoom].host !== socket.id) return;
    io.to(targetId).emit('kicked');
  });

  socket.on('host_mute', ({ targetId, mute }) => {
    if (!currentRoom || !rooms[currentRoom] || rooms[currentRoom].host !== socket.id) return;
    io.to(targetId).emit('muted', { mute });
  });

  socket.on('chat_msg', ({ message, userName }) => {
    if (!currentRoom) return;
    io.to(currentRoom).emit('chat_msg', {
      message,
      userName: userName || currentUser,
      color: currentColor,
      timestamp: Date.now(),
      id: socket.id,
    });
  });

  socket.on('sync_play', ({ currentTime }) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room || !canControl(room)) return;
    const now = Date.now();
    room.isPlaying = true;
    room.currentTime = currentTime;
    room.lastUpdate = now;
    socket.to(currentRoom).emit('sync_play', { currentTime, from: socket.id, serverTime: now });
    persistRoom(currentRoom, room);
  });

  socket.on('sync_pause', ({ currentTime }) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room || !canControl(room)) return;
    const now = Date.now();
    room.isPlaying = false;
    room.currentTime = currentTime;
    room.lastUpdate = now;
    socket.to(currentRoom).emit('sync_pause', { currentTime, from: socket.id, serverTime: now });
    persistRoom(currentRoom, room);
  });

  socket.on('sync_seek', ({ currentTime }) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room || !canControl(room)) return;
    const now = Date.now();
    room.currentTime = currentTime;
    room.lastUpdate = now;
    socket.to(currentRoom).emit('sync_seek', { currentTime, from: socket.id, serverTime: now });
    persistRoom(currentRoom, room);
  });

  socket.on('sync_url', ({ url, videoType }) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room || !canControl(room)) return;
    room.videoUrl = url;
    room.videoType = videoType;
    room.currentTime = 0;
    room.isPlaying = false;
    room.lastUpdate = Date.now();
    room.subtitle = null;
    socket.to(currentRoom).emit('sync_url', { url, videoType, from: socket.id });
    persistRoom(currentRoom, room);
  });

  socket.on('sync_buffer', ({ buffering }) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    if (!room.bufferingUsers) room.bufferingUsers = {};
    if (buffering) room.bufferingUsers[socket.id] = currentUser || 'Partner';
    else delete room.bufferingUsers[socket.id];
    io.to(currentRoom).emit('sync_buffer', { bufferingUsers: room.bufferingUsers });
  });

  socket.on('subtitle_sync', (sub) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    if (!sub || !sub.vttContent) {
      room.subtitle = null;
      socket.to(currentRoom).emit('subtitle_sync', null);
      return;
    }
    if (sub.vttContent.length > 512 * 1024) return;
    room.subtitle = { name: sub.name || 'Subtitles', vttContent: sub.vttContent };
    socket.to(currentRoom).emit('subtitle_sync', room.subtitle);
  });

  socket.on('reaction', ({ emoji }) => {
    if (currentRoom) io.to(currentRoom).emit('reaction', { emoji, from: currentUser, id: socket.id });
  });
  socket.on('typing', ({ isTyping }) => {
    if (currentRoom) socket.to(currentRoom).emit('typing', { userName: currentUser, isTyping, id: socket.id });
  });
  socket.on('countdown_start', () => {
    if (currentRoom) io.to(currentRoom).emit('countdown_start', { from: currentUser });
  });
  socket.on('queue_add', ({ url, title, type }) => {
    if (currentRoom) socket.to(currentRoom).emit('queue_add', { url, title, type });
  });
  socket.on('queue_sync', ({ queue }) => {
    if (currentRoom) socket.to(currentRoom).emit('queue_sync', { queue });
  });

  // ── Cinema WebRTC Stream signaling (Screen Share / Live Local File) ──
  socket.on('stream_start', ({ mode, title }) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    const info = {
      hostId: socket.id,
      hostName: currentUser || 'Partner',
      mode: mode === 'local' ? 'local' : 'screen',
      title: title || 'Live Stream',
    };
    room.activeStream = info;
    room.videoUrl = null;
    room.videoType = info.mode;
    io.to(currentRoom).emit('stream_start', info);
  });

  socket.on('stream_stop', () => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    if (room.activeStream?.hostId === socket.id || room.host === socket.id) {
      room.activeStream = null;
      io.to(currentRoom).emit('stream_stop');
    }
  });

  socket.on('stream_request', () => {
    const room = currentRoom && rooms[currentRoom];
    if (!room || !room.activeStream?.hostId) return;
    if (room.activeStream.hostId === socket.id) return;
    io.to(room.activeStream.hostId).emit('stream_request', { fromId: socket.id, fromName: currentUser || 'Partner' });
  });

  socket.on('stream_offer', ({ toId, offer }) => {
    if (!toId) return;
    io.to(toId).emit('stream_offer', { fromId: socket.id, fromName: currentUser || 'Host', offer });
  });

  socket.on('stream_answer', ({ toId, answer }) => {
    if (!toId) return;
    io.to(toId).emit('stream_answer', { fromId: socket.id, answer });
  });

  socket.on('stream_ice', ({ toId, candidate }) => {
    if (!toId) return;
    io.to(toId).emit('stream_ice', { fromId: socket.id, candidate });
  });

  // ── Couple Space handlers ──────────────────────────────────────
  socket.on('watchlist_add', async ({ title, platform, url, poster, year }) => {
    if (!currentRoom || !title?.trim()) return;
    const next = await saveCoupleData(currentRoom, (cur) => ({
      ...cur,
      watchlist: [
        {
          id: crypto.randomUUID(),
          title: title.trim(),
          platform: (platform || '').trim(),
          url: (url || '').trim(),
          poster: poster || '',
          year: year || '',
          addedBy: currentUser || 'Partner',
          addedAt: Date.now(),
          watched: false,
        },
        ...cur.watchlist,
      ].slice(0, 200),
    }));
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('watchlist_remove', async ({ id }) => {
    if (!currentRoom || !id) return;
    const next = await saveCoupleData(currentRoom, (cur) => ({
      ...cur,
      watchlist: cur.watchlist.filter(item => item.id !== id),
    }));
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('watchlist_toggle', async ({ id }) => {
    if (!currentRoom || !id) return;
    const next = await saveCoupleData(currentRoom, (cur) => ({
      ...cur,
      watchlist: cur.watchlist.map(item => item.id === id ? { ...item, watched: !item.watched } : item),
    }));
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('diary_add', async ({ title, poster, durationMinutes, rating, note, mood }) => {
    if (!currentRoom || !title?.trim()) return;
    const who = currentUser || 'Partner';
    const mins = Math.max(0, Number(durationMinutes) || 95);
    const next = await saveCoupleData(currentRoom, (cur) => {
      const { streak, lastWatchDate } = computeNextStreak(cur.lastWatchDate, cur.streak);
      const entry = {
        id: crypto.randomUUID(),
        title: title.trim(),
        poster: poster || '',
        watchedAt: Date.now(),
        durationMinutes: mins,
        mood: (mood || '').trim(),
        ratings: rating ? { [who]: Number(rating) } : {},
        notes: note?.trim() ? { [who]: note.trim() } : {},
      };
      return {
        ...cur,
        streak,
        lastWatchDate,
        totalMinutesWatched: cur.totalMinutesWatched + mins,
        diary: [entry, ...cur.diary].slice(0, 200),
      };
    });
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('diary_rate', async ({ id, rating, note }) => {
    if (!currentRoom || !id) return;
    const who = currentUser || 'Partner';
    const next = await saveCoupleData(currentRoom, (cur) => ({
      ...cur,
      diary: cur.diary.map(entry => {
        if (entry.id !== id) return entry;
        return {
          ...entry,
          ratings: rating !== undefined ? { ...entry.ratings, [who]: Number(rating) } : entry.ratings,
          notes: note !== undefined ? { ...entry.notes, [who]: note } : entry.notes,
        };
      }),
    }));
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('tinder_swipe', async ({ movie, liked }) => {
    if (!currentRoom || !movie?.id) return;
    const who = currentUser || socket.id;
    let matchedBy = null;
    const next = await saveCoupleData(currentRoom, (cur) => {
      const prevVotes = cur.tinderVotes[movie.id] || {};
      const updatedMovieVotes = { ...prevVotes, [who]: !!liked };
      const likers = Object.entries(updatedMovieVotes).filter(([, v]) => v).map(([k]) => k);
      if (liked && likers.length >= 2) {
        matchedBy = likers;
      }
      return {
        ...cur,
        tinderVotes: { ...cur.tinderVotes, [movie.id]: updatedMovieVotes },
      };
    });
    io.to(currentRoom).emit('couple_state', next);
    if (matchedBy) {
      io.to(currentRoom).emit('tinder_match', { movie, matchedBy });
    }
  });

  socket.on('intermission_start', ({ reason } = {}) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    const state = {
      active: true,
      byName: currentUser || 'Partner',
      reason: (reason || 'Snack break 🍿').trim(),
      startedAt: Date.now(),
    };
    room.intermission = state;
    room.isPlaying = false;
    room.lastUpdate = Date.now();
    io.to(currentRoom).emit('intermission_start', state);
    io.to(currentRoom).emit('sync_pause', { currentTime: room.currentTime, from: socket.id, serverTime: Date.now() });
  });

  socket.on('intermission_end', () => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    room.intermission = null;
    io.to(currentRoom).emit('intermission_end');
  });

  socket.on('poke', ({ kind } = {}) => {
    if (!currentRoom) return;
    io.to(currentRoom).emit('poke', { from: currentUser || 'Partner', kind: kind || 'heart', timestamp: Date.now() });
  });

  // ── Romantic Cinema Rituals ────────────────────────────────────
  socket.on('couple_meta_update', async ({ cinemaName, welcomeNote, tonightTitle, nextDateNight } = {}) => {
    if (!currentRoom) return;
    const next = await saveCoupleData(currentRoom, (cur) => ({
      ...cur,
      cinemaName: typeof cinemaName === 'string' && cinemaName.trim() ? cinemaName.trim().slice(0, 80) : cur.cinemaName,
      welcomeNote: typeof welcomeNote === 'string' ? welcomeNote.trim().slice(0, 240) : cur.welcomeNote,
      tonightTitle: typeof tonightTitle === 'string' ? tonightTitle.trim().slice(0, 120) : cur.tonightTitle,
      nextDateNight: typeof nextDateNight === 'string' ? nextDateNight.trim().slice(0, 80) : cur.nextDateNight,
    }));
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('memory_add', async ({ caption, movieTitle, timestampSec, imageDataUrl, mood } = {}) => {
    if (!currentRoom || !caption?.trim()) return;
    const safeImg = typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/') && imageDataUrl.length <= 220 * 1024
      ? imageDataUrl
      : '';
    const next = await saveCoupleData(currentRoom, (cur) => ({
      ...cur,
      memories: [
        {
          id: crypto.randomUUID(),
          caption: caption.trim().slice(0, 220),
          movieTitle: (movieTitle || cur.tonightTitle || 'Movie Night').trim().slice(0, 120),
          timestampSec: typeof timestampSec === 'number' ? Math.max(0, Math.round(timestampSec)) : undefined,
          imageDataUrl: safeImg,
          mood: (mood || '').trim().slice(0, 40),
          createdBy: currentUser || 'Partner',
          createdAt: Date.now(),
        },
        ...cur.memories,
      ].slice(0, 100),
    }));
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('memory_remove', async ({ id } = {}) => {
    if (!currentRoom || !id) return;
    const next = await saveCoupleData(currentRoom, (cur) => ({
      ...cur,
      memories: cur.memories.filter((m) => m.id !== id),
    }));
    io.to(currentRoom).emit('couple_state', next);
  });

  socket.on('ready_toggle', ({ ready } = {}) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    if (!room.readyUsers) room.readyUsers = {};
    if (ready) room.readyUsers[socket.id] = currentUser || 'Partner';
    else delete room.readyUsers[socket.id];
    const readyNames = Object.values(room.readyUsers);
    io.to(currentRoom).emit('ready_state', { readyNames });
    if (readyNames.length >= 2) {
      room.readyUsers = {};
      io.to(currentRoom).emit('ready_state', { readyNames: [] });
      io.to(currentRoom).emit('lights_dim_start', { startedAt: Date.now() });
    }
  });

  socket.on('hold_hand', ({ holding } = {}) => {
    const room = currentRoom && rooms[currentRoom];
    if (!room) return;
    if (!room.handHolders) room.handHolders = {};
    if (holding) room.handHolders[socket.id] = currentUser || 'Partner';
    else delete room.handHolders[socket.id];
    io.to(currentRoom).emit('hold_hand_state', { holders: Object.values(room.handHolders) });
  });

  socket.on('touchpoint', ({ label, emoji } = {}) => {
    if (!currentRoom || !label) return;
    io.to(currentRoom).emit('touchpoint', {
      from: currentUser || 'Partner',
      label: String(label).slice(0, 80),
      emoji: String(emoji || '💛').slice(0, 8),
      timestamp: Date.now(),
    });
  });

  socket.on('wheel_spin', ({ items } = {}) => {
    if (!currentRoom || !Array.isArray(items) || items.length < 2) return;
    const clean = items.map((s) => String(s).trim()).filter(Boolean).slice(0, 12);
    if (clean.length < 2) return;
    const winnerIndex = Math.floor(Math.random() * clean.length);
    io.to(currentRoom).emit('wheel_spun', {
      items: clean,
      winnerIndex,
      winner: clean[winnerIndex],
      spunBy: currentUser || 'Partner',
      spunAt: Date.now(),
    });
  });

  // ── Pinned moments ─────────────────────────────────────────────
  socket.on('pin_moment', ({ roomId: rid, time, note }) => {
    const code = (rid || currentRoom || '').toUpperCase();
    if (!code || !rooms[code]) return;
    if (!rooms[code].pins) rooms[code].pins = [];
    const pin = { id: crypto.randomUUID(), userId: socket.id, name: currentUser, time, note: note || '', pinnedAt: Date.now() };
    rooms[code].pins.push(pin);
    io.to(code).emit('moment_pinned', pin);
  });

  socket.on('get_pins', ({ roomId: rid }) => {
    const code = (rid || currentRoom || '').toUpperCase();
    socket.emit('pins_list', { pins: rooms[code]?.pins ?? [] });
  });

  // ── Knock-to-join ──────────────────────────────────────────────
  socket.on('knock', ({ roomId: rid, userName: uName }) => {
    const code = (rid || '').toUpperCase().trim();
    if (!rooms[code] || Object.keys(rooms[code].users).length === 0) {
      socket.emit('knock_accepted');
      return;
    }
    const hostId = rooms[code].host;
    if (hostId) io.to(hostId).emit('knock_request', { fromId: socket.id, fromName: uName });
    else socket.emit('knock_accepted');
    setTimeout(() => socket.emit('knock_expired'), 60000);
  });

  socket.on('knock_respond', ({ toId, accepted }) => {
    io.to(toId).emit(accepted ? 'knock_accepted' : 'knock_declined');
  });

  // ── Face Cam / Voice — WebRTC signaling relay ──────────────────
  socket.on('cam_join', ({ roomId: rid, userName: uName }) => {
    const code = (rid || currentRoom || '').toUpperCase();
    if (!code || !rooms[code]) return;
    if (!rooms[code].camUsers) rooms[code].camUsers = {};
    rooms[code].camUsers[socket.id] = uName || currentUser;
    const existing = Object.entries(rooms[code].camUsers)
      .filter(([id]) => id !== socket.id)
      .map(([id, name]) => ({ id, name }));
    socket.emit('cam_peers', { peers: existing });
    socket.to(code).emit('cam_join', { fromId: socket.id, fromName: uName || currentUser });
  });

  socket.on('cam_offer', ({ toId, offer }) => {
    io.to(toId).emit('cam_offer', { fromId: socket.id, fromName: currentUser, offer });
  });

  socket.on('cam_answer', ({ toId, answer }) => {
    io.to(toId).emit('cam_answer', { fromId: socket.id, answer });
  });

  socket.on('cam_ice', ({ toId, candidate }) => {
    io.to(toId).emit('cam_ice', { fromId: socket.id, candidate });
  });

  socket.on('cam_leave', ({ roomId: rid } = {}) => {
    const code = (rid || currentRoom || '').toUpperCase();
    if (code && rooms[code]?.camUsers) delete rooms[code].camUsers[socket.id];
    if (code) socket.to(code).emit('cam_leave', { fromId: socket.id });
  });

  // ── P2P File sharing — WebRTC signaling ────────────────────────
  socket.on('file_offer', ({ roomId, fileName, fileSize, fileType }) => {
    const code = (roomId || currentRoom || '').toUpperCase();
    if (!code || !rooms[code]) return;
    rooms[code].pendingFile = { fileName, fileSize, fileType, fromId: socket.id };
    socket.to(code).emit('file_offer', { fileName, fileSize, fileType, fromId: socket.id });
  });

  socket.on('file_accepted', ({ fromId }) => {
    io.to(fromId).emit('file_accepted', { byId: socket.id });
  });

  socket.on('file_rejected', ({ fromId }) => {
    io.to(fromId).emit('file_rejected', { byId: socket.id });
  });

  socket.on('webrtc_offer', ({ toId, offer }) => {
    if (toId) io.to(toId).emit('webrtc_offer', { fromId: socket.id, offer });
    else if (currentRoom) socket.to(currentRoom).emit('webrtc_offer', { fromId: socket.id, offer });
  });

  socket.on('webrtc_answer', ({ toId, answer }) => {
    if (toId) io.to(toId).emit('webrtc_answer', { fromId: socket.id, answer });
    else if (currentRoom) socket.to(currentRoom).emit('webrtc_answer', { fromId: socket.id, answer });
  });

  socket.on('webrtc_ice', ({ toId, candidate }) => {
    if (toId) io.to(toId).emit('webrtc_ice', { fromId: socket.id, candidate });
    else if (currentRoom) socket.to(currentRoom).emit('webrtc_ice', { fromId: socket.id, candidate });
  });

  socket.on('webrtc_stop', () => {
    if (currentRoom) socket.to(currentRoom).emit('webrtc_stop', { from: socket.id });
  });

  socket.on('file_transfer_complete', ({ roomId }) => {
    const code = (roomId || currentRoom || '').toUpperCase();
    if (code) {
      socket.to(code).emit('file_transfer_complete');
      if (rooms[code]) delete rooms[code].pendingFile;
    }
  });

  socket.on('file_transfer_progress', ({ toId, progress }) => {
    if (toId) io.to(toId).emit('file_transfer_progress', { progress });
  });

  socket.on('disconnect', () => {
    if (!currentRoom || !rooms[currentRoom]) return;
    const room = rooms[currentRoom];

    if (room.camUsers) {
      delete room.camUsers[socket.id];
      socket.to(currentRoom).emit('cam_leave', { fromId: socket.id });
    }
    if (room.bufferingUsers && room.bufferingUsers[socket.id]) {
      delete room.bufferingUsers[socket.id];
      io.to(currentRoom).emit('sync_buffer', { bufferingUsers: room.bufferingUsers });
    }
    if (room.activeStream?.hostId === socket.id) {
      room.activeStream = null;
      socket.to(currentRoom).emit('stream_stop');
    }
    if (room.readyUsers && room.readyUsers[socket.id]) {
      delete room.readyUsers[socket.id];
      io.to(currentRoom).emit('ready_state', { readyNames: Object.values(room.readyUsers) });
    }
    if (room.handHolders && room.handHolders[socket.id]) {
      delete room.handHolders[socket.id];
      io.to(currentRoom).emit('hold_hand_state', { holders: Object.values(room.handHolders) });
    }

    delete room.users[socket.id];
    io.to(currentRoom).emit('user_left', { name: currentUser, id: socket.id });
    io.to(currentRoom).emit('room_users', Object.values(room.users));

    if (room.host === socket.id) {
      const remaining = Object.keys(room.users);
      room.host = remaining[0] || null;
      if (room.host) io.to(currentRoom).emit('host_info', { hostSocketId: room.host });
    }

    if (Object.keys(room.users).length === 0) {
      if (room.isPermanent) {
        room.isPlaying = false;
        room.intermission = null;
        room.activeStream = null;
        persistRoom(currentRoom, room);
      } else {
        deleteRoom(currentRoom);
        delete rooms[currentRoom];
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`SomniWatch server (${APP_MODE} mode) on port ${PORT}`);
  resolveIceServers().catch(() => {});
});
