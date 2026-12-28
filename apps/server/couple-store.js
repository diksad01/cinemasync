const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'couples.json');

let firestoreDb = null;
let cache = null;
let writeTimer = null;

const CURATED_TINDER_DECK = [
  { id: 'tt0110912', title: 'Pulp Fiction', year: '1994', rating: '8.9', genres: ['Crime', 'Drama'], overview: 'Intertwined stories of crime, humor, and redemption in Los Angeles.', poster: null },
  { id: 'tt0338013', title: 'Eternal Sunshine of the Spotless Mind', year: '2004', rating: '8.3', genres: ['Drama', 'Romance', 'Sci-Fi'], overview: 'When their relationship turns sour, a couple undergoes a procedure to erase each other from their memories.', poster: null },
  { id: 'tt0112471', title: 'Before Sunrise', year: '1995', rating: '8.1', genres: ['Drama', 'Romance'], overview: 'A young man and woman meet on a train in Europe and spend one unforgettable evening in Vienna.', poster: null },
  { id: 'tt3783958', title: 'La La Land', year: '2016', rating: '8.0', genres: ['Comedy', 'Drama', 'Romance'], overview: 'An aspiring actress and a jazz musician chase their dreams while falling in love in Los Angeles.', poster: null },
  { id: 'tt1798709', title: 'Her', year: '2013', rating: '8.0', genres: ['Drama', 'Romance', 'Sci-Fi'], overview: 'A lonely writer develops an unlikely relationship with an intelligent operating system.', poster: null },
  { id: 'tt2194499', title: 'About Time', year: '2013', rating: '7.8', genres: ['Comedy', 'Drama', 'Romance'], overview: 'A young man discovers he can travel back in time and uses it to win the heart of the woman he loves.', poster: null },
  { id: 'tt0245429', title: 'Spirited Away', year: '2001', rating: '8.6', genres: ['Animation', 'Adventure', 'Fantasy'], overview: 'A young girl wanders into a world of spirits and must find a way to save her parents.', poster: null },
  { id: 'tt5311514', title: 'Your Name.', year: '2016', rating: '8.4', genres: ['Animation', 'Drama', 'Romance'], overview: 'Two teenagers share a magical connection when they discover they are swapping bodies.', poster: null },
  { id: 'tt0816692', title: 'Interstellar', year: '2014', rating: '8.7', genres: ['Adventure', 'Drama', 'Sci-Fi'], overview: 'Explorers travel through a wormhole in space in an attempt to ensure humanity’s survival.', poster: null },
  { id: 'tt1375666', title: 'Inception', year: '2010', rating: '8.8', genres: ['Action', 'Adventure', 'Sci-Fi'], overview: 'A thief who steals secrets through dream-sharing technology is given the task of planting an idea.', poster: null },
  { id: 'tt6751668', title: 'Parasite', year: '2019', rating: '8.5', genres: ['Drama', 'Thriller'], overview: 'Greed and class discrimination threaten the newly formed symbiotic relationship between two families.', poster: null },
  { id: 'tt8946378', title: 'Knives Out', year: '2019', rating: '7.9', genres: ['Comedy', 'Crime', 'Drama'], overview: 'A detective investigates the death of the patriarch of an eccentric, combative family.', poster: null },
  { id: 'tt4633694', title: 'Spider-Man: Into the Spider-Verse', year: '2018', rating: '8.4', genres: ['Animation', 'Action', 'Adventure'], overview: 'Teen Miles Morales becomes Spider-Man and crosses paths with five counterparts from other dimensions.', poster: null },
  { id: 'tt0211915', title: 'Amélie', year: '2001', rating: '8.3', genres: ['Comedy', 'Romance'], overview: 'A shy waitress in Paris decides to secretly change the lives of those around her for the better.', poster: null },
  { id: 'tt2278388', title: 'The Grand Budapest Hotel', year: '2014', rating: '8.1', genres: ['Adventure', 'Comedy', 'Crime'], overview: 'A concierge and his lobby boy get caught up in the theft of a priceless Renaissance painting.', poster: null },
  { id: 'tt0332280', title: 'The Notebook', year: '2004', rating: '7.8', genres: ['Drama', 'Romance'], overview: 'A poor yet passionate young man falls in love with a rich young woman, giving her a sense of freedom.', poster: null },
  { id: 'tt5052448', title: 'Get Out', year: '2017', rating: '7.8', genres: ['Horror', 'Mystery', 'Thriller'], overview: 'A young man uncovers a disturbing secret when he meets his girlfriend’s family estate.', poster: null },
  { id: 'tt6644200', title: 'A Quiet Place', year: '2018', rating: '7.5', genres: ['Drama', 'Horror', 'Sci-Fi'], overview: 'A family must live in silence to avoid mysterious creatures that hunt by sound.', poster: null },
  { id: 'tt10272386', title: 'The Father', year: '2020', rating: '8.2', genres: ['Drama', 'Mystery'], overview: 'A man refuses all assistance from his daughter as he ages and tries to make sense of his changing reality.', poster: null },
  { id: 'tt6710474', title: 'Everything Everywhere All at Once', year: '2022', rating: '7.8', genres: ['Action', 'Adventure', 'Comedy'], overview: 'An exhausted laundromat owner explores parallel universes to save her family and the multiverse.', poster: null },
  { id: 'tt13238346', title: 'Past Lives', year: '2023', rating: '7.8', genres: ['Drama', 'Romance'], overview: 'Two deeply connected childhood friends are reunited in New York for one fateful week decades later.', poster: null },
  { id: 'tt9484998', title: 'Palm Springs', year: '2020', rating: '7.4', genres: ['Comedy', 'Fantasy', 'Romance'], overview: 'Two wedding guests get stuck in a time loop in Palm Springs and find meaning in each other.', poster: null },
  { id: 'tt0119217', title: 'Good Will Hunting', year: '1997', rating: '8.3', genres: ['Drama', 'Romance'], overview: 'A janitor at M.I.T. has a gift for mathematics, but needs help from a psychologist to find direction.', poster: null },
  { id: 'tt1160419', title: 'Dune', year: '2021', rating: '8.0', genres: ['Action', 'Adventure', 'Sci-Fi'], overview: 'A noble family becomes embroiled in a war for control over the galaxy’s most valuable asset.', poster: null },
];

