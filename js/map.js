// ════════════════════════════════════════════════════════════
//  DROP-OFF MAP  ·  js/map.js   (used on recycle.html)
//
//  FLOW
//  1. Address → coordinates
//       • picked from autofill (Photon, typo-tolerant) → no extra lookup
//       • "📍" button → browser geolocation
//       • typed + Enter → Photon results re-ranked against the typed words
//         (typos + missing accents allowed), then Nominatim, then a relaxed
//         retry; unsure matches show "Did you mean…" buttons
//  2. Coordinates → drop-off points that accept EXACTLY this item
//       • ITEM_SPECS says which OSM tags / kinds of places count per item
//         (book → paper/book containers, book swaps, charity shops — never
//         a plastic-only container); results are filtered with isExactMatch()
//       • 10 km first, 30 km if fewer than 3 places were found
//       • Overpass (complete, often busy) and Nominatim (quick, < 1 s) run at
//         the same time; quick results show first, Overpass upgrades them
//       • a backup Overpass server starts if the main one is slow
//       • results cached in localStorage for 24 h → repeat searches are instant
//  3. Walking distances (FOSSGIS OSRM foot router) refine the ranking.
//       Markers appear straight away with estimates, then update.
// ════════════════════════════════════════════════════════════

let mapInstance   = null;
let resultsLayer  = null;
let searchCounter = 0;          // lets an old search be ignored if a new one starts
let pickedPlace   = null;       // place chosen from autofill / geolocation

const DEFAULT_CENTER = [56.9460, 24.1059];   // Riga
const CACHE_PREFIX   = 'rh_map:';
const CACHE_TTL_MS   = 24 * 60 * 60 * 1000;
const RADIUS_STEPS   = [10000, 30000];

const OVERPASS_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
];

// ── Venue type display config ────────────────────────────────────────────────
const VENUE_TYPES = {
    recycling:    { label: 'Recycling Point',         color: '#4caf82', icon: '♻'  },
    charity:      { label: 'Charity / Donation',      color: '#7b1fa2', icon: '🏪' },
    shelter:      { label: 'Shelter / Donation',      color: '#ab47bc', icon: '🏠' },
    secondhand:   { label: 'Buys Your Items',         color: '#f57c00', icon: '💰' },
    pawnshop:     { label: 'Pawnshop',                color: '#e65100', icon: '🏦' },
    repair:       { label: 'Repair / Buy-back',       color: '#0288d1', icon: '🔧' },
    hazardous:    { label: 'Hazardous Waste Centre',  color: '#c62828', icon: '⚠'  },
    library:      { label: 'Library / Paper Drop',    color: '#388e3c', icon: '📚' },
    bottle_return:{ label: 'Bottle Return',           color: '#00838f', icon: '🍾' }
};

// ── What each item needs: places that accept EXACTLY this item ──────────────
//  tags   → OSM recycling:<tag>=yes values that prove a container / centre takes it
//  venues → other kinds of places that take it (keys of VENUES below)
//  phrases→ Nominatim search words for the quick results
//  tip    → shown when nothing is found nearby
const VENUES = {
    bottle_return:   { filter: '["vending"="bottle_return"]',                      test: t => t.vending === 'bottle_return' },
    public_bookcase: { filter: '["amenity"="public_bookcase"]',                    test: t => t.amenity === 'public_bookcase' },
    used_books:      { filter: '["shop"="books"]["second_hand"~"yes|only"]',       test: t => t.shop === 'books' && /yes|only/.test(t.second_hand || '') },
    charity:         { filter: '["shop"="charity"]',                               test: t => t.shop === 'charity' },
    used_clothes:    { filter: '["shop"="clothes"]["second_hand"~"yes|only"]',     test: t => t.shop === 'clothes' && /yes|only/.test(t.second_hand || '') },
    clothing_bank:   { filter: '["social_facility"="clothing_bank"]',              test: t => t.social_facility === 'clothing_bank' },
    animal_shelter:  { filter: '["amenity"="animal_shelter"]',                     test: t => t.amenity === 'animal_shelter' },
    used_furniture:  { filter: '["shop"="furniture"]["second_hand"~"yes|only"]',   test: t => t.shop === 'furniture' && /yes|only/.test(t.second_hand || '') },
    antiques:        { filter: '["shop"="antiques"]',                              test: t => t.shop === 'antiques' },
    electronics_fix: { filter: '["craft"="electronics_repair"]',                   test: t => t.craft === 'electronics_repair' },
    phone_fix:       { filter: '["shop"="mobile_phone"]["repair"~"yes|only"]',     test: t => t.shop === 'mobile_phone' && /yes|only/.test(t.repair || '') },
    battery_point:   { filter: '["amenity"="waste_disposal"]["waste"~"batteries"]', test: t => t.amenity === 'waste_disposal' && /batteries/.test(t.waste || '') }
};

