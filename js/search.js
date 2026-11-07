// ════════════════════════════════════════════════════════════
//  ITEM SEARCH + AUTOFILL  ·  js/search.js
//
//  • Suggests items from itemDatabase (main.js) while typing.
//  • Tolerates typos ("platsic botle") and common synonyms
//    ("phone" → mobile phone, "can" → tin can).
//  • Arrow keys / Enter / Esc work like a normal autocomplete.
//  • On submit, an unknown query goes to the best close match.
// ════════════════════════════════════════════════════════════

// Other words people type → item key in itemDatabase
const ITEM_SYNONYMS = {
    "phone": "mobile phone", "cellphone": "mobile phone", "smartphone": "mobile phone", "iphone": "mobile phone",
    "can": "tin can", "cans": "tin can", "soda can": "tin can", "aluminium can": "tin can", "aluminum can": "tin can", "tin": "tin can",
    "battery": "batteries", "aa": "batteries", "aaa": "batteries",
    "bottle": "plastic bottle", "pet bottle": "plastic bottle", "water bottle": "plastic bottle",
    "wine bottle": "glass bottle", "beer bottle": "glass bottle",
    "jar": "glass jar", "container": "plastic box", "tupperware": "plastic box",
    "box": "cardboard box", "carton": "cardboard box", "cardboard": "cardboard box", "package": "cardboard box",
    "magazine": "newspaper", "news": "newspaper", "paper sheet": "paper", "notebook": "paper",
    "novel": "book", "textbook": "book",
    "computer": "laptop", "pc": "laptop", "macbook": "laptop",
    "bulb": "light bulb", "lamp": "light bulb", "led": "light bulb",
    "tshirt": "shirts", "t-shirt": "shirts", "shirt": "shirts", "blouse": "shirts", "clothes": "shirts",
    "jumper": "sweater", "hoodie": "sweater", "pullover": "sweater",
    "pants": "jeans", "trousers": "jeans", "denim": "jeans",
    "sneakers": "shoes", "boots": "shoes", "shoe": "shoes", "trainers": "shoes",
    "chair": "wooden furniture", "table": "wooden furniture", "furniture": "wooden furniture", "shelf": "wooden furniture", "wood": "wooden furniture",
    "towel": "house textile", "bedsheet": "house textile", "sheets": "house textile", "curtain": "house textile", "blanket": "house textile",
    "pen": "pens", "marker": "pens", "pencil": "pencils", "crayon": "pencils"
};

// ── Levenshtein distance (small strings only) ───────────────
function editDistance(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) {
            cur[j] = Math.min(
                prev[j] + 1,
                cur[j - 1] + 1,
                prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
        }
        prev = cur;
    }
    return prev[b.length];
}

function allowedTypos(word) {
    return word.length <= 3 ? 0 : word.length <= 5 ? 1 : 2;
}

// ── How well does query q match item name? (0 = no match) ──
function scoreItem(q, name) {
    if (!q) return 0;
    if (name === q) return 100;
    if (name.startsWith(q)) return 90;

    const words = name.split(' ');
    if (words.some(w => w.startsWith(q))) return 85;
    // With only 1–2 letters, match the start of a word only ("la" → laptop, not glass)
    if (q.length < 3) return 0;
    if (name.includes(q)) return 75;

    // Typo tolerance: every typed word must be close to some word in the name
    // (comparing against the word's start too, so half-typed words count).
    const qWords = q.split(/\s+/).filter(Boolean);
    let total = 0;
    for (const qw of qWords) {
        const max = allowedTypos(qw);
        let best = Infinity;
        for (const w of words) {
            best = Math.min(best, editDistance(qw, w), editDistance(qw, w.slice(0, qw.length)));
        }
        if (best > max) return 0;
        total += best;
    }
    return 60 - total * 8;
}

// Returns [{ key, score }] best first
function findItemMatches(query, limit = 8) {
    if (typeof itemDatabase === 'undefined') return [];
    const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!q) return [];

    const scores = {};
    for (const key of Object.keys(itemDatabase)) {
        const s = scoreItem(q, key);
        if (s > 0) scores[key] = s;
    }
    // Synonyms (exact, prefix, or with a small typo)
    for (const [syn, key] of Object.entries(ITEM_SYNONYMS)) {
        if (!itemDatabase[key]) continue;
        let s = 0;
        if (syn === q) s = 88;
        else if (q.length >= 3 && syn.startsWith(q)) s = 72;   // from 3 letters, so 2 letters only show real item names
        else if (q.length >= 4 && editDistance(q, syn) <= allowedTypos(syn)) s = 65;
        if (s > (scores[key] || 0)) scores[key] = s;
    }

    const ranked = Object.entries(scores)
        .map(([key, score]) => ({ key, score }))
        .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
    // If there are clear matches, hide the far-fetched typo guesses
    const strong = ranked.length && ranked[0].score >= 70;
    return ranked.filter(m => !strong || m.score >= 60).slice(0, limit);
}