function emptyCoupleData() {
  return {
    watchlist: [],
    diary: [],
    tinderVotes: {},
    streak: 0,
    lastWatchDate: null,
    totalMinutesWatched: 0,
    partnerNames: [],
    cinemaName: "Pluto Cinema",
    welcomeNote: 'Grab a blanket, Addaulat — your seat is ready tonight.',
    tonightTitle: '',
    nextDateNight: '',
    memories: [],
  };
}

function ensureLocalStore() {
  if (cache) return cache;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DATA_FILE)) {
      cache = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8') || '{}');
    } else {
      cache = {};
    }
  } catch (err) {
    console.warn('[CoupleStore] Failed to load local file:', err.message);
    cache = {};
  }
  return cache;
}

function writeLocalStore() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(async () => {
    writeTimer = null;
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await fs.promises.writeFile(DATA_FILE, JSON.stringify(cache || {}, null, 2), 'utf8');
    } catch (err) {
      console.warn('[CoupleStore] Failed to write local file:', err.message);
    }
  }, 250);
}

function normalizeCoupleData(raw) {
  const base = emptyCoupleData();
  if (!raw || typeof raw !== 'object') return base;
  return {
    watchlist: Array.isArray(raw.watchlist) ? raw.watchlist : [],
    diary: Array.isArray(raw.diary) ? raw.diary : [],
    tinderVotes: raw.tinderVotes && typeof raw.tinderVotes === 'object' ? raw.tinderVotes : {},
    streak: typeof raw.streak === 'number' ? raw.streak : 0,
    lastWatchDate: raw.lastWatchDate || null,
    totalMinutesWatched: typeof raw.totalMinutesWatched === 'number' ? raw.totalMinutesWatched : 0,
    partnerNames: Array.isArray(raw.partnerNames) ? raw.partnerNames : [],
    cinemaName: typeof raw.cinemaName === 'string' && raw.cinemaName.trim() ? raw.cinemaName : base.cinemaName,
    welcomeNote: typeof raw.welcomeNote === 'string' && raw.welcomeNote.trim() ? raw.welcomeNote : base.welcomeNote,
    tonightTitle: typeof raw.tonightTitle === 'string' ? raw.tonightTitle : '',
    nextDateNight: typeof raw.nextDateNight === 'string' ? raw.nextDateNight : '',
    memories: Array.isArray(raw.memories) ? raw.memories : [],
  };
}

function initCoupleStore(db) {
  firestoreDb = db || null;
  ensureLocalStore();
}

async function getCoupleData(roomCode) {
  const code = (roomCode || '').toUpperCase().trim();
  const store = ensureLocalStore();
  if (store[code]) return normalizeCoupleData(store[code]);

  if (firestoreDb) {
    try {
      const doc = await firestoreDb.collection('couples').doc(code).get();
      if (doc.exists) {
        store[code] = normalizeCoupleData(doc.data());
        writeLocalStore();
        return store[code];
      }
    } catch (err) {
      console.warn('[CoupleStore] Firestore read error:', err.message);
    }
  }

  store[code] = emptyCoupleData();
  return store[code];
}

async function saveCoupleData(roomCode, updater) {
  const code = (roomCode || '').toUpperCase().trim();
  const current = await getCoupleData(code);
  const next = normalizeCoupleData(typeof updater === 'function' ? updater(current) : { ...current, ...updater });
  const store = ensureLocalStore();
  store[code] = next;
  writeLocalStore();

  if (firestoreDb) {
    firestoreDb
      .collection('couples')
      .doc(code)
      .set(next, { merge: true })
      .catch((err) => {
        console.warn('[CoupleStore] Firestore write error:', err.message);
      });
  }
  return next;
}

function registerPartnerName(data, name) {
  if (!name) return data.partnerNames;
  const trimmed = name.trim();
  if (!trimmed || data.partnerNames.includes(trimmed)) return data.partnerNames;
  return [...data.partnerNames, trimmed].slice(-10);
}

function computeNextStreak(lastWatchDate, currentStreak) {
  const today = new Date().toISOString().slice(0, 10);
  if (!lastWatchDate) return { streak: 1, lastWatchDate: today };
  if (lastWatchDate === today) return { streak: Math.max(1, currentStreak), lastWatchDate: today };
  const diffDays = Math.round((new Date(today).getTime() - new Date(lastWatchDate).getTime()) / 86400000);
  if (diffDays === 1) return { streak: currentStreak + 1, lastWatchDate: today };
  if (diffDays <= 7) return { streak: Math.max(1, currentStreak), lastWatchDate: today };
  return { streak: 1, lastWatchDate: today };
}

module.exports = {
  CURATED_TINDER_DECK,
  initCoupleStore,
  getCoupleData,
  saveCoupleData,
  registerPartnerName,
  computeNextStreak,
};