const ITEM_SPECS = {
    plastic_bottle: { label: 'plastic bottles',   tags: ['plastic_bottles', 'PET', 'plastic', 'plastic_packaging'], venues: ['bottle_return'],
                      phrases: ['recycling point'], tip: 'Shops with a deposit-return machine also take most drink bottles.' },
    plastic_box:    { label: 'plastic containers', tags: ['plastic', 'plastic_packaging'], venues: [],
                      phrases: ['recycling point'], tip: 'Clean plastic packaging usually goes in the yellow/plastic container at home.' },
    glass_bottle:   { label: 'glass bottles',     tags: ['glass_bottles', 'glass'], venues: ['bottle_return'],
                      phrases: ['recycling point'], tip: 'Bottles with a deposit can go back to the shop.' },
    glass_jar:      { label: 'glass jars',        tags: ['glass', 'glass_bottles'], venues: [],
                      phrases: ['recycling point'], tip: 'Jars go in the same container as glass bottles, without lids.' },
    tin_can:        { label: 'cans',              tags: ['cans', 'metal_packaging', 'aluminium', 'metal'], venues: [],
                      phrases: ['recycling point'], tip: 'Food tins usually go in the plastic & metal container at home.' },
    scrap_metal:    { label: 'scrap metal',       tags: ['scrap_metal', 'metal'], venues: [],
                      phrases: ['recycling point'], tip: 'Scrap metal yards and recycling centres accept iron and steel.' },
    book:           { label: 'books',             tags: ['books', 'paper'], venues: ['public_bookcase', 'used_books', 'charity'],
                      phrases: ['recycling point', 'charity shop'], tip: 'Libraries, schools and charity shops often take books in good condition.' },
    newspaper:      { label: 'newspapers',        tags: ['newspaper', 'magazines', 'paper'], venues: [],
                      phrases: ['recycling point'], tip: 'Newspapers go in the blue / paper container at home.' },
    paper:          { label: 'paper',             tags: ['paper', 'newspaper', 'magazines'], venues: [],
                      phrases: ['recycling point'], tip: 'Clean paper goes in the blue / paper container at home.' },
    cardboard:      { label: 'cardboard',         tags: ['cardboard', 'paper_packaging', 'paper'], venues: [],
                      phrases: ['recycling point'], tip: 'Flattened boxes go in the paper container at home.' },
    clothes:        { label: 'clothes',           tags: ['clothes', 'textiles'], venues: ['charity', 'used_clothes', 'clothing_bank'],
                      phrases: ['recycling point', 'charity shop'], tip: 'Charity shops and clothing banks take clean clothes.' },
    shoes:          { label: 'shoes',             tags: ['shoes'], venues: ['charity'],
                      phrases: ['recycling point', 'charity shop'], tip: 'Many charity shops and some shoe stores collect old shoes.' },
    home_textile:   { label: 'home textiles',     tags: ['textiles', 'clothes'], venues: ['charity', 'animal_shelter', 'clothing_bank'],
                      phrases: ['recycling point', 'charity shop'], tip: 'Animal shelters are often happy to get old towels and blankets.' },
    furniture:      { label: 'furniture',         tags: ['furniture', 'wood'], venues: ['used_furniture', 'antiques'],
                      phrases: ['recycling point', 'second hand shop'], tip: 'Your municipality usually has bulky-waste pickup days.' },
    laptop:         { label: 'laptops & electronics', tags: ['electronics', 'computers', 'small_appliances', 'electrical_items', 'electrical_appliances', 'weee'],
                      venues: ['electronics_fix'], phrases: ['recycling point'], tip: 'Shops that sell electronics must take old devices back in the EU.' },
    phone:          { label: 'phones & electronics', tags: ['mobile_phones', 'electronics', 'small_appliances', 'electrical_items', 'weee'],
                      venues: ['electronics_fix', 'phone_fix'], phrases: ['recycling point'], tip: 'Phone shops often collect old phones.' },
    batteries:      { label: 'batteries',         tags: ['batteries'], venues: ['battery_point'],
                      phrases: ['recycling point'], tip: 'Almost every supermarket and electronics shop has a free battery box.' },
    light_bulb:     { label: 'light bulbs',       tags: ['light_bulbs', 'fluorescent_tubes', 'low_energy_bulbs'], venues: [],
                      phrases: ['recycling point'], tip: 'DIY and lighting stores usually collect old bulbs.' },
    writing:        { label: 'pens & pencils',    tags: ['writing_instruments', 'pens'], venues: [],
                      phrases: ['recycling point'], tip: 'Pens and pencils usually go in general waste. Some schools and offices collect pens for recycling.' }
};

// Item name → spec
const ITEM_SPEC_MAP = {
    'plastic bottle': 'plastic_bottle', 'plastic box': 'plastic_box',
    'glass bottle': 'glass_bottle', 'glass jar': 'glass_jar',
    'tin can': 'tin_can',
    'book': 'book', 'newspaper': 'newspaper', 'paper': 'paper', 'cardboard box': 'cardboard',
    'sweater': 'clothes', 'jeans': 'clothes', 'shirts': 'clothes',
    'shoes': 'shoes', 'house textile': 'home_textile',
    'wooden furniture': 'furniture',
    'laptop': 'laptop', 'mobile phone': 'phone',
    'batteries': 'batteries', 'light bulb': 'light_bulb',
    'pens': 'writing', 'pencils': 'writing'
};

// Generic recycling (no item chosen)
ITEM_SPECS.general = { label: 'recyclables', tags: [], venues: [], phrases: ['recycling point'], generic: true,
                       tip: 'Your municipality can tell you where the nearest recycling point is.' };

// Kept for popups: "✓ takes <label>"
const GROUP_LABELS = Object.fromEntries(Object.entries(ITEM_SPECS).map(([k, s]) => [k, s.label]));

// Does this place accept exactly this item?
function isExactMatch(tags, group) {
    const spec = ITEM_SPECS[group];
    if (!spec || !tags) return false;
    if (spec.generic) return tags.amenity === 'recycling' || tags.recycling_type === 'centre';
    if (spec.tags.some(t => tags['recycling:' + t] === 'yes')) return true;
    return spec.venues.some(v => VENUES[v].test(tags));
}

// Overpass filters for a spec
function specFilters(group) {
    const spec = ITEM_SPECS[group] || ITEM_SPECS.general;
    if (spec.generic) return ['["amenity"="recycling"]', '["recycling_type"="centre"]'];
    return [
        ...spec.tags.map(t => `["recycling:${t}"="yes"]`),
        ...spec.venues.map(v => VENUES[v].filter)
    ];
}

// ── Small helpers ────────────────────────────────────────────────────────────
function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function cacheGet(key) {
    try {
        const raw = localStorage.getItem(CACHE_PREFIX + key);
        if (!raw) return null;
        const { t, v } = JSON.parse(raw);
        if (Date.now() - t > CACHE_TTL_MS) { localStorage.removeItem(CACHE_PREFIX + key); return null; }
        return v;
    } catch (_) { return null; }
}

function cacheSet(key, value) {
    const write = () => localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ t: Date.now(), v: value }));
    try { write(); }
    catch (_) {
        // Storage full → drop old map cache entries and try once more
        try {
            Object.keys(localStorage).filter(k => k.startsWith(CACHE_PREFIX + 'ov') || k.startsWith(CACHE_PREFIX + 'q')).forEach(k => localStorage.removeItem(k));
            write();
        } catch (__) { /* ignore */ }
    }
}