function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Bold the part of the name that matches what was typed
function highlightMatch(name, query) {
    const q = query.trim().toLowerCase();
    const i = q ? name.indexOf(q) : -1;
    if (i < 0) return escapeHTML(name);
    return escapeHTML(name.slice(0, i)) + '<b>' + escapeHTML(name.slice(i, i + q.length)) + '</b>' + escapeHTML(name.slice(i + q.length));
}

function goToItem(key) {
    window.location.href = `item.html?item=${encodeURIComponent(key)}`;
}

// ════════════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    const searchForm  = document.getElementById('searchForm');
    const searchInput = document.getElementById('searchInput');
    if (!searchForm || !searchInput) return;

    searchInput.setAttribute('autocomplete', 'off');
    searchInput.setAttribute('role', 'combobox');
    searchInput.setAttribute('aria-autocomplete', 'list');
    searchInput.setAttribute('aria-expanded', 'false');
    searchInput.setAttribute('aria-controls', 'itemSuggestions');

    const list = document.createElement('ul');
    list.className = 'ac-list item-ac-list';
    list.id = 'itemSuggestions';
    list.setAttribute('role', 'listbox');
    searchForm.appendChild(list);

    let matches = [];
    let active = -1;

    function close() {
        list.classList.remove('open');
        list.innerHTML = '';
        active = -1;
        searchInput.setAttribute('aria-expanded', 'false');
    }

    function setActive(i) {
        const rows = list.querySelectorAll('.ac-item');
        rows.forEach(r => r.classList.remove('active'));
        active = i;
        if (rows[i]) {
            rows[i].classList.add('active');
            rows[i].scrollIntoView({ block: 'nearest' });
        }
    }

    function render(showEmpty) {
        const q = searchInput.value;
        if (q.trim().length < 2) { close(); return; }   // suggestions start at 2 letters
        matches = findItemMatches(q);

        if (!matches.length) {
            if (!showEmpty) { close(); return; }
            const ideas = ['plastic bottle', 'laptop', 'sweater'];
            list.innerHTML = `<li class="ac-empty">No item called "${escapeHTML(q.trim())}". Try:
                ${ideas.map(k => `<button type="button" class="ac-chip" data-key="${k}">${k}</button>`).join(' ')}</li>`;
            list.querySelectorAll('.ac-chip').forEach(b => {
                b.addEventListener('mousedown', e => { e.preventDefault(); goToItem(b.dataset.key); });
            });
        } else {
            list.innerHTML = matches.map((m, i) => {
                const img = itemDatabase[m.key]?.image;
                return `<li class="ac-item" role="option" data-i="${i}">
                    ${img ? `<img src="${img}" alt="" class="ac-thumb">` : '<span class="ac-thumb ac-thumb-blank">♻</span>'}
                    <span class="ac-text">${highlightMatch(m.key, q)}</span>
                </li>`;
            }).join('');
            list.querySelectorAll('.ac-item').forEach(li => {
                // mousedown fires before the input loses focus
                li.addEventListener('mousedown', e => {
                    e.preventDefault();
                    goToItem(matches[+li.dataset.i].key);
                });
                li.addEventListener('mousemove', () => setActive(+li.dataset.i));
            });
        }
        list.classList.add('open');
        searchInput.setAttribute('aria-expanded', 'true');
        active = -1;
    }

    searchInput.addEventListener('input', () => render(false));
    searchInput.addEventListener('focus', () => { if (searchInput.value.trim()) render(false); });
    searchInput.addEventListener('blur', () => setTimeout(close, 120));

    searchInput.addEventListener('keydown', e => {
        if (!list.classList.contains('open') || !matches.length) {
            if (e.key === 'Escape') close();
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((active + 1) % matches.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(active <= 0 ? matches.length - 1 : active - 1);
        } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault();
            goToItem(matches[active].key);
        } else if (e.key === 'Escape') {
            close();
        }
    });

    // Submit: exact item → go; otherwise best close match → go; otherwise show hint
    searchForm.addEventListener('submit', e => {
        e.preventDefault();
        const query = searchInput.value.trim().toLowerCase();
        if (typeof itemDatabase !== 'undefined' && itemDatabase[query]) {
            goToItem(query);
            return;
        }
        const best = findItemMatches(query, 1)[0];
        if (best) {   // only matches within the typo limit are returned
            goToItem(best.key);
            return;
        }
        render(true);
        searchInput.focus();
    });
});