async function fetchJSON(url, options = {}, timeoutMs = 8000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    if (options.signal) options.signal.addEventListener('abort', () => ctrl.abort());
    try {
        const res = await fetch(url, { ...options, signal: ctrl.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

// ── Get current item from URL or localStorage ────────────────────────────────
function getCurrentItem() {
    try {
        const params = new URLSearchParams(window.location.search);
        return (params.get('item') || localStorage.getItem('currentItem') || '').toLowerCase();
    } catch (_) { return ''; }
}

// The material chosen on item.html for this item (null if none / stale)
function getChosenMaterial(itemName) {
    try {
        const item = typeof itemDatabase !== 'undefined' ? itemDatabase[itemName] : null;
        const mats = item && typeof materialGroups !== 'undefined' ? materialGroups[item.group] : null;
        return (mats && mats.find(m => m.name === localStorage.getItem('selectedMaterial'))) || null;
    } catch (_) { return null; }
}

// Which places to look for: the item, refined by its material
// (e.g. a laptop's Lithium battery → battery drop-offs, iron → scrap metal)
function getSearchGroup(itemName) {
    let group = ITEM_SPEC_MAP[itemName] || 'general';
    const mat = getChosenMaterial(itemName);
    if (mat?.bin === 'special') group = 'batteries';
    if (mat?.bin === 'scrap')   group = 'scrap_metal';
    return group;
}

// ════════════════════════════════════════════════════════════
//  GEOCODING (address → coordinates)
// ════════════════════════════════════════════════════════════

// ── Fuzzy text helpers (accents ignored, typos allowed) ──────────────────────
function normText(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
}
function textTokens(s) {
    return normText(s).split(/[^a-z0-9]+/).filter(Boolean);
}
// Edit distance where swapping two letters ("rgia" ↔ "riga") counts as one typo
function typoDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
    }
    return d[a.length][b.length];
}
function tokenMatches(qt, words) {
    if (words.includes(qt)) return 1;
    if (/\d/.test(qt)) return 0;                       // house numbers must match exactly
    const max = qt.length <= 3 ? 0 : qt.length <= 5 ? 1 : 2;
    return words.some(w => typoDistance(qt, w) <= max || (qt.length >= 4 && w.startsWith(qt))) ? 0.8 : 0;
}
// How well a found place fits what was typed → { score, missed }
function placeMatch(query, place) {
    const words = textTokens(`${place.main} ${place.sub} ${place.name || ''}`);
    let score = 0, missed = 0;
    for (const qt of textTokens(query)) {
        const m = tokenMatches(qt, words);
        if (m) score += m; else missed++;
    }
    return { score, missed };
}

// Photon (komoot): fast, typo-tolerant, made for autocomplete
async function photonSearch(query, limit = 5, signal) {
    let url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=${limit}`;
    const c = mapInstance ? mapInstance.getCenter() : null;
    if (c) url += `&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}`;
    const data = await fetchJSON(url, { signal }, 6000);
    const seen = new Set();
    const qWords = textTokens(query).filter(t => t.length >= 3);
    return (data.features || []).map(f => {
        const p = f.properties || {};
        const street = [p.street, p.housenumber].filter(Boolean).join(' ');
        // Show the place name first only when the user typed it (e.g. "Origo");
        // otherwise the street address is what they're looking for.
        const typedName = p.name && textTokens(p.name).some(t => qWords.some(q => tokenMatches(q, [t])));
        const main = street
            ? (typedName && p.name !== street ? `${p.name}, ${street}` : street)
            : (p.name || p.city || p.country || query);
        const city = p.city || p.town || p.village || p.district || p.county || '';
        const sub  = [p.postcode, city !== main ? city : '', p.country].filter(Boolean).join(', ');
        return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], main, sub, name: p.name || '' };
    }).filter(p => {
        const k = (p.main + '|' + p.sub).toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

// Nominatim asks for max 1 request per second → space our calls out
let lastNominatimCall = 0;
async function nominatimTurn() {
    const wait = lastNominatimCall + 1100 - Date.now();
    lastNominatimCall = Math.max(Date.now(), lastNominatimCall + 1100);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
}

// Nominatim: strict but very complete — used as the backup
async function nominatimSearch(query, limit = 3) {
    await nominatimTurn();
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=${limit}&addressdetails=1`;
    const data = await fetchJSON(url, { headers: { 'Accept-Language': 'en' } }, 8000);
    return (data || []).map(r => {
        const a = r.address || {};
        const street = [a.road, a.house_number].filter(Boolean).join(' ');
        const city = a.city || a.town || a.village || a.municipality || a.county || '';
        return {
            lat: parseFloat(r.lat), lon: parseFloat(r.lon),
            main: street || r.name || r.display_name.split(',')[0],
            sub: [a.postcode, city, a.country].filter(Boolean).join(', ')
        };
    });
}

// Tries several ways to understand what was typed.
// Returns { lat, lon, main, sub, approximate, alternatives[] } or null.
async function geocode(query) {
    const key = 'geo2:' + query.toLowerCase();
    const cached = cacheGet(key);
    if (cached) return cached;

    // 1. Photon gives several candidates → re-rank them against what was typed
    let photon = [];
    try { photon = await photonSearch(query, 8); } catch (_) {}
    const ranked = photon
        .map((p, i) => ({ ...p, ...placeMatch(query, p), i }))
        .sort((a, b) => a.missed - b.missed || b.score - a.score || a.i - b.i);

    // Other candidates in a different town/postcode (e.g. the same street in another city)
    const alternativesFor = (best, onlyClean) => {
        const seen = new Set([best.sub]);
        return ranked
            .filter(p => p !== best && (!onlyClean || p.missed === 0) && !seen.has(p.sub) && seen.add(p.sub))
            .slice(0, 3)
            .map(({ lat, lon, main, sub }) => ({ lat, lon, main, sub }));
    };
    const finish = (place, approximate, alternatives = []) => {
        const { lat, lon, main, sub } = place;
        const result = { lat, lon, main, sub, approximate, alternatives };
        cacheSet(key, result);
        return result;
    };

    if (ranked.length && ranked[0].missed === 0) return finish(ranked[0], false, alternativesFor(ranked[0], true));

    // 2. Not a clean match → Nominatim (strict, so if it finds it, it's right)
    try {
        const nom = await nominatimSearch(query, 1);
        if (nom.length) return finish(nom[0], false, []);
    } catch (_) {}

    // A guess is only worth showing if at least half of the typed words fit it
    const typedCount = textTokens(query).length;
    const plausible = p => {
        const m = placeMatch(query, p);
        return m.score >= Math.max(1, typedCount / 2);
    };

    // 3. Best fuzzy guess from Photon, flagged so the user can check it
    if (ranked.length && plausible(ranked[0])) return finish(ranked[0], true, alternativesFor(ranked[0], false));

    const attempts = [
        // Relaxed: without house numbers / the first comma part (often the misspelled bit)
        () => {
            const noNumbers = query.replace(/\b\d+[a-z]?\b/gi, '').replace(/\s+/g, ' ').trim();
            return noNumbers && noNumbers !== query ? photonSearch(noNumbers, 1) : [];
        },
        () => {
            const parts = query.split(',').map(s => s.trim()).filter(Boolean);
            return parts.length > 1 ? photonSearch(parts.slice(1).join(', '), 1) : [];
        }
    ];

    for (const attempt of attempts) {
        try {
            const res = await attempt();
            if (res && res.length && plausible(res[0])) return finish(res[0], true, []);
        } catch (_) { /* try the next way */ }
    }
    return null;
}

// ════════════════════════════════════════════════════════════
//  OVERPASS (coordinates → drop-off points)
// ════════════════════════════════════════════════════════════

function buildItemOverpassQuery(group, lat, lon, radius) {
    const filters = specFilters(group);
    const ar = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;
    return `[out:json][timeout:20];\n(\n${filters.map(f => `  nwr${f}${ar};`).join('\n')}\n);\nout center tags qt;`;
}

// Asks the main server; if it hasn't answered in 3 s, asks a backup too
// and uses whichever answers first. Failed servers hand over to the next.
function overpassFetch(query) {
    return new Promise((resolve, reject) => {
        let next = 0, failed = 0, done = false;
        const controllers = [];

        const launch = () => {
            if (done || next >= OVERPASS_ENDPOINTS.length) return;
            const url  = OVERPASS_ENDPOINTS[next++];
            const ctrl = new AbortController();
            controllers.push(ctrl);
            const timer = setTimeout(() => ctrl.abort(), 25000);

            fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query), signal: ctrl.signal })
                .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
                .then(data => {
                    clearTimeout(timer);
                    if (done) return;
                    done = true;
                    controllers.forEach(c => { if (c !== ctrl) c.abort(); });
                    resolve(data);
                })
                .catch(err => {
                    clearTimeout(timer);
                    if (done) return;
                    failed++;
                    if (failed >= OVERPASS_ENDPOINTS.length) { done = true; reject(err); }
                    else launch();
                });
        };

        launch();
        setTimeout(() => { if (!done && next < 2) launch(); }, 3000);
    });
}

// Turns raw OSM elements into clean, de-duplicated places
function cleanElements(elements, lat, lon) {
    const out = [];
    const seen = new Set();
    for (const el of elements) {
        const pLat = el.lat ?? el.center?.lat;
        const pLon = el.lon ?? el.center?.lon;
        if (pLat == null || pLon == null) continue;
        const id = `${el.type}-${el.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ id, lat: pLat, lon: pLon, tags: el.tags || {} });
    }

    // Same place mapped twice (e.g. as a point AND a building) → keep one
    const kept = [];
    for (const p of out) {
        const twin = kept.find(k =>
            haversine(k.lat, k.lon, p.lat, p.lon) < 0.03 &&
            (k.tags.name || '') === (p.tags.name || '') &&
            getVenueType(k.tags) === getVenueType(p.tags));
        if (!twin) kept.push(p);
        else if (Object.keys(p.tags).length > Object.keys(twin.tags).length) twin.tags = p.tags;
    }

    // Keep only the nearest 60 (keeps the cache small)
    return kept
        .map(p => ({ ...p, d: haversine(lat, lon, p.lat, p.lon) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 60)
        .map(({ d, ...p }) => p);
}

// ── Quick source: Nominatim POI search (answers in < 1 s) ────────────────────
// Overpass is the complete source but its public servers are often busy.
// Nominatim knows fewer places, but it is fast — so both run at the same time.
async function quickPlaces(group, lat, lon, radius) {
    const r = Math.min(radius, 15000);
    const dLat = r / 111000;
    const dLon = r / (111000 * Math.cos(lat * Math.PI / 180));
    const viewbox = `${lon - dLon},${lat + dLat},${lon + dLon},${lat - dLat}`;
    const phrases = (ITEM_SPECS[group] || ITEM_SPECS.general).phrases;
    const elements = [];

    for (const phrase of phrases) {
        await nominatimTurn();
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(phrase)}&viewbox=${viewbox}&bounded=1&limit=40&format=jsonv2&extratags=1`;
        const data = await fetchJSON(url, { headers: { 'Accept-Language': 'en' } }, 6000);
        for (const res of data || []) {
            const tags = { ...(res.extratags || {}), [res.category]: res.type };
            if (res.name) tags.name = res.name;
            elements.push({ type: res.osm_type, id: res.osm_id, lat: parseFloat(res.lat), lon: parseFloat(res.lon), tags });
        }
    }
    // Only places that accept exactly this item
    return cleanElements(elements.filter(el => isExactMatch(el.tags, group)), lat, lon)
        .filter(p => haversine(lat, lon, p.lat, p.lon) * 1000 <= radius);
}

// Gets places for one radius. Overpass and the quick search start together;
// whichever brings results first is shown. If Overpass answers after the quick
// results, onUpgrade(fullList) is called so the map can be redrawn.
function fetchPlaces(group, lat, lon, radius, onUpgrade) {
    const key = `v2:${group}:${lat.toFixed(3)}:${lon.toFixed(3)}:${radius}`;
    const cached = cacheGet('ov' + key);
    if (cached) return Promise.resolve(cached);
    const quickCached = cacheGet('q' + key);

    return new Promise((resolve, reject) => {
        let settled = false;
        let overpassState = 'running';   // running | done | failed
        let quickState = 'running';      // running | found | empty | failed
        let emptyTimer = null;

        const finish = (value, isError) => {
            if (settled) return;
            settled = true;
            clearTimeout(emptyTimer);
            isError ? reject(value) : resolve(value);
        };

        // Quick results from an earlier visit → show instantly, Overpass upgrades later
        if (quickCached && quickCached.length) { quickState = 'found'; finish(quickCached); }
        else {
            quickPlaces(group, lat, lon, radius)
                .then(places => {
                    if (places.length) { cacheSet('q' + key, places); quickState = 'found'; finish(places); return; }
                    quickState = 'empty';
                    if (overpassState === 'failed') finish([]);
                    // Nothing quick → wait for Overpass, but not forever
                    else emptyTimer = setTimeout(() => finish([]), 6000);
                })
                .catch(err => {
                    quickState = 'failed';
                    if (overpassState === 'failed') finish(err, true);
                });
        }

        overpassFetch(buildItemOverpassQuery(group, lat, lon, radius))
            .then(data => {
                overpassState = 'done';
                const places = cleanElements((data.elements || []).filter(el => isExactMatch(el.tags, group)), lat, lon);
                cacheSet('ov' + key, places);
                if (!settled) finish(places);
                else if (onUpgrade && places.length) onUpgrade(places);
            })
            .catch(err => {
                overpassState = 'failed';
                if (quickState === 'failed') finish(err, true);
                else if (quickState === 'empty') finish([]);
                // quick still running → it settles the promise
            });
    });
}

// Searches 10 km first, then 30 km if fewer than 3 places were found.
// Only places that accept exactly this item are returned (no "general" fallback).
async function findPlaces(group, lat, lon, onProgress, onUpgrade) {
    let places = [];
    let radius = RADIUS_STEPS[0];
    let final = null;   // which request's late upgrade is still relevant

    const upgradeFor = token => list => { if (final === token && onUpgrade) onUpgrade(list); };

    for (let i = 0; i < RADIUS_STEPS.length; i++) {
        radius = RADIUS_STEPS[i];
        if (i > 0 && onProgress) onProgress(radius);
        const token = {};
        final = token;
        places = await fetchPlaces(group, lat, lon, radius, upgradeFor(token));
        if (places.length >= 3) break;
    }
    return { places, radius, fallback: false };
}

// ── Determine venue type from OSM tags ───────────────────────────────────────
function getVenueType(tags) {
    if (!tags) return 'recycling';
    const s  = tags.shop    || '';
    const a  = tags.amenity || '';
    const sf = tags.social_facility || '';

    if (tags.hazmat === 'yes') return 'hazardous';
    if (a === 'waste_disposal' && (tags.waste === 'hazardous' || tags.waste === 'batteries' || tags.waste === 'electrical')) return 'hazardous';
    if (s === 'pawnbroker') return 'pawnshop';
    if (tags.vending === 'bottle_return') return 'bottle_return';
    if (a === 'library') return 'library';
    if (a === 'animal_shelter') return 'shelter';
    if (sf === 'shelter' || sf === 'clothing_bank') return 'shelter';
    if (tags.repair === 'electronics' || tags.craft === 'electronics_repair' ||
        (s === 'electronics' && tags.repair === 'yes') ||
        s === 'computer_repair' ||
        (s === 'mobile_phone' && tags.repair === 'yes')) return 'repair';
    if (s === 'second_hand' || s === 'vintage' || s === 'consignment' || tags.second_hand === 'yes') return 'secondhand';
    if (s === 'charity') return 'charity';
    if (a === 'waste_disposal') return 'hazardous';
    return 'recycling';
}

// ── Friendly name from OSM tags ──────────────────────────────────────────────
function nameFromTags(tags) {
    return tags.name
        || tags.operator
        || (tags.recycling_type === 'centre'         ? 'Recycling Centre'   : null)
        || (tags.vending        === 'bottle_return'  ? 'Bottle Return'      : null)
        || (tags.shop           === 'charity'        ? 'Charity Shop'       : null)
        || (tags.shop           === 'pawnbroker'     ? 'Pawnshop'           : null)
        || (tags.shop           === 'second_hand'    ? 'Second-hand Shop'   : null)
        || (tags.shop           === 'vintage'        ? 'Vintage Shop'       : null)
        || (tags.amenity        === 'library'        ? 'Library'            : null)
        || (tags.amenity        === 'animal_shelter' ? 'Animal Shelter'     : null)
        || (tags.social_facility === 'shelter'       ? 'Homeless Shelter'   : null)
        || (tags.social_facility === 'clothing_bank' ? 'Clothing Bank'      : null)
        || (tags.repair         === 'electronics'    ? 'Electronics Repair' : null)
        || (tags.craft          === 'electronics_repair' ? 'Electronics Repair' : null)
        || (tags.amenity        === 'waste_disposal' ? 'Hazardous Waste'    : null)
        || (tags.amenity        === 'recycling'      ? 'Recycling Point'    : null)
        || 'Drop-off Point';
}

// ════════════════════════════════════════════════════════════
//  DISTANCES
// ════════════════════════════════════════════════════════════

function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Real walking distances (metres) from the FOSSGIS foot router, or null
async function getWalkingDistances(userLat, userLon, points) {
    if (!points.length) return null;
    const coords = [[userLon, userLat], ...points.map(p => [p.lon, p.lat])]
        .map(c => `${c[0].toFixed(6)},${c[1].toFixed(6)}`).join(';');
    try {
        const data = await fetchJSON(
            `https://routing.openstreetmap.de/routed-foot/table/v1/driving/${coords}?sources=0&annotations=distance`,
            {}, 10000);
        if (data.code === 'Ok' && data.distances?.[0]) {
            const d = data.distances[0].slice(1);
            if (d.every(v => v != null)) return d;
        }
    } catch (_) {}
    return null;
}

function fmtDist(metres) {
    if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
    return `${(metres / 1000).toFixed(metres < 10000 ? 1 : 0)} km`;
}

function fmtHours(raw) {
    if (!raw) return null;
    return raw
        .replace(/Mo/g, 'Mon').replace(/Tu/g, 'Tue').replace(/We/g, 'Wed')
        .replace(/Th/g, 'Thu').replace(/Fr/g, 'Fri').replace(/Sa/g, 'Sat')
        .replace(/Su/g, 'Sun').replace(/PH/g, 'Public holidays').replace(/off/g, 'closed');
}

// ════════════════════════════════════════════════════════════
//  MAP UI
// ════════════════════════════════════════════════════════════

function initDefaultMap() {
    const mapDiv = document.getElementById('map');
    if (!mapDiv || mapInstance) return;
    mapInstance = L.map('map', { zoomControl: false, attributionControl: false })
        .setView(DEFAULT_CENTER, 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(mapInstance);
    resultsLayer = L.layerGroup().addTo(mapInstance);
}

let mapControlsAdded = false;
function revealMap() {
    const overlay = document.getElementById('mapOverlay');
    const wrapper = document.getElementById('mapWrapper');
    if (overlay) overlay.classList.add('revealed');
    if (wrapper) wrapper.classList.add('map-revealed');
    if (mapInstance && !mapControlsAdded) {
        L.control.zoom({ position: 'topright' }).addTo(mapInstance);
        L.control.attribution({ prefix: false })
            .addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>')
            .addTo(mapInstance);
        mapControlsAdded = true;
    }
    setTimeout(() => { if (mapInstance) mapInstance.invalidateSize(); }, 580);
}

function showAddressOverlay() {
    const overlay = document.getElementById('mapOverlay');
    const wrapper = document.getElementById('mapWrapper');
    if (overlay) overlay.classList.remove('revealed');
    if (wrapper) wrapper.classList.remove('map-revealed');
    const input = document.getElementById('addressInput');
    if (input) setTimeout(() => { input.focus(); input.select(); }, 300);
}

// Message bar at the top of the map: kind = loading | info | warn | error
function setMapStatus(html, kind = 'info', actions = []) {
    const wrapper = document.getElementById('mapWrapper');
    if (!wrapper) return;
    let bar = document.getElementById('mapStatus');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'mapStatus';
        bar.className = 'map-status';
        bar.setAttribute('role', 'status');
        bar.setAttribute('aria-live', 'polite');
        wrapper.appendChild(bar);
    }
    if (!html) { bar.classList.remove('show'); return; }

    bar.className = `map-status show map-status-${kind}`;
    const spinner = kind === 'loading' ? '<span class="map-spinner"></span>' : '';
    bar.innerHTML = `${spinner}<div class="map-status-text">${html}</div>
        ${actions.length ? `<div class="map-status-actions">${actions.map((a, i) =>
            a.href ? `<a href="${a.href}" target="_blank" rel="noopener" class="map-status-btn">${a.label}</a>`
                   : `<button type="button" class="map-status-btn" data-i="${i}">${a.label}</button>`).join('')}</div>` : ''}
        ${kind !== 'loading' ? '<button type="button" class="map-status-close" aria-label="Close">×</button>' : ''}`;
    bar.querySelectorAll('button[data-i]').forEach(b => b.addEventListener('click', () => actions[+b.dataset.i].onClick()));
    const closeBtn = bar.querySelector('.map-status-close');
    if (closeBtn) closeBtn.addEventListener('click', () => bar.classList.remove('show'));
}

function setBusy(busy) {
    const btn = document.querySelector('.map-find-btn');
    if (btn) btn.disabled = busy;
    const loc = document.querySelector('.map-locate-btn');
    if (loc) loc.disabled = busy;
}

function buildPopup(index, place, group, venueType, userLat, userLon) {
    const vt   = VENUE_TYPES[venueType] || VENUE_TYPES.recycling;
    const tags = place.tags;

    const accepts = Object.keys(tags)
        .filter(k => k.startsWith('recycling:') && tags[k] === 'yes')
        .map(k => k.replace('recycling:', '').replace(/_/g, ' '))
        .join(', ');

    const hours    = fmtHours(tags.opening_hours);
    const phone    = tags.phone || tags['contact:phone'];
    const website  = tags.website || tags['contact:website'];
    const addr     = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
    const directions = `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${userLat}%2C${userLon}%3B${place.lat}%2C${place.lon}`;

    let html = `<b style="font-size:13px">${index}. ${esc(nameFromTags(tags))}</b>`;
    html += `<br><span style="background:${vt.color};color:#fff;padding:1px 7px;border-radius:8px;font-size:11px">${vt.icon} ${vt.label}</span>`;
    if (place.exact) html += ` <span style="color:#2a7a2a;font-size:11px;font-weight:700">✓ takes ${GROUP_LABELS[group] || 'this item'}</span>`;

    if (addr)          html += `<br><span style="color:#555">📍 ${esc(addr)}</span>`;
    if (tags.operator) html += `<br><span style="color:#555">🏢 ${esc(tags.operator)}</span>`;

    html += place.walkExact
        ? `<br><span style="color:#2a7a2a;font-weight:600">🚶 ${fmtDist(place.dist)} walking</span>`
        : `<br><span style="color:#2a7a2a;font-weight:600">📏 about ${fmtDist(place.dist)} away</span>`;

    html += hours
        ? `<br><span style="color:#7a5a00">🕐 ${esc(hours)}</span>`
        : `<br><span style="color:#aaa;font-size:11px">Hours: not listed</span>`;

    if (accepts) html += `<br><small style="color:#444">♻ Accepts: ${esc(accepts)}</small>`;
    if (phone)   html += `<br><small>📞 ${esc(phone)}</small>`;
    if (website && /^https?:\/\//i.test(website)) html += `<br><small>🌐 <a href="${esc(website)}" target="_blank" rel="noopener">website</a></small>`;
    html += `<br><small><a href="${directions}" target="_blank" rel="noopener">➜ Directions</a></small>`;
    return html;
}

function renderMarkers(user, places, group) {
    if (!mapInstance) return;
    resultsLayer.clearLayers();

    const userIcon = L.divIcon({
        html: `<div style="width:14px;height:14px;background:#3a9ec4;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.35)"></div>`,
        iconSize: [14, 14], iconAnchor: [7, 7], className: ''
    });
    L.marker([user.lat, user.lon], { icon: userIcon, zIndexOffset: 1000 })
        .addTo(resultsLayer)
        .bindPopup(`<b>📍 ${esc(user.main)}</b>${user.sub ? `<br><small>${esc(user.sub)}</small>` : ''}`);

    places.forEach((p, i) => {
        const venueType = getVenueType(p.tags);
        const vt = VENUE_TYPES[venueType] || VENUE_TYPES.recycling;
        const icon = L.divIcon({
            html: `<div style="width:30px;height:30px;background:${vt.color};border:3px solid white;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 3px 10px rgba(0,0,0,0.25)">${vt.icon}</div>`,
            iconSize: [30, 30], iconAnchor: [15, 15], className: ''
        });
        L.marker([p.lat, p.lon], { icon, title: nameFromTags(p.tags) })
            .addTo(resultsLayer)
            .bindPopup(buildPopup(i + 1, p, group, venueType, user.lat, user.lon), { maxWidth: 290 });
    });

    if (places.length) {
        const pts = [[user.lat, user.lon], ...places.map(p => [p.lat, p.lon])];
        mapInstance.fitBounds(pts, { padding: [45, 45], maxZoom: 16 });
    } else {
        mapInstance.setView([user.lat, user.lon], 13);
    }
}

// Confirmed places rank a little higher than generic ones (charity shops, centres)
function rankPlaces(places, group) {
    return places
        .map(p => ({ ...p, exact: isExactMatch(p.tags, group) }))
        .sort((a, b) => a.dist * (a.exact ? 1 : 1.25) - b.dist * (b.exact ? 1 : 1.25));
}

// ════════════════════════════════════════════════════════════
//  MAIN SEARCH
// ════════════════════════════════════════════════════════════

// place (optional): { lat, lon, main, sub } from autofill or geolocation
async function findCenters(place) {
    const input = document.getElementById('addressInput');
    const typed = input ? input.value.trim() : '';
    if (place && place.lat == null) place = null;   // called from onclick with an Event
    if (!place && pickedPlace && input && input.value === pickedPlace.full) place = pickedPlace;

    if (!place && !typed) {
        if (input) {
            input.classList.add('input-error');
            input.placeholder = 'Please enter your address first';
            setTimeout(() => { input.classList.remove('input-error'); input.placeholder = 'Enter your address...'; }, 2000);
        }
        return;
    }

    const searchId = ++searchCounter;
    const stale = () => searchId !== searchCounter;
    let found = null;       // latest findPlaces() result
    let showToken = 0;      // newest showPlaces() call wins
    closeAddressSuggestions();
    setBusy(true);

    try {
        // 1. Where is the user?
        if (!place) {
            setMapStatus(`Looking up <b>${esc(typed)}</b>…`, 'loading');
            place = await geocode(typed);
            if (stale()) return;
            if (!place) {
                setMapStatus(
                    `We couldn't find <b>${esc(typed)}</b>. Check the spelling, or add the city, e.g. <i>Brīvības iela 10, Riga</i>.`,
                    'error',
                    [{ label: '📍 Use my location', onClick: useMyLocation }]);
                if (input) input.focus();
                return;
            }
        }
        saveRecentPlace(place, typed);

        // 2. Show the map right away
        const itemName = getCurrentItem();
        const group = getSearchGroup(itemName);
        const what = itemName ? itemName : 'recycling';
        const heading = document.getElementById('mapHeading');
        if (heading) {
            heading.textContent = itemName
                ? `Top 5 places for: ${itemName.charAt(0).toUpperCase() + itemName.slice(1)}`
                : 'Top 5 closest recycling points';
        }
        revealMap();
        renderMarkers(place, [], group);
        mapInstance.setView([place.lat, place.lon], 15);

        // Material chosen on item.html that no drop-off point takes (e.g. borosilicate glass)
        const material = getChosenMaterial(itemName);
        if (material && material.bin === 'general') {
            setMapStatus(`<b>${esc(material.name)}</b> isn't accepted at drop-off points. ${esc(material.binNote || '')} It goes in general (mixed) waste.`,
                'warn', [{ label: 'Change address', onClick: showAddressOverlay }]);
            return;
        }

        const label = (ITEM_SPECS[group] || ITEM_SPECS.general).label;
        setMapStatus(`Finding places that take <b>${esc(label)}</b> near ${esc(place.main)}…`, 'loading');

        // 3. Find drop-off points
        const { places, radius, fallback } = found = await findPlaces(group, place.lat, place.lon,
            r => {
                if (stale()) return;
                setMapStatus(`Few places close by. Searching within ${fmtDist(r)}…`, 'loading');
            },
            // Fuller data arrived late from Overpass → redraw with it
            fullList => {
                if (stale() || !found || fullList.length < found.places.length) return;
                showPlaces(fullList, found.radius, found.fallback, true);
            });
        if (stale()) return;
        await showPlaces(places, radius, fallback, false);

    } catch (err) {
        if (stale()) return;
        console.error('Map error:', err);
        setMapStatus("Couldn't reach the map service. Check your connection and try again.", 'error',
            [{ label: 'Try again', onClick: () => findCenters(place || undefined) }]);
    } finally {
        if (!stale()) setBusy(false);
    }

    // Steps 4–5: draw the results (also used again when fuller data arrives)
    async function showPlaces(places, radius, fallback, isUpgrade) {
        const myToken = ++showToken;
        const itemName = getCurrentItem();
        const group = getSearchGroup(itemName);
        const what = itemName ? itemName : 'recycling';

        if (!places.length) {
            const spec = ITEM_SPECS[group] || ITEM_SPECS.general;
            renderMarkers(place, [], group);
            setMapStatus(
                `No places that take <b>${esc(spec.label)}</b> found within ${fmtDist(RADIUS_STEPS[RADIUS_STEPS.length - 1])} of <b>${esc(place.main)}</b>.
                 ${esc(spec.tip)}`,
                'warn',
                [
                    { label: 'Search online', href: `https://www.google.com/maps/search/${encodeURIComponent(spec.label + ' recycling')}/@${place.lat},${place.lon},12z` },
                    { label: 'Change address', onClick: showAddressOverlay }
                ]);
            return;
        }

        // 4. Show the nearest straight away (estimated distances)…
        const withStraight = places.map(p => ({ ...p, dist: haversine(place.lat, place.lon, p.lat, p.lon) * 1000 * 1.3, walkExact: false }));
        const candidates = rankPlaces(withStraight, fallback ? 'general' : group).slice(0, 12);
        const shownGroup = fallback ? 'general' : group;
        renderMarkers(place, candidates.slice(0, 5), shownGroup);

        const notes = [];
        const where = `<b>${esc(place.main)}</b>${place.sub ? ', ' + esc(place.sub.split(',').slice(-2, -1)[0]?.trim() || place.sub) : ''}`;
        const alts = place.alternatives || [];
        if (place.approximate) {
            notes.push(`Not sure about that address. Showing results near ${where}.${alts.length ? ' Did you mean:' : ''}`);
        } else if (alts.length) {
            notes.push(`Showing ${where}. There's a similar address in other places too:`);
        }
        if (fallback)          notes.push(`No places for <b>${esc(what)}</b> nearby. Showing general recycling points instead. Ask there whether they take it.`);
        if (!fallback && places.length < 5) notes.push(`Only ${places.length} place${places.length === 1 ? '' : 's'} found within ${fmtDist(radius)}.`);
        const nearest = candidates[0].dist;
        if (nearest > 10000) notes.push(`The nearest one is about ${fmtDist(nearest)} away.`);

        const altActions = alts.map(alt => ({
            label: `${esc(alt.main)}${alt.sub ? ', ' + esc(alt.sub.split(',').slice(-2, -1)[0]?.trim() || alt.sub) : ''}`,
            onClick: () => {
                const input = document.getElementById('addressInput');
                if (input) input.value = alt.sub ? `${alt.main}, ${alt.sub}` : alt.main;
                findCenters({ ...alt, approximate: false, alternatives: [] });
            }
        }));
        const showSummary = () => {
            if (notes.length) {
                setMapStatus(notes.join('<br>'), place.approximate || fallback ? 'warn' : 'info',
                    [...altActions, { label: 'Change address', onClick: showAddressOverlay }]);
            } else {
                setMapStatus(`Near <b>${esc(place.main)}</b>. Tap a marker for details.`, 'info');
                setTimeout(() => { if (!stale()) setMapStatus(''); }, 4000);
            }
        };
        if (!isUpgrade || notes.length) showSummary();

        // 5. …then refine with real walking distances
        const walk = await getWalkingDistances(place.lat, place.lon, candidates);
        if (stale() || myToken !== showToken || !walk) return;
        const refined = rankPlaces(candidates.map((p, i) => ({ ...p, dist: walk[i], walkExact: true })), shownGroup);
        renderMarkers(place, refined.slice(0, 5), shownGroup);
    }
}

// ── "Use my location" ────────────────────────────────────────────────────────
function useMyLocation() {
    if (!navigator.geolocation) {
        setMapStatus('Your browser cannot share your location. Please type your address.', 'error');
        return;
    }
    setMapStatus('Getting your location…', 'loading');
    navigator.geolocation.getCurrentPosition(
        pos => {
            const place = { lat: pos.coords.latitude, lon: pos.coords.longitude, main: 'Your location', sub: '' };
            const input = document.getElementById('addressInput');
            if (input) input.value = '';
            findCenters(place);
        },
        err => {
            setMapStatus(err.code === 1
                ? 'Location access was blocked. Allow it in your browser, or type your address.'
                : "Couldn't get your location. Please type your address.", 'error');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
}

// ── Recent addresses (shown when the empty field is focused) ────────────────
function getRecentPlaces() {
    try { return JSON.parse(localStorage.getItem(CACHE_PREFIX + 'recent') || '[]'); }
    catch (_) { return []; }
}

function saveRecentPlace(place, typed) {
    if (place.main === 'Your location') return;
    const entry = { lat: place.lat, lon: place.lon, main: place.main, sub: place.sub || '', typed: typed || '' };
    const list = getRecentPlaces().filter(p => !(Math.abs(p.lat - entry.lat) < 1e-4 && Math.abs(p.lon - entry.lon) < 1e-4));
    list.unshift(entry);
    try { localStorage.setItem(CACHE_PREFIX + 'recent', JSON.stringify(list.slice(0, 4))); } catch (_) {}
}

// ════════════════════════════════════════════════════════════
//  ADDRESS AUTOFILL
// ════════════════════════════════════════════════════════════

let closeAddressSuggestions = () => {};

function setupAddressAutofill(input) {
    const overlay = document.getElementById('mapOverlay');
    if (!overlay) return;

    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', 'addressSuggestions');

    const list = document.createElement('ul');
    list.id = 'addressSuggestions';
    list.className = 'ac-list address-ac-list';
    list.setAttribute('role', 'listbox');
    overlay.appendChild(list);

    let items = [], active = -1, timer = null, ctrl = null;

    const close = () => {
        list.classList.remove('open');
        list.innerHTML = '';
        items = []; active = -1;
        input.setAttribute('aria-expanded', 'false');
    };
    closeAddressSuggestions = close;

    const choose = item => {
        const full = item.sub ? `${item.main}, ${item.sub}` : item.main;
        input.value = full;
        pickedPlace = { lat: item.lat, lon: item.lon, main: item.main, sub: item.sub, full };
        close();
        findCenters(pickedPlace);
    };

    const setActive = i => {
        const rows = list.querySelectorAll('.ac-item');
        rows.forEach(r => r.classList.remove('active'));
        active = i;
        if (rows[i]) { rows[i].classList.add('active'); rows[i].scrollIntoView({ block: 'nearest' }); }
    };

    const render = (results, title) => {
        items = results;
        if (!items.length) { close(); return; }
        list.innerHTML = (title ? `<li class="ac-title">${title}</li>` : '') + items.map((it, i) => `
            <li class="ac-item" role="option" data-i="${i}">
                <span class="ac-icon">${title ? '🕘' : '📍'}</span>
                <span class="ac-text"><span class="ac-main">${esc(it.main)}</span>
                ${it.sub ? `<span class="ac-sub">${esc(it.sub)}</span>` : ''}</span>
            </li>`).join('');
        list.querySelectorAll('.ac-item').forEach(li => {
            li.addEventListener('mousedown', e => { e.preventDefault(); choose(items[+li.dataset.i]); });
            li.addEventListener('mousemove', () => setActive(+li.dataset.i));
        });
        list.classList.add('open');
        input.setAttribute('aria-expanded', 'true');
        active = -1;
    };

    const showRecent = () => {
        const recent = getRecentPlaces();
        if (recent.length) render(recent, 'Recent');
    };

    input.addEventListener('input', () => {
        pickedPlace = null;
        clearTimeout(timer);
        const q = input.value.trim();
        if (q.length < 2) { if (!q) showRecent(); else close(); return; }
        timer = setTimeout(async () => {
            if (ctrl) ctrl.abort();
            ctrl = new AbortController();
            try {
                const res = await photonSearch(q, 5, ctrl.signal);
                if (input.value.trim() === q && document.activeElement === input) render(res);
            } catch (e) {
                if (e.name !== 'AbortError') close();
            }
        }, 250);
    });

    input.addEventListener('focus', () => { if (!input.value.trim()) showRecent(); });
    input.addEventListener('blur', () => setTimeout(close, 150));

    input.addEventListener('keydown', e => {
        const open = list.classList.contains('open') && items.length;
        if (e.key === 'ArrowDown' && open) {
            e.preventDefault(); setActive((active + 1) % items.length);
        } else if (e.key === 'ArrowUp' && open) {
            e.preventDefault(); setActive(active <= 0 ? items.length - 1 : active - 1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (open && active >= 0) choose(items[active]);
            else findCenters();
        } else if (e.key === 'Escape') {
            close();
        }
    });
}

// ── Prefetch: if the user searched before, warm the cache for that place ────
function prefetchLastPlace() {
    const last = getRecentPlaces()[0];
    if (!last) return;
    const group = getSearchGroup(getCurrentItem());
    const run = () => fetchPlaces(group, last.lat, last.lon, RADIUS_STEPS[0]).catch(() => {});
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 3000 });
    else setTimeout(run, 1500);
}

// ── Init on load ─────────────────────────────────────────────────────────────
(function () {
    function boot() {
        initDefaultMap();
        const input = document.getElementById('addressInput');
        const overlay = document.getElementById('mapOverlay');
        const wrapper = document.getElementById('mapWrapper');
        if (!input || !overlay || !wrapper) return;

        setupAddressAutofill(input);

        // "Use my location" button next to the search button
        const locBtn = document.createElement('button');
        locBtn.type = 'button';
        locBtn.className = 'map-locate-btn';
        locBtn.title = 'Use my location';
        locBtn.setAttribute('aria-label', 'Use my location');
        locBtn.textContent = '📍';
        locBtn.addEventListener('click', useMyLocation);
        overlay.appendChild(locBtn);

        // "Change address" button (visible once the map is revealed)
        const changeBtn = document.createElement('button');
        changeBtn.type = 'button';
        changeBtn.className = 'map-change-btn';
        changeBtn.textContent = '✎ Change address';
        changeBtn.addEventListener('click', showAddressOverlay);
        wrapper.appendChild(changeBtn);

        prefetchLastPlace();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        setTimeout(boot, 80);
    }
})();
