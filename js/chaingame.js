// ════════════════════════════════════════════════════════════
//  BENEFITS PAGE · ECO PUZZLES  ·  js/chaingame.js
//
//  A recycling puzzle collection with 5 modes (2 chain-connect, 3 other mechanics). Every object,
//  image and fact comes from the shared RecycleHelper data:
//    • js/main.js    → itemDatabase (name, group, image, map, savings,
//                      diys, optional decomposeYears) and diyImages
//    • js/itembin.js → ITEM_BIN_DB + resolveBin() (bin per country)
//  New items in itemDatabase become playable automatically; a mission
//  only appears when enough items carry the data it needs.
// ════════════════════════════════════════════════════════════

(function () {
  "use strict";

  const root = document.getElementById("rcg");
  if (!root) return;

  if (typeof itemDatabase === "undefined" || typeof resolveBin !== "function" || typeof ITEM_BIN_DB === "undefined") {
    root.innerHTML = '<p class="rcg-loading">The puzzle data could not be loaded. Please refresh the page.</p>';
    return;
  }

  /* ══════════════════ HELPERS ══════════════════ */

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fmtNum = n => Number(n).toLocaleString("en-US");

  function load(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function store(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode etc. */ }
  }

  // Seeded random so "Replay" rebuilds the exact same mission and board.
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  let rand = Math.random;
  const rint = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const pick = arr => arr[Math.floor(rand() * arr.length)];
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function groupBy(arr, fn) {
    const out = {};
    arr.forEach(x => { const k = fn(x); if (k == null) return; (out[k] = out[k] || []).push(x); });
    return out;
  }
  // groups: [{ items, share }] → weighted list where every group gets its share
  function sharePool(groups) {
    const out = [];
    groups.forEach(g => {
      if (!g.items || !g.items.length || g.share <= 0) return;
      const w = g.share / g.items.length;
      g.items.forEach(item => out.push({ item, w }));
    });
    return out;
  }
  function weighted(list) {
    let total = 0;
    list.forEach(x => { total += x.w; });
    let r = rand() * total;
    for (const x of list) { r -= x.w; if (r <= 0) return x.item; }
    return list[list.length - 1].item;
  }

  /* ══════════════════ DATA ADAPTER ══════════════════ */

  const COUNTRY_KEY = "containers_country";           // shared with containers.html / item.html
  const COUNTRY_LABELS = {
    latvia: "Latvia", germany: "Germany", uk: "United Kingdom", usa: "United States", france: "France",
    sweden: "Sweden", netherlands: "Netherlands", japan: "Japan", australia: "Australia", canada: "Canada",
    spain: "Spain", poland: "Poland"
  };

  function loadCountry() {
    try {
      const c = localStorage.getItem(COUNTRY_KEY);
      if (c && ITEM_BIN_DB[c]) return c;
    } catch (e) { /* ignore */ }
    return ITEM_BIN_DB.latvia ? "latvia" : Object.keys(ITEM_BIN_DB)[0];
  }

  let COUNTRY = loadCountry();
  let ITEMS = [];
  let CONDS = [];
  const brokenImages = new Set();

  function buildItems() {
    const diyMap = typeof diyImages !== "undefined" ? diyImages : {};
    ITEMS = Object.keys(itemDatabase).map(key => {
      const d = itemDatabase[key];
      if (!d || !d.image || brokenImages.has(d.image)) return null;      // no image → not in the game
      const res = d.group ? resolveBin(COUNTRY, d.group, null) : null;
      const bin = res ? res.entry : null;
      return {
        key,
        name: capFirst(key),
        image: d.image,
        group: d.group || null,
        map: d.map || null,
        bin,
        binId: bin ? bin.name + "|" + (bin.color || "dropoff") : null,
        binImg: bin ? (bin.color ? "images/" + bin.color + "container.png" : "images/donate-recycle.png") : null,
        savings: d.savings || null,
        decompose: typeof d.decomposeYears === "number" ? d.decomposeYears : null,
        diys: (d.diys || [])
          .filter(p => diyMap[p.name] && !brokenImages.has("images/" + diyMap[p.name]))
          .map(p => ({ name: p.name, needs: p.needs || "", image: "images/" + diyMap[p.name] }))
      };
    }).filter(Boolean);
  }

  /* ── Mission conditions, all derived from the item data ─────────────
     test(item) → true / false, or null when the item lacks that data.
     A condition is offered only if ≥2 item types pass and ≥2 fail.      */

  const GROUP_TEXT = {
    plastic: "Made of plastic", paper: "Made of paper or cardboard", glass: "Made of glass",
    metal: "Made of metal", textile: "Made of fabric (textiles)", electronics: "Is an electronic device", wood: "Made of wood"
  };
  const GROUP_LABEL = {
    plastic: "plastic", paper: "paper & cardboard", glass: "glass", metal: "metal", textile: "textiles",
    electronics: "electronics", special: "hazardous waste", wood: "wood"
  };
  const METRICS = [
    { k: "co2",    unit: "kg of CO₂",       th: [1, 5, 10] },
    { k: "water",  unit: "litres of water", th: [10, 100, 1000] },
    { k: "energy", unit: "kWh of energy",   th: [2, 5, 20] }
  ];
  const isSpecialGroup = g => g === "special" || g === "electronics";

  function buildConditions() {
    const C = [];

    // Same container (per selected country)
    const bins = {};
    ITEMS.forEach(it => { if (it.binId && !bins[it.binId]) bins[it.binId] = it; });
    Object.keys(bins).forEach(id => {
      const ref = bins[id];
      C.push({
        id: "bin:" + id, cat: "bin", icon: ref.binImg,
        text: "Goes in the " + ref.bin.name + (ref.bin.subtitle ? " (" + ref.bin.subtitle + ")" : ""),
        test: it => it.binId ? it.binId === id : null,
        fact: it => it.name + " goes to: " + it.bin.name
      });
    });

    // Material group
    Object.keys(GROUP_TEXT).forEach(g => {
      C.push({
        id: "group:" + g, cat: "material", text: GROUP_TEXT[g],
        test: it => it.group ? it.group === g : null,
        fact: it => it.name + " is in the " + (GROUP_LABEL[it.group] || it.group) + " group"
      });
    });

    // Disposal
    C.push({
      id: "special", cat: "disposal", text: "Needs special disposal (hazardous waste or e-waste)",
      test: it => it.group ? isSpecialGroup(it.group) : null,
      fact: it => it.name + " goes to: " + it.bin.name
    });
    C.push({
      id: "hazardous", cat: "disposal", text: "Is hazardous waste",
      test: it => it.group ? it.group === "special" : null,
      fact: it => it.group === "special" ? it.name + " is hazardous waste: " + it.bin.name
                                         : it.name + " isn't in the hazardous group (it goes to: " + it.bin.name + ")"
    });
    C.push({
      id: "dropoff", cat: "disposal", text: "Can't go in a street container (needs a drop-off point)",
      test: it => it.bin ? it.bin.color === null : null,
      fact: it => it.bin.color === null ? it.name + " needs a drop-off point: " + it.bin.name
                                        : it.name + " goes in a container: " + it.bin.name
    });
    C.push({
      id: "container", cat: "disposal", text: "Goes in a street or household container",
      test: it => it.bin ? it.bin.color !== null : null,
      fact: it => it.bin.color !== null ? it.name + " goes in the " + it.bin.name
                                        : it.name + " needs a drop-off point: " + it.bin.name
    });

    // Reuse
    C.push({
      id: "donate", cat: "reuse", text: "Can be donated for a second life",
      test: it => it.map ? /donation/i.test(it.map) : null,
      fact: it => "Best route for " + it.name + ": " + it.map
    });

    // Recycling impact (RecycleHelper savings estimates)
    METRICS.forEach(m => m.th.forEach(v => {
      C.push({
        id: m.k + ">=" + v, cat: "impact", text: "Recycling it saves at least " + fmtNum(v) + " " + m.unit,
        test: it => it.savings && typeof it.savings[m.k] === "number" ? it.savings[m.k] >= v : null,
        fact: it => "Recycling " + it.name.toLowerCase() + " saves " + fmtNum(it.savings[m.k]) + " " + m.unit
      });
    }));

    // Decomposition time — only where the data has a figure
    C.push({
      id: "decompose>100", cat: "decompose", text: "Takes more than 100 years to decompose",
      test: it => it.decompose == null ? null : it.decompose > 100,
      fact: it => it.name + ": about " + fmtNum(it.decompose) + " years to decompose in landfill"
    });

    CONDS = C.filter(c => {
      let t = 0, f = 0;
      ITEMS.forEach(it => { const r = c.test(it); if (r === true) t++; else if (r === false) f++; });
      c.trueCount = t; c.falseCount = f;
      return t >= 2 && f >= 2;
    });
  }

  const condById = id => CONDS.find(c => c.id === id) || null;
  const known = (it, conds) => conds.every(c => c.test(it) !== null);

  // Pick n conditions from different categories where possible.
  function pickConds(n, exclude) {
    exclude = exclude || [];
    const avail = CONDS.filter(c => !exclude.includes(c.id));
    const byCat = groupBy(avail, c => c.cat);
    const out = [];
    shuffle(Object.keys(byCat)).forEach(cat => { if (out.length < n) out.push(pick(byCat[cat])); });
    while (out.length < n) {
      const left = avail.filter(c => !out.includes(c));
      if (!left.length) break;
      out.push(pick(left));
    }
    return out;
  }

  /* ══════════════════ MODES ══════════════════ */

  const MODES = [
    { id: "chain",  name: "Recycling Chain",         tag: "Moves",    desc: "Link items that share a recycling container and fill every container goal." },
    { id: "time",   name: "Time Challenge",          tag: "Speed",    desc: "Items race in one by one. Tap the right container, or answer yes or no, before each fuse burns out." },
    { id: "reuse",  name: "Second Life",             tag: "Memory",   desc: "Flip cards to pair each item with the DIY project it can become. Every try counts." },
    { id: "eco",    name: "Environmental Challenge", tag: "Puzzle",   desc: "Untangle mixed waste stacks into the right destinations before hazardous waste pollutes everything." },
    { id: "random", name: "Random Mission",          tag: "Surprise", desc: "Random rules, objects, board, limit and difficulty every time." }
  ];
  const modeById = id => MODES.find(m => m.id === id);

  function boardSize(level) {
    const narrow = window.innerWidth < 520;
    let cols = narrow ? 6 : 7, rows = 7;
    if (level >= 3) rows = 8;
    if (!narrow && level >= 5) cols = 8;
    return { rows, cols };
  }
  const barHtml = (got, need) => '<i class="rcg-bar"><i style="width:' + clamp(got / need * 100, 0, 100).toFixed(1) + '%"></i></i>';

  function baseScenario(level) {
    const size = boardSize(level);
    return {
      level, rows: size.rows, cols: size.cols, minChain: 3, hints: 3,
      difficulty: clamp(Math.ceil(level / 2), 1, 5),
      limit: { type: "moves", value: 20 },
      keysOf: () => [], explain: () => "", spawn: null,
      onChain: () => ({}), onWrong: null, afterMove: null, tick: null,
      goalsHtml: () => "", isWon: () => false, extraLose: null, winOnTimeout: null,
      tileClass: null, pointsFor: null, starsFor: null,
      // Non-chain modes set kind: "custom" and draw their own play area:
      kind: "chain", mount: null, layout: null, onStart: null, onKey: null, hint: null,
      stat3: null, limitLabel: null, briefFacts: null
    };
  }

  /* ── 1 · RECYCLING CHAIN ─────────────────────────────────────────── */
  function genChain(level) {
    const sc = baseScenario(level);
    const byBin = groupBy(ITEMS, it => it.binId);
    const ids = Object.keys(byBin);
    const nGoals = Math.min(ids.length, clamp(2 + Math.floor((level - 1) / 2), 2, 4));
    const goalIds = shuffle(ids).slice(0, nGoals);
    const rest = ids.filter(id => !goalIds.includes(id));
    const nDis = Math.min(rest.length, clamp(1 + Math.floor(level / 2), 1, 3));
    const disIds = shuffle(rest).slice(0, nDis);

    const goals = goalIds.map(id => ({
      id, bin: byBin[id][0].bin, img: byBin[id][0].binImg, items: byBin[id],
      need: 6 + level * 2 + rint(0, 3), got: 0
    }));
    const total = goals.reduce((s, g) => s + g.need, 0);
    sc.limit = { type: "moves", value: Math.ceil(total / 3.7) + Math.max(3, 9 - level) };

    const goalShare = clamp(0.8 - level * 0.035, 0.56, 0.8);
    const pool = sharePool(
      goals.map(g => ({ items: g.items, share: goalShare / nGoals }))
        .concat(disIds.map(id => ({ items: byBin[id], share: (1 - goalShare) / Math.max(1, nDis) })))
    );
    sc.spawn = () => weighted(pool);
    sc.keysOf = it => it.binId ? ["b:" + it.binId] : [];
    sc.explain = (items, bad) =>
      items[bad].name + " goes in the " + items[bad].bin.name + ", but " + items[0].name.toLowerCase() + " goes in the " + items[0].bin.name + ".";
    sc.onChain = (items, keys) => {
      const g = goals.find(x => "b:" + x.id === keys[0]);
      if (!g) return { label: "Not a goal container", target: null };
      const before = g.got;
      g.got = Math.min(g.need, g.got + items.length);
      return { label: before < g.need && g.got >= g.need ? g.bin.name + " full!" : null, target: '[data-goal="' + goals.indexOf(g) + '"]' };
    };
    sc.isWon = () => goals.every(g => g.got >= g.need);
    sc.goalsHtml = () => '<div class="rcg-goal-row">' + goals.map((g, i) =>
      '<div class="rcg-goal' + (g.got >= g.need ? " is-done" : "") + '" data-goal="' + i + '">' +
        '<img src="' + g.img + '" alt="">' +
        '<div class="rcg-goal-txt"><b>' + esc(g.bin.name) + '</b><span>' + g.got + " / " + g.need + "</span>" + barHtml(g.got, g.need) + "</div>" +
      "</div>").join("") + "</div>";
    sc.mission = "Chain items that go in the <b>same container</b>. Fill every container goal before you run out of moves.";
    sc.winText = "Every container is full. Great sorting!";
    sc.sig = "chain:" + goalIds.slice().sort().join("+") + ":" + sc.limit.value;
    return sc;
  }

  /* ── 2 · TIME CHALLENGE — speed sorting (no chains) ──────────────────
     Items arrive one at a time with a fuse. Tap the right container, or
     answer yes / no on a rule, before the fuse burns out.               */
  function genTime(level) {
    const sc = baseScenario(level);
    sc.kind = "custom";
    const byBin = groupBy(ITEMS, it => it.binId);
    const allBins = Object.keys(byBin);
    const nb = Math.min(allBins.length, clamp(3 + Math.floor((level - 1) / 2), 3, 5));
    const binIds = shuffle(allBins).slice(0, nb);
    const yn = shuffle(CONDS.filter(c => c.cat !== "bin")).slice(0, 2);
    const rounds = [{ type: "bins" }];
    if (yn[0]) rounds.push({ type: "yn", cond: yn[0] });
    rounds.push({ type: "bins" });
    if (yn[1]) rounds.push({ type: "yn", cond: yn[1] });
    const roundLen = 15;
    const fuseMax = Math.max(2.1, 5.2 - level * 0.35);
    sc.limit = { type: "time", value: 60 };
    sc.target = 2400 + level * 500 + rint(0, 4) * 50;
    sc.hints = 3;

    let ri = 0, roundLeft = roundLen, cur = null, fuse = fuseMax, queue = [];
    const dom = {};
    const round = () => rounds[ri % rounds.length];
    const streakMult = () => 1 + Math.min(S.combo, 15) * 0.1;

    function nextItem() {
      const r = round();
      if (r.type === "bins") return pick(byBin[pick(binIds)]);
      const base = ITEMS.filter(it => r.cond.test(it) !== null);
      const yes = base.filter(it => r.cond.test(it)), no = base.filter(it => !r.cond.test(it));
      return Math.random() < 0.5 ? pick(yes) : pick(no);
    }
    function correctTarget(it) {
      const r = round();
      if (r.type === "bins") return "b:" + it.binId;
      return r.cond.test(it) ? "yes" : "no";
    }
    function factFor(it) {
      const r = round();
      return r.type === "bins" ? it.name + " goes to: " + it.bin.name : r.cond.fact(it);
    }
    function renderTargets() {
      const r = round();
      dom.question.textContent = r.type === "bins" ? "Which container does it go in?" : r.cond.text + "?";
      dom.targets.className = "rcg-rs-targets" + (r.type === "yn" ? " is-yn" : "");
      dom.targets.innerHTML = r.type === "bins"
        ? binIds.map((id, i) => {
            const ref = byBin[id][0];
            return '<button type="button" class="rcg-rs-target" data-t="b:' + esc(id) + '"><img src="' + ref.binImg + '" alt=""><span>' + esc(ref.bin.name) + '</span><kbd>' + (i + 1) + "</kbd></button>";
          }).join("")
        : '<button type="button" class="rcg-rs-target" data-t="yes"><img src="images/yes.png" alt=""><span>Yes</span><kbd>1</kbd></button>' +
          '<button type="button" class="rcg-rs-target" data-t="no"><img src="images/no.png" alt=""><span>No</span><kbd>2</kbd></button>';
    }
    function renderItem() {
      dom.cardImg.src = cur.image;
      dom.cardImg.alt = cur.name;
      dom.cardName.textContent = cur.name;
      dom.card.classList.remove("is-in", "is-wrong");
      void dom.card.offsetWidth;
      dom.card.classList.add("is-in");
      dom.queue.innerHTML = queue.map(it => '<img src="' + it.image + '" alt="">').join("");
      dom.fuse.style.width = "100%";
    }
    function advance() {
      cur = queue.shift();
      queue.push(nextItem());
      fuse = fuseMax * Math.max(0.6, 1 - S.combo * 0.02);
      renderItem();
    }
    function resetQueue() {
      queue = [nextItem(), nextItem(), nextItem()];
      cur = nextItem();
      fuse = fuseMax;
      renderItem();
    }
    function answer(t, btn) {
      if (!canAct() || !cur) return;
      const it = cur;
      dom.targets.querySelectorAll(".is-hint").forEach(n => n.classList.remove("is-hint"));
      if (t === correctTarget(it)) {
        S.combo++;
        const pts = Math.round((50 + 30 * Math.max(0, fuse) / fuseMax) * streakMult());
        S.score += pts;
        S.seen.set(it.key, it);
        S.correct++;
        flyImg(it.image, dom.cardImg, btn);
        popAt("+" + pts, btn, "pts");
        bump(btn);
        if (S.combo > 0 && S.combo % 10 === 0) burst("Streak " + S.combo + "!");
      } else {
        S.combo = 0;
        addTime(-3);
        btn.classList.remove("is-wrong"); void btn.offsetWidth; btn.classList.add("is-wrong");
        toast('<img src="' + it.image + '" alt=""><span><b>Wrong.</b> ' + esc(factFor(it)) + ". <em>(-3 seconds)</em></span>", "html", 3000);
        el.toast.classList.add("is-bad");
      }
      advance();
      updateHud();
      refreshGoals();
    }
    function miss() {
      const it = cur;
      S.combo = 0;
      addTime(-3);
      toast('<img src="' + it.image + '" alt=""><span><b>Too slow.</b> ' + esc(factFor(it)) + ". <em>(-3 seconds)</em></span>", "html", 3000);
      el.toast.classList.add("is-bad");
      advance();
      updateHud();
    }

    sc.mount = stage => {
      stage.innerHTML =
        '<div class="rcg-rs">' +
          '<p class="rcg-rs-question"></p>' +
          '<div class="rcg-rs-lane">' +
            '<div class="rcg-rs-queue" aria-label="Next items"></div>' +
            '<div class="rcg-rs-card"><img alt=""><b></b><i class="rcg-rs-fuse"><i></i></i></div>' +
          "</div>" +
          '<div class="rcg-rs-targets"></div>' +
        "</div>";
      dom.question = stage.querySelector(".rcg-rs-question");
      dom.queue = stage.querySelector(".rcg-rs-queue");
      dom.card = stage.querySelector(".rcg-rs-card");
      dom.cardImg = dom.card.querySelector("img");
      dom.cardName = dom.card.querySelector("b");
      dom.fuse = dom.card.querySelector(".rcg-rs-fuse > i");
      dom.targets = stage.querySelector(".rcg-rs-targets");
      dom.targets.addEventListener("click", e => {
        const b = e.target.closest("[data-t]");
        if (b) answer(b.dataset.t, b);
      });
      renderTargets();
      resetQueue();
    };
    sc.onKey = e => {
      const btns = dom.targets ? dom.targets.querySelectorAll("[data-t]") : [];
      let i = parseInt(e.key, 10) - 1;
      if (round().type === "yn") {
        if (/^y$/i.test(e.key) || e.key === "ArrowLeft") i = 0;
        if (/^n$/i.test(e.key) || e.key === "ArrowRight") i = 1;
      }
      if (i >= 0 && i < btns.length) { e.preventDefault(); answer(btns[i].dataset.t, btns[i]); }
    };
    sc.tick = dt => {
      roundLeft -= dt;
      if (roundLeft <= 0) {
        ri++;
        roundLeft = roundLen;
        renderTargets();
        resetQueue();
        refreshGoals();
        toast(round().type === "bins" ? "New round: sort into containers" : "New round: " + round().cond.text + "?", "rule");
      } else {
        const bar = root.querySelector(".rcg-rule .rcg-bar > i");
        if (bar) bar.style.width = (roundLeft / roundLen * 100).toFixed(1) + "%";
      }
      fuse -= dt;
      if (dom.fuse) dom.fuse.style.width = clamp(fuse / fuseMax * 100, 0, 100).toFixed(1) + "%";
      if (dom.card) dom.card.classList.toggle("is-urgent", fuse < fuseMax * 0.3);
      if (fuse <= 0 && !S.ended) miss();
    };
    sc.hint = () => {
      const b = dom.targets.querySelector('[data-t="' + CSS.escape(correctTarget(cur)) + '"]');
      if (!b) return false;
      dom.targets.querySelectorAll(".is-hint").forEach(n => n.classList.remove("is-hint"));
      S.combo = 0;
      b.classList.add("is-hint");
      setTimeout(() => b.classList.remove("is-hint"), 1200);
      return true;
    };
    sc.stat3 = () => ({ label: "Streak", value: String(S.combo) });
    sc.winOnTimeout = () => S.score >= sc.target;
    sc.starsFor = () => S.score >= sc.target * 1.5 ? 3 : S.score >= sc.target * 1.25 ? 2 : 1;
    sc.goalsHtml = () => {
      const r = round();
      return '<div class="rcg-rule">' +
          '<span class="rcg-rule-tag">Round ' + (ri + 1) + "</span>" +
          "<b>" + (r.type === "bins" ? "Sort each item into its container" : "Yes or no: " + esc(r.cond.text)) + "</b>" +
          '<i class="rcg-bar"><i style="width:' + (roundLeft / roundLen * 100).toFixed(1) + '%"></i></i>' +
        "</div>" +
        '<div class="rcg-goal rcg-goal-score"><div class="rcg-goal-txt"><b>Target score</b><span>' + fmtNum(S.score) + " / " + fmtNum(sc.target) + "</span>" + barHtml(S.score, sc.target) + "</div></div>";
    };
    sc.briefHtml = () => '<ol class="rcg-brief-rules">' + rounds.map(r => "<li>" + (r.type === "bins" ? "Sort into " + nb + " containers" : "Yes or no: " + esc(r.cond.text)) + "</li>").join("") + "</ol>" +
      '<p class="rcg-brief-note">Rounds switch every ' + roundLen + " seconds. Tap the answer (or press its number key). Fast answers and long streaks score more; wrong or late answers cost 3 seconds. Reach " + fmtNum(sc.target) + " points.</p>";
    sc.briefFacts = ["60 seconds", "Every item has a fuse", "Mistakes cost 3 seconds"];
    sc.mission = "Speed sorting: items arrive one by one. <b>Pick the right answer before each fuse burns out.</b>";
    sc.sig = "time:" + binIds.slice().sort().join("+") + ":" + yn.map(c => c.id).join("+");
    return sc;
  }

  /* ── 3 · SECOND LIFE — memory match (no chains) ──────────────────────
     Flip two cards at a time to pair each item with one of its
     RecycleHelper DIY projects. Limited tries.                         */
  function genReuse(level) {
    const sc = baseScenario(level);
    sc.kind = "custom";
    const crafts = ITEMS.filter(it => it.diys.length);
    const pairs = Math.min(crafts.length, level <= 2 ? 6 : level <= 4 ? 8 : level <= 6 ? 10 : 12);
    const chosen = shuffle(crafts).slice(0, pairs).map(it => ({ it, diy: pick(it.diys) }));
    const cards = shuffle(chosen.flatMap((p, i) => [{ pair: i, kind: "item", p }, { pair: i, kind: "diy", p }]));
    sc.limit = { type: "moves", value: Math.ceil(pairs * 1.9) + Math.max(1, 5 - level) };
    sc.limitLabel = "Tries";
    const peek = Math.max(1, 3.2 - level * 0.3);
    let open = [], matched = 0, stageEl = null;

    function colsFor() {
      const narrow = (stageEl ? stageEl.clientWidth : window.innerWidth) < 440;
      if (pairs <= 6) return narrow ? 3 : 4;
      if (pairs <= 8) return 4;
      if (pairs <= 10) return narrow ? 4 : 5;
      return narrow ? 4 : 6;
    }
    function cardEl(i) { return stageEl.querySelector('[data-card="' + i + '"]'); }

    sc.mount = stage => {
      stageEl = stage;
      stage.innerHTML = '<div class="rcg-mem">' + cards.map((c, i) => {
        const img = c.kind === "item" ? c.p.it.image : c.p.diy.image;
        const cap = c.kind === "item" ? c.p.it.name : c.p.diy.name;
        return '<button type="button" class="rcg-card is-' + c.kind + '" data-card="' + i + '" aria-label="Hidden card">' +
          '<span class="rcg-card-in">' +
            '<span class="rcg-card-back"><img src="images/donate-recycle.png" alt=""></span>' +
            '<span class="rcg-card-front"><em>' + (c.kind === "item" ? "Item" : "DIY") + '</em><img src="' + img + '" alt=""><b>' + esc(cap) + "</b></span>" +
          "</span></button>";
      }).join("") + "</div>";
      stage.querySelector(".rcg-mem").addEventListener("click", e => {
        const b = e.target.closest("[data-card]");
        if (b) flip(+b.dataset.card);
      });
      sc.layout();
    };
    sc.layout = () => {
      if (!stageEl) return;
      const grid = stageEl.querySelector(".rcg-mem");
      const cols = colsFor(), rows = Math.ceil(cards.length / cols);
      const w = stageEl.clientWidth || 320;
      const maxH = Math.max(300, (window.innerHeight || 700) - (window.innerWidth < 700 ? 250 : 300));
      const cw = Math.floor(Math.min((w - (cols - 1) * 8) / cols, ((maxH - (rows - 1) * 8) / rows) * 0.8, 120));
      grid.style.gridTemplateColumns = "repeat(" + cols + ", " + cw + "px)";
      grid.style.setProperty("--card-w", cw + "px");
    };
    sc.onStart = async () => {
      S.busy = true;
      stageEl.querySelectorAll(".rcg-card").forEach(c => c.classList.add("is-open"));
      toast("Memorise the cards…", "rule", peek * 1000);
      await sleep(peek * 1000);
      stageEl.querySelectorAll(".rcg-card").forEach(c => c.classList.remove("is-open"));
      await sleep(350);
      S.busy = false;
    };
    function setOpen(i, on) {
      const c = cardEl(i);
      c.classList.toggle("is-open", on);
      c.setAttribute("aria-label", on ? (cards[i].kind === "item" ? cards[i].p.it.name : cards[i].p.diy.name) : "Hidden card");
    }
    async function flip(i) {
      if (!canAct() || cards[i].matched || open.includes(i)) return;
      setOpen(i, true);
      open.push(i);
      if (open.length < 2) return;
      const [a, b] = open;
      open = [];
      S.busy = true;
      S.moves--;
      if (cards[a].pair === cards[b].pair) {
        cards[a].matched = cards[b].matched = true;
        matched++;
        S.combo++;
        const p = cards[a].p;
        const pts = Math.round(100 * comboMult());
        S.score += pts;
        S.seen.set(p.it.key, p.it);
        S.correct++;
        await sleep(250);
        [a, b].forEach(k => cardEl(k).classList.add("is-matched"));
        popAt("+" + pts, cardEl(b), "pts");
        toast('<img src="' + p.diy.image + '" alt=""><span><b>' + esc(p.it.name) + " can become: " + esc(p.diy.name) + "</b> Needs: " + esc(p.diy.needs) + "</span>", "html", 3400);
        await sleep(250);
      } else {
        S.combo = 0;
        [a, b].forEach(k => cardEl(k).classList.add("is-miss"));
        await sleep(850);
        [a, b].forEach(k => { cardEl(k).classList.remove("is-miss"); setOpen(k, false); });
        await sleep(200);
      }
      updateHud();
      refreshGoals();
      S.busy = false;
      checkEnd();
    }
    sc.hint = () => {
      if (open.length) return false;
      const left = chosen.map((p, i) => i).filter(i => !cards.find(c => c.pair === i).matched);
      if (!left.length) return false;
      const pr = pick(left);
      const idx = cards.map((c, i) => c.pair === pr ? i : -1).filter(i => i >= 0);
      S.combo = 0;
      S.busy = true;
      idx.forEach(i => cardEl(i).classList.add("is-open", "is-hint"));
      setTimeout(() => { idx.forEach(i => cardEl(i).classList.remove("is-open", "is-hint")); S.busy = false; }, 1000);
      return true;
    };
    sc.isWon = () => matched >= pairs;
    sc.goalsHtml = () =>
      '<div class="rcg-goal-head"><span>Pairs matched</span><b>' + matched + " / " + pairs + "</b>" + barHtml(matched, pairs) + "</div>";
    sc.briefHtml = () => '<div class="rcg-mem-demo">' +
      '<div class="rcg-mem-demo-card"><img src="' + chosen[0].it.image + '" alt=""><span>Item</span></div>' +
      '<b class="rcg-mem-eq">=</b>' +
      '<div class="rcg-mem-demo-card"><img src="' + chosen[0].diy.image + '" alt=""><span>DIY project</span></div></div>' +
      '<p class="rcg-brief-note">' + cards.length + " cards: " + pairs + " items and " + pairs + " DIY projects from RecycleHelper. You get a " + peek.toFixed(1).replace(/\.0$/, "") +
      "-second look first. Flip two cards per try and match each item with the project it can become.</p>";
    sc.briefFacts = [sc.limit.value + " tries", pairs + " pairs", "Matches in a row multiply points"];
    sc.mission = "Give old items a <b>second life</b>: match every item with the DIY project it can be turned into.";
    sc.winText = "Every item found its second life!";
    sc.sig = "reuse:" + chosen.map(p => p.diy.name).sort().join("+");
    return sc;
  }

  /* ── 4 · ENVIRONMENTAL CHALLENGE — stack-sort puzzle (no chains) ─────
     Mixed waste stacks: move one top item at a time onto an empty stack
     or one whose top item has the same destination. Finish every stack
     before hazardous waste leaks too much pollution.                   */
  function genEco(level) {
    const sc = baseScenario(level);
    sc.kind = "custom";
    sc.difficulty = clamp(sc.difficulty + 1, 1, 5);
    const byBin = groupBy(ITEMS, it => it.binId);
    const ids = Object.keys(byBin);
    const K = Math.min(ids.length, clamp(3 + Math.floor((level - 1) / 2), 3, 5));
    const specialIds = ids.filter(id => byBin[id].some(it => isSpecialGroup(it.group)));
    let chosen = specialIds.length ? [pick(specialIds)] : [];
    chosen = chosen.concat(shuffle(ids.filter(id => !chosen.includes(id))).slice(0, K - chosen.length));
    const cap = level >= 6 ? 5 : 4;
    const dest = {};
    chosen.forEach(id => { dest[id] = byBin[id][0]; });

    // Start solved, then scramble with reversed legal moves (so it is always
    // solvable). A small solver then measures how many moves it really needs:
    // too-easy scrambles are rejected and the move limit is set from it.
    const sorted = c => c.length === cap && c.every(x => x.binId === c[0].binId);
    function scramble() {
      const cs = chosen.map(id => {
        const types = shuffle(byBin[id]);
        return shuffle(Array.from({ length: cap }, (_, i) => types[i % types.length]));
      }).concat([[], []]);
      const steps = 40 + level * 15;
      let n = 0, last = null, guard = 0;
      while ((n < steps || cs.some(sorted)) && guard++ < 4000) {
        const srcs = cs.map((c, i) => i).filter(i => {
          const c = cs[i];
          if (!c.length) return false;
          const below = c[c.length - 2];
          return !below || below.binId === c[c.length - 1].binId;
        });
        if (!srcs.length) break;
        const s = pick(srcs);
        const dsts = cs.map((c, i) => i).filter(i => i !== s && cs[i].length < cap && !(last && last.s === i && last.d === s));
        if (!dsts.length) continue;
        const d = pick(dsts);
        cs[d].push(cs[s].pop());
        last = { s, d };
        n++;
      }
      return shuffle(cs);
    }
    function solveLen(cs) {
      const start = cs.map(c => c.map(x => x.binId));
      const uni = c => c.length === cap && c.every(x => x === c[0]);
      const seen = new Set();
      let nodes = 0;
      const dfs = (st, lock, depth) => {
        if (st.every((c, i) => !c.length || lock[i])) return depth;
        if (depth > 80 || ++nodes > 40000) return -1;
        const k = st.map((c, i) => (lock[i] ? "#" : "") + c.join(",")).join(";");
        if (seen.has(k)) return -1;
        seen.add(k);
        const moves = [];
        for (let i = 0; i < st.length; i++) {
          if (lock[i] || !st[i].length) continue;
          const x = st[i][st[i].length - 1];
          for (let j = 0; j < st.length; j++) {
            if (i === j || lock[j] || st[j].length >= cap) continue;
            if (st[j].length && st[j][st[j].length - 1] !== x) continue;
            if (!st[j].length && st[i].every(y => y === x)) continue;
            moves.push([i, j, st[j].length ? 0 : 1]);
          }
        }
        moves.sort((a, b) => a[2] - b[2]);
        for (const [i, j] of moves) {
          const ns = st.map(c => c.slice());
          ns[j].push(ns[i].pop());
          const nl = lock.slice();
          if (uni(ns[j])) nl[j] = true;
          const r = dfs(ns, nl, depth + 1);
          if (r >= 0) return r;
        }
        return -1;
      };
      return dfs(start, start.map(() => false), 0);
    }
    const minLen = 9 + level * 2;
    let cols = null, need = -1;
    for (let t = 0; t < 10; t++) {
      const cs = scramble();
      const n = solveLen(cs);
      if (n > need) { cols = cs; need = n; }
      if (need >= minLen) break;
    }
    if (need < 0) need = 30;
    sc.limit = { type: "moves", value: need + Math.max(2, 7 - level) };

    const complete = cols.map(() => false);
    let sel = null, pollution = 0, stageEl = null;
    const leak = 0.5 + level * 0.12;
    const isHaz = it => isSpecialGroup(it.group);
    const doneCount = () => complete.filter(Boolean).length;

    function legal(from, to) {
      const a = cols[from], b = cols[to];
      if (!a.length || complete[from] || complete[to] || from === to || b.length >= cap) return false;
      return !b.length || b[b.length - 1].binId === a[a.length - 1].binId;
    }
    function anyLegal() {
      for (let i = 0; i < cols.length; i++) for (let j = 0; j < cols.length; j++) if (legal(i, j)) return true;
      return false;
    }
    function render(arriving) {
      stageEl.querySelector(".rcg-tubes").innerHTML = cols.map((c, i) => {
        const slots = [];
        for (let k = 0; k < cap; k++) {
          const it = c[k];
          slots.push('<span class="rcg-slot' + (it && isHaz(it) && !complete[i] ? " is-hazard" : "") + (k === c.length - 1 ? " is-top" : "") + (arriving && arriving.col === i && k === c.length - 1 ? " is-arriving" : "") + '">' +
            (it ? '<img src="' + it.image + '" alt="' + esc(it.name) + '" title="' + esc(it.name) + '">' : "") + "</span>");
        }
        const d = complete[i] ? dest[c[0].binId] : null;
        return '<button type="button" class="rcg-tube' + (sel === i ? " is-sel" : "") + (complete[i] ? " is-done" : "") + '" data-tube="' + i + '">' +
          '<span class="rcg-tube-slots">' + slots.join("") + "</span>" +
          '<span class="rcg-tube-label' + (sel === i ? " is-picked" : "") + '">' +
            (d ? '<img src="' + d.binImg + '" alt=""><span>' + esc(d.bin.name) + "</span>"
               : sel === i && c.length ? "<span>" + esc(c[c.length - 1].name) + "</span>" : "") + "</span>" +
        "</button>";
      }).join("");
    }
    function tubeTop(i) {
      const t = stageEl.querySelector('[data-tube="' + i + '"]');
      const imgs = t ? t.querySelectorAll(".rcg-slot img") : [];
      return imgs.length ? imgs[imgs.length - 1] : t;
    }

    sc.mount = stage => {
      stageEl = stage;
      stage.innerHTML = '<div class="rcg-tubes" style="--cap:' + cap + '"></div>';
      stage.querySelector(".rcg-tubes").addEventListener("click", e => {
        const b = e.target.closest("[data-tube]");
        if (b) tap(+b.dataset.tube);
      });
      render();
      sc.layout();
    };
    sc.layout = () => {
      if (!stageEl) return;
      const n = cols.length;
      const w = stageEl.clientWidth || 320;
      const maxH = Math.max(260, (window.innerHeight || 700) - (window.innerWidth < 700 ? 300 : 340));
      const tw = Math.floor(Math.min((w - (n - 1) * 8) / n, (maxH / cap) * 0.95, 82));
      stageEl.querySelector(".rcg-tubes").style.setProperty("--tube-w", tw + "px");
    };

    function tap(i) {
      if (!canAct()) return;
      if (sel === null) {
        if (!cols[i].length || complete[i]) return;
        sel = i;
        render();
        return;
      }
      if (i === sel) { sel = null; render(); return; }
      const from = sel;
      sel = null;
      const a = cols[from], b = cols[i];
      const x = a[a.length - 1];
      if (complete[i]) { render(); toast("That stack is already sorted."); return; }
      if (b.length >= cap) { render(); toast("That stack is full."); return; }
      if (b.length && b[b.length - 1].binId !== x.binId) {
        const top = b[b.length - 1];
        S.moves--;
        S.combo = 0;
        pollution = Math.min(100, pollution + 6);
        render();
        const t = stageEl.querySelector('[data-tube="' + i + '"]');
        t.classList.add("is-wrong");
        setTimeout(() => t.classList.remove("is-wrong"), 500);
        toast('<img src="' + x.image + '" alt=""><span><b>Wrong stack.</b> ' + esc(x.name) + " goes to " + esc(x.bin.name) + ", but " + esc(top.name.toLowerCase()) + " goes to " + esc(top.bin.name) + ". <em>(-1 move, +6% pollution)</em></span>", "html", 3800);
        el.toast.classList.add("is-bad");
        afterMove();
        return;
      }
      const fromRect = tubeTop(from).getBoundingClientRect();
      b.push(a.pop());
      S.moves--;
      S.score += 10;
      S.seen.set(x.key, x);
      S.correct++;
      let label = null;
      if (sorted(b)) {
        complete[i] = true;
        S.combo++;
        const pts = Math.round(150 * comboMult());
        S.score += pts;
        label = dest[x.binId].bin.name + " sorted!";
        if (isHaz(x)) { pollution = Math.max(0, pollution - 20); label += " Pollution -20%"; }
      }
      render({ col: i });
      flyRect(x.image, fromRect, tubeTop(i));
      if (label) {
        const t = stageEl.querySelector('[data-tube="' + i + '"]');
        popAt("+" + Math.round(150 * comboMult()), t, "pts");
        toast(label, "good");
        bump(t);
      }
      afterMove();
    }
    function afterMove() {
      let n = 0;
      cols.forEach((c, i) => { if (!complete[i]) c.forEach(it => { if (isHaz(it)) n++; }); });
      pollution = Math.min(100, pollution + n * leak);
      updateHud();
      refreshGoals();
      if (!checkEnd() && !anyLegal()) endGame(false, "No moves left: every stack is blocked.");
    }

    sc.hint = () => {
      let best = null;
      for (let i = 0; i < cols.length && !best; i++) for (let j = 0; j < cols.length; j++) {
        if (legal(i, j) && cols[j].length && !cols[i].every(x => x.binId === cols[i][0].binId)) { best = [i, j]; break; }
      }
      for (let i = 0; i < cols.length && !best; i++) for (let j = 0; j < cols.length; j++) {
        if (legal(i, j) && !cols[i].every(x => x.binId === cols[i][0].binId)) { best = [i, j]; break; }
      }
      if (!best) return false;
      S.combo = 0;
      best.forEach(k => {
        const t = stageEl.querySelector('[data-tube="' + k + '"]');
        t.classList.add("is-hint");
        setTimeout(() => t.classList.remove("is-hint"), 1600);
      });
      return true;
    };
    sc.stat3 = () => ({ label: "Sorted", value: doneCount() + "/" + K });
    sc.isWon = () => doneCount() >= K;
    sc.extraLose = () => pollution >= 100 ? "Pollution reached 100%. Hazardous waste stayed unsorted for too long." : null;
    const chips = () => chosen.map(id => {
      const ok = complete.some((f, i) => f && cols[i][0].binId === id);
      return '<span class="rcg-dest' + (ok ? " is-done" : "") + '"><img src="' + dest[id].binImg + '" alt=""><span>' + esc(dest[id].bin.name) + "</span></span>";
    }).join("");
    sc.goalsHtml = () =>
      '<div class="rcg-dests">' + chips() + "</div>" +
      '<div class="rcg-pollution' + (pollution >= 70 ? " is-high" : "") + '"><span>Pollution</span><b>' + Math.round(pollution) + "%</b>" + barHtml(pollution, 100) + "</div>";
    sc.briefHtml = () => '<div class="rcg-dests">' + chips() + "</div>" +
      '<p class="rcg-brief-note">Sort the mixed stacks so each one holds ' + cap + " items with the same destination. Tap a stack to pick up its top item, then tap another stack: " +
      "you can only drop onto an empty stack or onto an item with the same destination. Items that need special disposal carry a red marker and raise pollution after every move until their stack is sorted. Wrong drops cost a move and add pollution.</p>";
    sc.briefFacts = [sc.limit.value + " moves", cols.length + " stacks", "Pollution 100% = fail"];
    sc.mission = "Expert puzzle: <b>untangle the waste stacks</b> into the right destinations before pollution hits 100%.";
    sc.winText = "Every stack is sorted and the hazardous waste is safe!";
    sc.sig = "eco:" + chosen.slice().sort().join("+") + ":" + cap;
    return sc;
  }

  /* ── 5 · RANDOM MISSION ──────────────────────────────────────────── */
  function genRandom(level) {
    const sc = baseScenario(level);
    const diff = clamp(rint(1, 3) + Math.floor((level - 1) / 2), 1, 5);
    sc.difficulty = diff;
    const narrow = window.innerWidth < 520;
    sc.rows = rint(6, 8);
    sc.cols = narrow ? 6 : rint(6, 8);
    sc.minChain = diff >= 4 && rand() < 0.5 ? 4 : 3;
    const ruleType = pick(["pred", "pred", "bin", "type"]);
    const goalType = pick(["score", "collect", "chains"]);
    const limitType = pick(["moves", "time"]);
    let ruleText, pool, cond = null;

    if (ruleType === "pred") {
      cond = pick(CONDS);
      const base = ITEMS.filter(it => cond.test(it) !== null);
      pool = sharePool([{ items: base.filter(it => cond.test(it)), share: 0.5 }, { items: base.filter(it => !cond.test(it)), share: 0.5 }]);
      ruleText = cond.text;
      sc.keysOf = it => cond.test(it) === true ? ["p"] : [];
      sc.explain = (items, bad) => items[bad].name + " doesn't match the rule. " + cond.fact(items[bad]) + ".";
    } else if (ruleType === "bin") {
      const byBin = groupBy(ITEMS, it => it.binId);
      const ids = shuffle(Object.keys(byBin)).slice(0, rint(3, 5));
      pool = sharePool(ids.map(id => ({ items: byBin[id], share: 1 })));
      ruleText = "Chain items from the same container";
      sc.keysOf = it => it.binId ? ["b:" + it.binId] : [];
      sc.explain = (items, bad) => items[bad].name + " goes in the " + items[bad].bin.name + ", but " + items[0].name.toLowerCase() + " goes in the " + items[0].bin.name + ".";
    } else {
      const types = shuffle(ITEMS).slice(0, rint(4, 6));
      pool = types.map(item => ({ item, w: 1 }));
      ruleText = "Chain identical items";
      sc.keysOf = it => ["type:" + it.key];
      sc.explain = (items, bad) => items[bad].name + " and " + items[0].name.toLowerCase() + " are different items.";
    }
    sc.spawn = () => weighted(pool);

    const mods = [];
    if (rand() < 0.5) mods.push("gold");
    let bonusItem = null;
    if (rand() < 0.45) {
      const cands = pool.map(p => p.item).filter(it => sc.keysOf(it).length);
      if (cands.length) { bonusItem = pick(cands); mods.push("bonus"); }
    }
    sc.gold = mods.includes("gold");
    sc.pointsFor = (tile) => (tile.gold ? 2 : 1) * (bonusItem && tile.item.key === bonusItem.key ? 2 : 1);

    let goalText, target, got = 0;
    const chainLen = sc.minChain + 1 + (diff >= 4 ? 1 : 0);
    if (goalType === "score") { target = 300 + diff * 150; goalText = "Score " + fmtNum(target) + " points"; }
    else if (goalType === "collect") { target = 14 + diff * 5; goalText = "Chain " + target + " items in total"; }
    else { target = 3 + diff; goalText = "Make " + target + " chains of " + chainLen + " or more"; }

    if (limitType === "time") sc.limit = { type: "time", value: 50 + (6 - diff) * 6 };
    else {
      const est = goalType === "score" ? target / 48 : goalType === "collect" ? target / 3.6 : target * 1.7;
      sc.limit = { type: "moves", value: Math.ceil(est) + Math.max(3, 9 - diff) };
    }

    sc.onChain = items => {
      if (goalType === "collect") got += items.length;
      else if (goalType === "chains" && items.length >= chainLen) got++;
      else if (goalType === "chains") return { label: "Needs " + chainLen + "+ to count" };
      return { target: ".rcg-goal-score" };
    };
    const progress = () => goalType === "score" ? S.score : got;
    sc.isWon = () => progress() >= target;
    sc.goalsHtml = () =>
      '<div class="rcg-rule"><span class="rcg-rule-tag">Rule</span>' + (cond && cond.icon ? '<img src="' + cond.icon + '" alt="">' : "") + "<b>" + esc(ruleText) + "</b></div>" +
      '<div class="rcg-goal rcg-goal-score"><div class="rcg-goal-txt"><b>' + esc(goalText) + "</b><span>" + fmtNum(Math.min(progress(), target)) + " / " + fmtNum(target) + "</span>" + barHtml(progress(), target) + "</div>" +
        (bonusItem ? '<div class="rcg-bonus"><img src="' + bonusItem.image + '" alt=""><span>' + esc(bonusItem.name) + " scores double</span></div>" : "") +
      "</div>";
    sc.briefHtml = () => '<ul class="rcg-brief-rules">' +
      "<li><b>Rule:</b> " + esc(ruleText) + "</li><li><b>Goal:</b> " + esc(goalText) + "</li>" +
      "<li><b>Board:</b> " + sc.cols + " × " + sc.rows + ", chains of " + sc.minChain + "+</li>" +
      (sc.gold ? "<li><b>Gold tiles</b> score double</li>" : "") +
      (bonusItem ? "<li><b>Bonus item:</b> " + esc(bonusItem.name) + " scores double</li>" : "") + "</ul>";
    sc.mission = "A surprise mission: <b>" + esc(ruleText.toLowerCase()) + "</b>.";
    sc.sig = "random:" + ruleType + ":" + (cond ? cond.id : "") + ":" + goalType + ":" + limitType + ":" + sc.rows + "x" + sc.cols + ":" + mods.join("+");
    return sc;
  }

  const GEN = { chain: genChain, time: genTime, reuse: genReuse, eco: genEco, random: genRandom };

  // Builds a scenario. With a seed it is rebuilt exactly (replay); without one,
  // it avoids repeating any of the recently played combinations.
  function makeScenario(mode, level, seed) {
    const recent = load("rcg_recent", []);
    let sc = null;
    for (let tries = 0; tries < 10; tries++) {
      const s = seed != null && tries === 0 ? seed : (Math.random() * 4294967295) >>> 0;
      rand = mulberry32(s);
      sc = GEN[mode](level);
      sc.seed = s;
      if (seed != null || !recent.includes(sc.sig)) break;
    }
    sc.mode = mode;
    sc.modeName = modeById(mode).name;
    if (seed == null) store("rcg_recent", [sc.sig].concat(recent.filter(x => x !== sc.sig)).slice(0, 30));
    return sc;     // rand stays seeded until the first board is filled
  }

  /* ══════════════════ ENGINE ══════════════════ */

  const S = {
    sc: null, grid: [], rows: 0, cols: 0, cell: 56,
    score: 0, combo: 0, moves: 0, timeLeft: 0, hintsLeft: 3,
    running: false, paused: false, busy: false, dragging: false, ended: false,
    chain: [], seen: new Map(), timer: null, last: 0, nextId: 1, chainsMade: 0, longest: 0
  };
  const el = {};

  function levelsGet() { return load("rcg_levels", {}); }
  function bestGet() { return load("rcg_best", {}); }

  function buildShell() {
    root.innerHTML =
      '<div class="rcg-screen rcg-hub is-active" id="rcg-hub"></div>' +
      '<div class="rcg-screen rcg-play" id="rcg-play" aria-hidden="true">' +
        '<div class="rcg-topbar">' +
          '<button type="button" class="rcg-chip-btn" data-act="back">&lsaquo; Modes</button>' +
          '<div class="rcg-top-title"><b id="rcg-mode-name"></b><span id="rcg-level"></span></div>' +
          '<button type="button" class="rcg-chip-btn" data-act="pause">Pause</button>' +
        "</div>" +
        '<div class="rcg-stats">' +
          '<div class="rcg-stat"><span>Score</span><b id="rcg-score">0</b></div>' +
          '<div class="rcg-stat rcg-stat-limit"><span id="rcg-limit-lbl">Moves</span><b id="rcg-limit">0</b></div>' +
          '<div class="rcg-stat"><span id="rcg-combo-lbl">Combo</span><b id="rcg-combo">x1</b></div>' +
        "</div>" +
        '<div class="rcg-goals" id="rcg-goals"></div>' +
        '<div class="rcg-board-wrap" id="rcg-board-wrap">' +
          '<div class="rcg-board" id="rcg-board">' +
            '<svg class="rcg-line" id="rcg-line" aria-hidden="true"><polyline id="rcg-line-glow" /><polyline id="rcg-line-core" /></svg>' +
          "</div>" +
          '<div class="rcg-stage" id="rcg-stage"></div>' +
          '<div class="rcg-chain-badge" id="rcg-chain-badge"></div>' +
          '<div class="rcg-toast" id="rcg-toast" role="status" aria-live="polite"></div>' +
        "</div>" +
        '<div class="rcg-bottombar">' +
          '<button type="button" class="rcg-chip-btn" data-act="hint">Hint <b id="rcg-hints">3</b></button>' +
          '<button type="button" class="rcg-chip-btn" data-act="restart">Restart</button>' +
          '<button type="button" class="rcg-chip-btn" data-act="new">New mission</button>' +
        "</div>" +
        '<div class="rcg-overlay" id="rcg-overlay"><div class="rcg-modal" id="rcg-modal" role="dialog" aria-modal="true"></div></div>' +
      "</div>" +
      '<div class="rcg-fx" id="rcg-fx" aria-hidden="true"></div>';

    ["hub", "play", "board", "board-wrap", "stage", "goals", "score", "limit", "limit-lbl", "combo", "combo-lbl", "hints",
     "mode-name", "level", "toast", "chain-badge", "overlay", "modal", "fx", "line", "line-glow", "line-core"]
      .forEach(id => { el[id.replace(/-(\w)/g, (m, c) => c.toUpperCase())] = document.getElementById("rcg-" + id); });

    root.addEventListener("click", onClick);
    el.board.addEventListener("pointerdown", onDown);
    el.board.addEventListener("pointermove", onMove);
    el.board.addEventListener("pointerup", onUp);
    el.board.addEventListener("pointercancel", onUp);
    el.board.addEventListener("lostpointercapture", onUp);
    el.board.addEventListener("contextmenu", e => e.preventDefault());
    let rt = null;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(layoutBoard, 120); });
    document.addEventListener("visibilitychange", () => { if (document.hidden && S.running && !S.paused && !S.ended) pauseGame(); });
    document.addEventListener("keydown", e => {
      if (!S.sc || !S.sc.onKey || !el.play.classList.contains("is-active") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || "")) return;
      S.sc.onKey(e);
    });
  }

  function showScreen(name) {
    [el.hub, el.play].forEach(s => {
      const on = s === el[name];
      s.classList.toggle("is-active", on);
      s.setAttribute("aria-hidden", on ? "false" : "true");
    });
    const top = root.getBoundingClientRect().top + window.scrollY - 70;
    if (window.scrollY > top + 40) window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  /* ── HUB ─────────────────────────────────────────────────────────── */
  function modeArt(id) {
    const byBin = groupBy(ITEMS, it => it.binId);
    let imgs = [];
    if (id === "chain") imgs = Object.keys(byBin).map(k => byBin[k][0].binImg).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3);
    else if (id === "time") imgs = ITEMS.filter(it => it.group === "plastic" || it.group === "glass" || it.group === "paper").map(it => it.image).slice(0, 3);
    else if (id === "reuse") imgs = ITEMS.filter(it => it.diys.length).slice(0, 3).map(it => it.diys[0].image);
    else if (id === "eco") imgs = ITEMS.filter(it => isSpecialGroup(it.group)).map(it => it.image).slice(0, 3);
    else imgs = ITEMS.slice().sort(() => Math.random() - 0.5).slice(0, 3).map(it => it.image);
    if (imgs.length < 3) imgs = imgs.concat(ITEMS.slice(0, 3 - imgs.length).map(it => it.image));
    return imgs.map((src, i) => '<img src="' + src + '" alt="" class="rcg-art-' + i + '">').join("");
  }

  function renderHub() {
    const levels = levelsGet(), best = bestGet();
    const hero = ITEMS.slice().sort(() => Math.random() - 0.5).slice(0, 6);
    el.hub.innerHTML =
      '<div class="rcg-hero">' +
        '<div class="rcg-hero-art" aria-hidden="true">' + hero.map((it, i) => '<img src="' + it.image + '" alt="" class="rcg-float rcg-float-' + i + '">').join("") + "</div>" +
        '<p class="rcg-kicker">Recycling puzzle collection</p>' +
        '<div class="rcg-title" role="heading" aria-level="2">Eco Puzzles</div>' +
        '<p class="rcg-sub">Chain, sort, match and untangle real everyday items. Every mission is built from real RecycleHelper sorting data.</p>' +
        '<button type="button" class="rcg-play-btn" data-act="play-random"><span>PLAY</span><small>Random mode and mission</small></button>' +
        '<label class="rcg-country">Containers for ' +
          '<select id="rcg-country">' + Object.keys(ITEM_BIN_DB).map(k => '<option value="' + k + '"' + (k === COUNTRY ? " selected" : "") + ">" + esc(COUNTRY_LABELS[k] || capFirst(k)) + "</option>").join("") + "</select>" +
        "</label>" +
      "</div>" +
      '<div class="rcg-mode-head">Or choose a mode</div>' +
      '<div class="rcg-modes">' + MODES.map((m, i) =>
        '<button type="button" class="rcg-mode-card rcg-mode-' + m.id + '" data-act="mode" data-mode="' + m.id + '" style="--i:' + i + '">' +
          '<span class="rcg-mode-art">' + modeArt(m.id) + "</span>" +
          '<span class="rcg-mode-tag">' + m.tag + "</span>" +
          '<span class="rcg-mode-name">' + (i + 1) + ". " + m.name + "</span>" +
          '<span class="rcg-mode-desc">' + m.desc + "</span>" +
          '<span class="rcg-mode-meta"><span>Level ' + (levels[m.id] || 1) + "</span>" + (best[m.id] ? "<span>Best " + fmtNum(best[m.id]) + "</span>" : "") + "</span>" +
        "</button>").join("") +
      "</div>" +
      '<div class="rcg-howto"><b>How to play</b><ul>' +
        "<li><b>Recycling Chain and Random Mission:</b> drag through neighbouring items (diagonals count) to build chains of 3 or more.</li>" +
        "<li><b>Time Challenge:</b> tap the right container, or yes / no, for each item before its fuse runs out.</li>" +
        "<li><b>Second Life:</b> flip two cards at a time and match each item with its DIY project.</li>" +
        "<li><b>Environmental Challenge:</b> tap a stack to pick up its top item, then tap another stack to drop it.</li>" +
      "</ul></div>";

    const sel = document.getElementById("rcg-country");
    sel.addEventListener("change", () => {
      COUNTRY = sel.value;
      try { localStorage.setItem(COUNTRY_KEY, COUNTRY); } catch (e) { /* ignore */ }
      buildItems(); buildConditions(); renderHub();
    });
  }

  /* ── START / LIFECYCLE ───────────────────────────────────────────── */
  function startMode(mode, level, seed) {
    const levels = levelsGet();
    level = level || levels[mode] || 1;
    const sc = makeScenario(mode, level, seed);
    S.sc = sc;
    S.score = 0; S.combo = 0; S.chainsMade = 0; S.longest = 0; S.correct = 0; S.bestCombo = 0;
    S.moves = sc.limit.type === "moves" ? sc.limit.value : 0;
    S.timeLeft = sc.limit.type === "time" ? sc.limit.value : 0;
    S.hintsLeft = sc.hints;
    S.running = false; S.paused = false; S.busy = false; S.ended = false; S.dragging = false;
    S.chain = []; S.seen = new Map();
    stopTimer();

    el.modeName.textContent = sc.modeName;
    el.level.textContent = "Level " + sc.level;
    el.play.dataset.mode = sc.mode;
    el.play.querySelector('[data-act="pause"]').textContent = "Pause";
    if (S.prevSc && S.prevSc.destroy) S.prevSc.destroy();
    S.prevSc = sc;
    const custom = sc.kind === "custom";
    el.play.classList.toggle("is-custom", custom);
    el.board.style.display = custom ? "none" : "";
    el.stage.style.display = custom ? "" : "none";
    el.stage.innerHTML = "";
    if (custom) {
      el.board.querySelectorAll(".rcg-tile").forEach(n => n.remove());
      S.grid = []; S.rows = 0; S.cols = 0;
      sc.mount(el.stage);
    } else {
      fillBoard();
    }
    rand = Math.random;               // seeded part finished: later drops are free random
    updateHud();
    refreshGoals();
    showScreen("play");
    layoutBoard();
    showBrief();
  }

  function showBrief() {
    const sc = S.sc;
    const dots = [1, 2, 3, 4, 5].map(n => '<i class="' + (n <= sc.difficulty ? "on" : "") + '"></i>').join("");
    openModal(
      '<p class="rcg-modal-kicker">' + esc(sc.modeName) + " · Level " + sc.level + '<span class="rcg-diff" title="Difficulty ' + sc.difficulty + ' of 5">' + dots + "</span></p>" +
      '<div class="rcg-modal-title">Your mission</div>' +
      '<p class="rcg-mission">' + sc.mission + "</p>" +
      '<div class="rcg-brief-goals">' + (sc.briefHtml ? sc.briefHtml() : sc.goalsHtml()) + "</div>" +
      '<ul class="rcg-brief-facts">' +
        (sc.briefFacts
          ? sc.briefFacts.map((f, i) => "<li>" + (i === 0 ? "<b>" + esc(f) + "</b>" : esc(f)) + "</li>").join("")
          : "<li><b>" + (sc.limit.type === "time" ? sc.limit.value + " seconds" : sc.limit.value + " moves") + "</b></li>" +
            "<li>Chains of <b>" + sc.minChain + "+</b> neighbouring items</li>" +
            "<li>Wrong chains " + (sc.limit.type === "time" ? "cost time" : "cost a move") + " and break your combo</li>") +
      "</ul>" +
      '<div class="rcg-modal-actions"><button type="button" class="rcg-btn rcg-btn-primary" data-act="go">Start</button>' +
      '<button type="button" class="rcg-btn" data-act="reroll">Different mission</button></div>'
    );
  }

  function beginPlay() {
    closeModal();
    S.running = true;
    S.paused = false;
    startTimer();
    if (S.sc.kind === "custom") { if (S.sc.onStart) S.sc.onStart(); }
    else ensureMoves();
  }

  const canAct = () => S.running && !S.paused && !S.ended && !S.busy;

  function pauseGame() {
    if (!S.running || S.ended) return;
    S.paused = true;
    cancelDrag();
    el.play.querySelector('[data-act="pause"]').textContent = "Resume";
    openModal(
      '<div class="rcg-modal-title">Paused</div>' +
      '<p class="rcg-mission">' + S.sc.mission + "</p>" +
      '<div class="rcg-modal-actions"><button type="button" class="rcg-btn rcg-btn-primary" data-act="resume">Resume</button>' +
      '<button type="button" class="rcg-btn" data-act="restart">Restart</button>' +
      '<button type="button" class="rcg-btn" data-act="back">All modes</button></div>'
    );
  }
  function resumeGame() {
    closeModal();
    S.paused = false;
    S.last = performance.now();
    el.play.querySelector('[data-act="pause"]').textContent = "Pause";
  }

  function startTimer() {
    stopTimer();
    S.last = performance.now();
    S.timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - S.last) / 1000);
      S.last = now;
      if (!S.running || S.paused || S.ended) return;
      if (S.sc.limit.type === "time") {
        S.timeLeft = Math.max(0, S.timeLeft - dt);
        updateLimit();
      }
      if (S.sc.tick) S.sc.tick(dt);
      if (S.sc.limit.type === "time" && S.timeLeft <= 0 && !S.busy) {
        cancelDrag();
        const win = S.sc.winOnTimeout ? S.sc.winOnTimeout() : S.sc.isWon();
        endGame(win, win ? "Time's up, and you hit the target!" : "Time's up before you reached the goal.");
      }
    }, 100);
  }
  function stopTimer() { if (S.timer) clearInterval(S.timer); S.timer = null; }

  function addTime(sec) {
    if (S.sc.limit.type !== "time") return;
    S.timeLeft = Math.max(0, S.timeLeft + sec);
    updateLimit();
    const box = root.querySelector(".rcg-stat-limit");
    if (box) { box.classList.remove("is-bump", "is-drop"); void box.offsetWidth; box.classList.add(sec > 0 ? "is-bump" : "is-drop"); }
  }

  function endGame(win, reason) {
    if (S.ended) return;
    S.ended = true;
    S.running = false;
    stopTimer();
    cancelDrag();
    const sc = S.sc;
    const levels = levelsGet(), best = bestGet();
    const isBest = S.score > (best[sc.mode] || 0);
    if (isBest) { best[sc.mode] = S.score; store("rcg_best", best); }
    let stars = 0;
    if (win) {
      if (sc.starsFor) stars = sc.starsFor();
      else {
        const left = sc.limit.type === "moves" ? S.moves / sc.limit.value : S.timeLeft / sc.limit.value;
        stars = left >= 0.3 ? 3 : left >= 0.12 ? 2 : 1;
      }
      if ((levels[sc.mode] || 1) <= sc.level) { levels[sc.mode] = sc.level + 1; store("rcg_levels", levels); }
    }
    const facts = Array.from(S.seen.values()).sort(() => Math.random() - 0.5).slice(0, 4);
    const starHtml = [1, 2, 3].map(n => '<i class="rcg-star' + (n <= stars ? " on" : "") + '" style="--d:' + n + '"></i>').join("");
    setTimeout(() => openModal(
      '<p class="rcg-modal-kicker">' + esc(sc.modeName) + " · Level " + sc.level + "</p>" +
      '<div class="rcg-modal-title ' + (win ? "is-win" : "is-lose") + '">' + (win ? "Mission complete!" : "Mission failed") + "</div>" +
      (win ? '<div class="rcg-stars">' + starHtml + "</div>" : "") +
      '<p class="rcg-mission">' + esc(reason) + "</p>" +
      '<div class="rcg-result-stats">' +
        "<div><span>Score</span><b>" + fmtNum(S.score) + "</b>" + (isBest && S.score > 0 ? "<em>New best</em>" : "") + "</div>" +
        (sc.kind === "custom"
          ? "<div><span>Correct</span><b>" + S.correct + "</b></div><div><span>Best streak</span><b>" + S.bestCombo + "</b></div>"
          : "<div><span>Chains</span><b>" + S.chainsMade + "</b></div><div><span>Longest</span><b>" + S.longest + "</b></div>") +
      "</div>" +
      (facts.length ? '<div class="rcg-facts"><p>What you sorted</p>' + facts.map(it =>
        '<div class="rcg-fact"><img src="' + it.image + '" alt=""><div><b>' + esc(it.name) + "</b><span>" +
          esc(it.bin ? it.bin.name : "") + (it.savings && typeof it.savings.co2 === "number" ? " · recycling saves " + fmtNum(it.savings.co2) + " kg CO₂" : "") +
        "</span></div></div>").join("") + "</div>" : "") +
      '<div class="rcg-modal-actions">' +
        (win ? '<button type="button" class="rcg-btn rcg-btn-primary" data-act="next">Next level</button><button type="button" class="rcg-btn" data-act="replay">Replay</button>'
             : '<button type="button" class="rcg-btn rcg-btn-primary" data-act="replay">Try again</button><button type="button" class="rcg-btn" data-act="new">New mission</button>') +
        '<button type="button" class="rcg-btn" data-act="play-random">Random PLAY</button>' +
        '<button type="button" class="rcg-btn" data-act="back">All modes</button>' +
      "</div>", win ? "is-win" : "is-lose"), 450);
  }

  /* ── MODAL / TOAST / HUD ─────────────────────────────────────────── */
  function openModal(html, cls) {
    el.modal.className = "rcg-modal" + (cls ? " " + cls : "");
    el.modal.innerHTML = html;
    el.overlay.classList.add("is-open");
    const btn = el.modal.querySelector(".rcg-btn-primary");
    if (btn) setTimeout(() => { try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 50);
  }
  function closeModal() { el.overlay.classList.remove("is-open"); }

  let toastTimer = null;
  function toast(html, kind, ms) {
    el.toast.className = "rcg-toast is-show" + (kind ? " is-" + kind : "");
    el.toast.innerHTML = kind === "html" ? html : esc(html);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.className = "rcg-toast"; }, ms || (kind === "bad" ? 3600 : 2200));
  }

  function updateLimit() {
    const sc = S.sc;
    if (sc.limit.type === "time") {
      el.limitLbl.textContent = "Time";
      el.limit.textContent = Math.ceil(S.timeLeft) + "s";
      el.limit.parentNode.classList.toggle("is-low", S.timeLeft <= 10);
    } else {
      el.limitLbl.textContent = sc.limitLabel || "Moves";
      el.limit.textContent = S.moves;
      el.limit.parentNode.classList.toggle("is-low", S.moves <= 3);
    }
  }
  function updateHud() {
    el.score.textContent = fmtNum(S.score);
    const s3 = S.sc.stat3 ? S.sc.stat3() : { label: "Combo", value: "x" + comboMult().toFixed(2).replace(/\.?0+$/, "") };
    el.comboLbl.textContent = s3.label;
    el.combo.textContent = s3.value;
    el.hints.textContent = S.hintsLeft;
    S.bestCombo = Math.max(S.bestCombo || 0, S.combo);
    updateLimit();
  }
  function refreshGoals() { el.goals.innerHTML = S.sc.goalsHtml(); }

  /* ── BOARD ───────────────────────────────────────────────────────── */
  function makeTile(item, r, c) {
    const t = { id: S.nextId++, item, r, c, gold: false, el: document.createElement("div") };
    t.el.className = "rcg-tile";
    t.el.innerHTML = '<span class="rcg-tile-face"><img alt="" draggable="false"></span>';
    setTileItem(t, item);
    el.board.appendChild(t.el);
    return t;
  }
  function setTileItem(t, item) {
    t.item = item;
    t.gold = !!(S.sc.gold && rand() < 0.1);
    const img = t.el.querySelector("img");
    img.src = item.image;
    img.alt = item.name;
    t.el.title = item.name;
    t.el.className = "rcg-tile" + (t.gold ? " is-gold" : "") + (S.sc.tileClass ? " " + S.sc.tileClass(item) : "");
  }
  function placeTile(t, animate, fromRow) {
    const y = (fromRow != null ? fromRow : t.r) * S.cell;
    t.el.style.transition = "none";
    t.el.style.transform = "translate3d(" + (t.c * S.cell) + "px," + y + "px,0)";
    if (!animate) return 0;
    void t.el.offsetWidth;
    const dist = Math.abs(t.r - (fromRow != null ? fromRow : t.r)) || 1;
    const dur = 0.2 + dist * 0.055;
    t.el.style.transition = "transform " + dur.toFixed(2) + "s cubic-bezier(.3,1.32,.55,1)";
    t.el.style.transform = "translate3d(" + (t.c * S.cell) + "px," + (t.r * S.cell) + "px,0)";
    return dur;
  }

  function fillBoard() {
    el.board.querySelectorAll(".rcg-tile").forEach(n => n.remove());
    S.rows = S.sc.rows; S.cols = S.sc.cols;
    S.grid = [];
    for (let r = 0; r < S.rows; r++) {
      S.grid.push([]);
      for (let c = 0; c < S.cols; c++) S.grid[r].push(makeTile(S.sc.spawn(), r, c));
    }
    for (let i = 0; i < 25 && !findChain(); i++) reshuffleItems();
  }

  function layoutBoard() {
    if (!S.sc || !el.boardWrap) return;
    if (S.sc.kind === "custom") { if (S.sc.layout) S.sc.layout(); return; }
    const w = el.boardWrap.clientWidth || 320;
    const vh = window.innerHeight || 700;
    const maxH = Math.max(260, vh - (window.innerWidth < 700 ? 250 : 300));
    S.cell = Math.floor(clamp(Math.min(w / S.cols, maxH / S.rows, 84), 38, 84));
    el.board.style.width = S.cols * S.cell + "px";
    el.board.style.height = S.rows * S.cell + "px";
    el.board.style.setProperty("--cell", S.cell + "px");
    el.line.setAttribute("viewBox", "0 0 " + S.cols * S.cell + " " + S.rows * S.cell);
    S.grid.forEach(row => row.forEach(t => { if (t) placeTile(t, false); }));
    drawLine();
  }

  function reshuffleItems() {
    S.grid.forEach(row => row.forEach(t => { if (t) setTileItem(t, S.sc.spawn()); }));
  }

  // Finds a valid chain of minChain tiles (used for hints and dead-board checks).
  function findChain() {
    const sc = S.sc, min = sc.minChain;
    const keyMap = new Map();
    const tiles = [];
    S.grid.forEach(row => row.forEach(t => { if (t) { tiles.push(t); keyMap.set(t, sc.keysOf(t.item, t)); } }));
    const keys = new Set();
    keyMap.forEach(ks => ks.forEach(k => keys.add(k)));
    for (const k of keys) {
      const has = t => t && keyMap.get(t) && keyMap.get(t).includes(k);
      for (const start of shuffleArr(tiles.filter(has))) {
        const path = [start];
        const dfs = () => {
          if (path.length >= min) return true;
          const last = path[path.length - 1];
          for (const n of neighbours(last)) {
            if (has(n) && !path.includes(n)) { path.push(n); if (dfs()) return true; path.pop(); }
          }
          return false;
        };
        if (dfs()) return path;
      }
    }
    return null;
  }
  function shuffleArr(a) { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
  function neighbours(t) {
    const out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const r = t.r + dr, c = t.c + dc;
      if (r >= 0 && r < S.rows && c >= 0 && c < S.cols && S.grid[r][c]) out.push(S.grid[r][c]);
    }
    return out;
  }
  const adjacent = (a, b) => Math.abs(a.r - b.r) <= 1 && Math.abs(a.c - b.c) <= 1 && a !== b;

  async function ensureMoves() {
    if (findChain()) return;
    S.busy = true;
    toast("No chains left. Shuffling the board…", "rule");
    el.board.classList.add("is-shuffling");
    await sleep(320);
    for (let i = 0; i < 30; i++) { reshuffleItems(); if (findChain()) break; }
    await sleep(320);
    el.board.classList.remove("is-shuffling");
    S.busy = false;
  }

  /* ── INPUT ───────────────────────────────────────────────────────── */
  function tileAt(e, strict) {
    const rect = el.board.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const c = Math.floor(x / S.cell), r = Math.floor(y / S.cell);
    if (r < 0 || r >= S.rows || c < 0 || c >= S.cols) return null;
    if (strict) {
      const dx = x - (c + 0.5) * S.cell, dy = y - (r + 0.5) * S.cell;
      if (Math.sqrt(dx * dx + dy * dy) > S.cell * 0.44) return null;   // makes diagonals easy
    }
    return S.grid[r][c];
  }

  function onDown(e) {
    if (!S.running || S.paused || S.busy || S.ended) return;
    if (e.button != null && e.button !== 0) return;
    const t = tileAt(e, false);
    if (!t) return;
    e.preventDefault();
    try { el.board.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    S.dragging = true;
    S.chain = [t];
    clearHint();
    t.el.classList.add("is-linked");
    drawLine(e);
  }
  function onMove(e) {
    if (!S.dragging) return;
    e.preventDefault();
    const t = tileAt(e, true);
    if (t) {
      const ch = S.chain, last = ch[ch.length - 1];
      if (t !== last) {
        if (ch.length >= 2 && t === ch[ch.length - 2]) {
          last.el.classList.remove("is-linked");
          ch.pop();
        } else if (!ch.includes(t) && adjacent(last, t)) {
          ch.push(t);
          t.el.classList.add("is-linked");
        }
      }
    }
    drawLine(e);
  }
  function onUp() {
    if (!S.dragging) return;
    S.dragging = false;
    const chain = S.chain;
    S.chain = [];
    chain.forEach(t => t.el.classList.remove("is-linked"));
    drawLine();
    resolveChain(chain);
  }
  function cancelDrag() {
    if (!S.dragging) return;
    S.dragging = false;
    S.chain.forEach(t => t.el.classList.remove("is-linked"));
    S.chain = [];
    drawLine();
  }

  function drawLine(e) {
    const pts = S.chain.map(t => ((t.c + 0.5) * S.cell).toFixed(1) + "," + ((t.r + 0.5) * S.cell).toFixed(1));
    el.lineGlow.setAttribute("points", pts.join(" "));
    el.lineCore.setAttribute("points", pts.join(" "));
    const n = S.chain.length;
    if (n >= 2 && e) {
      const rect = el.boardWrap.getBoundingClientRect();
      el.chainBadge.textContent = n + (n >= S.sc.minChain ? "  ·  x" + lenMult(n).toFixed(2).replace(/\.?0+$/, "") : "");
      el.chainBadge.style.transform = "translate(" + (e.clientX - rect.left) + "px," + (e.clientY - rect.top - 54) + "px)";
      el.chainBadge.classList.add("is-show");
      el.chainBadge.classList.toggle("is-ready", n >= S.sc.minChain);
    } else if (n < 2) {
      el.chainBadge.classList.remove("is-show");
    }
  }

  /* ── RESOLVE ─────────────────────────────────────────────────────── */
  const lenMult = n => 1 + Math.max(0, n - 3) * 0.25;
  const comboMult = () => 1 + Math.min(Math.max(0, S.combo - 1), 4) * 0.25;

  function resolveChain(chain) {
    const sc = S.sc;
    if (!chain.length) return;
    if (chain.length < sc.minChain) {
      if (chain.length === 1) {
        const it = chain[0].item;
        toast('<img src="' + it.image + '" alt=""><span><b>' + esc(it.name) + "</b> Drag through " + (sc.minChain - 1) + "+ neighbours to chain it</span>", "html");
      } else {
        toast("Chains need at least " + sc.minChain + " items.");
      }
      return;
    }
    const items = chain.map(t => t.item);
    let common = null, bad = -1;
    for (let i = 0; i < items.length; i++) {
      const ks = sc.keysOf(items[i], chain[i]);
      common = common === null ? ks.slice() : common.filter(k => ks.includes(k));
      if (!common.length) { bad = i; break; }
    }
    if (bad >= 0) wrongChain(chain, items, bad);
    else goodChain(chain, items, common);
  }

  function wrongChain(chain, items, bad) {
    const sc = S.sc;
    S.combo = 0;
    chain.forEach((t, i) => {
      t.el.classList.remove("is-wrong", "is-culprit");
      void t.el.offsetWidth;
      t.el.classList.add("is-wrong");
      if (i === bad) t.el.classList.add("is-culprit");
    });
    setTimeout(() => chain.forEach(t => t.el.classList.remove("is-wrong", "is-culprit")), 900);
    let penalty = sc.onWrong ? sc.onWrong() : null;
    if (sc.limit.type === "moves") { S.moves--; penalty = penalty ? penalty + ", -1 move" : "-1 move"; }
    if (sc.afterMove) sc.afterMove();
    toast('<img src="' + items[bad].image + '" alt=""><span><b>Not a match.</b> ' + esc(sc.explain(items, bad)) + (penalty ? " <em>(" + esc(penalty) + ")</em>" : "") + "</span>", "html", 4200);
    el.toast.classList.add("is-bad");
    updateHud();
    refreshGoals();
    checkEnd();
  }

  async function goodChain(chain, items, keys) {
    const sc = S.sc;
    S.busy = true;
    S.combo++;
    S.chainsMade++;
    S.longest = Math.max(S.longest, chain.length);
    if (sc.limit.type === "moves") S.moves--;
    const res = sc.onChain(items, keys, chain) || {};
    let base = 0;
    chain.forEach(t => { base += 10 * (sc.pointsFor ? sc.pointsFor(t) : 1); });
    const pts = Math.round(base * lenMult(chain.length) * comboMult());
    S.score += pts;
    items.forEach(it => S.seen.set(it.key, it));

    // Feedback
    const last = chain[chain.length - 1];
    floatText("+" + pts, last, "pts");
    const praise = chain.length >= 8 ? "Amazing chain!" : chain.length >= 6 ? "Great chain!" : chain.length >= 5 ? "Nice chain!" : null;
    if (S.combo >= 2) floatText("Combo x" + comboMult().toFixed(2).replace(/\.?0+$/, ""), chain[0], "combo");
    if (praise) burst(praise);
    if (res.label) {
      if (res.img) toast('<img src="' + res.img + '" alt=""><span><b>' + esc(res.label) + "</b> " + (res.sub ? esc(res.sub) : "") + "</span>", "html", 3200);
      else toast(res.label, "good");
    }
    const target = res.target ? root.querySelector(res.target) : null;
    if (target) flyTo(chain, target);

    // Remove
    chain.forEach((t, i) => setTimeout(() => t.el.classList.add("is-pop"), i * 40));
    await sleep(chain.length * 40 + 280);
    chain.forEach(t => { t.el.remove(); S.grid[t.r][t.c] = null; });

    // Gravity + refill
    let maxDur = 0;
    for (let c = 0; c < S.cols; c++) {
      let write = S.rows - 1;
      for (let r = S.rows - 1; r >= 0; r--) {
        const t = S.grid[r][c];
        if (!t) continue;
        if (r !== write) {
          S.grid[write][c] = t; S.grid[r][c] = null;
          const from = t.r; t.r = write;
          maxDur = Math.max(maxDur, placeTile(t, true, from));
        }
        write--;
      }
      const empty = write + 1;
      for (let r = write; r >= 0; r--) {
        const t = makeTile(sc.spawn(), r, c);
        S.grid[r][c] = t;
        maxDur = Math.max(maxDur, placeTile(t, true, r - empty - 0.4));
      }
    }
    if (sc.afterMove) sc.afterMove();
    updateHud();
    refreshGoals();
    await sleep(maxDur * 1000 + 40);
    S.busy = false;
    if (!checkEnd()) ensureMoves();
  }

  function checkEnd() {
    const sc = S.sc;
    if (S.ended) return true;
    if (sc.isWon()) { endGame(true, sc.winText || "Every goal is done. Great sorting!"); return true; }
    const lose = sc.extraLose ? sc.extraLose() : null;
    if (lose) { endGame(false, lose); return true; }
    if (sc.limit.type === "moves" && S.moves <= 0) { endGame(false, "Out of " + (sc.limitLabel || "moves").toLowerCase() + " before the goals were done."); return true; }
    return false;
  }

  /* ── EFFECTS ─────────────────────────────────────────────────────── */
  function floatText(text, tile, kind) {
    const n = document.createElement("div");
    n.className = "rcg-float-text is-" + kind;
    n.textContent = text;
    n.style.left = (tile.c + 0.5) * S.cell + "px";
    n.style.top = (tile.r + 0.5) * S.cell + "px";
    el.board.appendChild(n);
    setTimeout(() => n.remove(), 1100);
  }
  function burst(text) {
    const n = document.createElement("div");
    n.className = "rcg-burst";
    n.textContent = text;
    el.boardWrap.appendChild(n);
    setTimeout(() => n.remove(), 1200);
  }
  // Generic effects used by the non-chain modes (fixed-position fx layer).
  function popAt(text, target, kind) {
    const r = target.getBoundingClientRect();
    const n = document.createElement("div");
    n.className = "rcg-float-text rcg-pop-fixed is-" + kind;
    n.textContent = text;
    n.style.left = r.left + r.width / 2 + "px";
    n.style.top = r.top + r.height / 3 + "px";
    el.fx.appendChild(n);
    setTimeout(() => n.remove(), 1100);
  }
  function bump(target) {
    target.classList.remove("is-hit");
    void target.offsetWidth;
    target.classList.add("is-hit");
  }
  function flyRect(src, from, toEl) {
    const tr = toEl.getBoundingClientRect();
    const size = Math.min(from.width, 72);
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.className = "rcg-fly";
    img.style.width = size + "px";
    img.style.height = size + "px";
    img.style.left = from.left + from.width / 2 - size / 2 + "px";
    img.style.top = from.top + from.height / 2 - size / 2 + "px";
    el.fx.appendChild(img);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const s = Math.min(1, tr.width / size);
      img.style.transform = "translate(" + (tr.left + tr.width / 2 - from.left - from.width / 2) + "px," + (tr.top + tr.height / 2 - from.top - from.height / 2) + "px) scale(" + s.toFixed(2) + ")";
    }));
    setTimeout(() => img.remove(), 640);
  }
  function flyImg(src, fromEl, toEl) { flyRect(src, fromEl.getBoundingClientRect(), toEl); }

  function flyTo(chain, target) {
    const tr = target.getBoundingClientRect();
    const tx = tr.left + tr.width / 2, ty = tr.top + tr.height / 2;
    chain.slice(0, 8).forEach((t, i) => {
      const r = t.el.getBoundingClientRect();
      const img = document.createElement("img");
      img.src = t.item.image;
      img.alt = "";
      img.className = "rcg-fly";
      const size = Math.min(r.width, 60);
      img.style.width = size + "px";
      img.style.height = size + "px";
      img.style.left = (r.left + r.width / 2 - size / 2) + "px";
      img.style.top = (r.top + r.height / 2 - size / 2) + "px";
      el.fx.appendChild(img);
      setTimeout(() => {
        img.style.transform = "translate(" + (tx - r.left - r.width / 2) + "px," + (ty - r.top - r.height / 2) + "px) scale(.35)";
        img.style.opacity = "0.2";
      }, 30 + i * 45);
      setTimeout(() => { img.remove(); target.classList.remove("is-hit"); void target.offsetWidth; target.classList.add("is-hit"); }, 680 + i * 45);
    });
  }

  let hintTimer = null;
  function showHint() {
    if (!S.running || S.paused || S.busy || S.ended) return;
    if (S.hintsLeft <= 0) { toast("No hints left in this mission."); return; }
    if (S.sc.kind === "custom") {
      if (S.sc.hint && S.sc.hint()) { S.hintsLeft--; updateHud(); }
      return;
    }
    const path = findChain();
    if (!path) { ensureMoves(); return; }
    S.hintsLeft--;
    S.combo = 0;
    updateHud();
    clearHint();
    path.forEach(t => t.el.classList.add("is-hint"));
    hintTimer = setTimeout(clearHint, 2200);
  }
  function clearHint() {
    clearTimeout(hintTimer);
    el.board.querySelectorAll(".is-hint").forEach(n => n.classList.remove("is-hint"));
  }

  /* ── CLICKS ──────────────────────────────────────────────────────── */
  function playRandom() {
    const avail = MODES.map(m => m.id);
    const lastMode = load("rcg_last_mode", null);
    let mode = avail[Math.floor(Math.random() * avail.length)];
    if (mode === lastMode && Math.random() < 0.7) mode = avail[(avail.indexOf(mode) + 1 + Math.floor(Math.random() * (avail.length - 1))) % avail.length];
    store("rcg_last_mode", mode);
    startMode(mode);
  }

  function onClick(e) {
    const b = e.target.closest("[data-act]");
    if (!b || !root.contains(b)) return;
    const act = b.dataset.act;
    const sc = S.sc;
    switch (act) {
      case "play-random": closeModal(); playRandom(); break;
      case "mode": startMode(b.dataset.mode); break;
      case "go": beginPlay(); break;
      case "reroll": startMode(sc.mode, sc.level); break;
      case "pause": if (S.paused) resumeGame(); else if (S.running) pauseGame(); break;
      case "resume": resumeGame(); break;
      case "hint": showHint(); break;
      case "restart": case "replay": closeModal(); startMode(sc.mode, sc.level, sc.seed); break;
      case "new": closeModal(); startMode(sc.mode, sc.level); break;
      case "next": closeModal(); startMode(sc.mode, sc.level + 1); break;
      case "back":
        S.running = false; S.ended = true; stopTimer(); cancelDrag(); closeModal();
        if (S.sc && S.sc.destroy) S.sc.destroy();
        renderHub(); showScreen("hub");
        break;
    }
  }

  /* ══════════════════ INIT ══════════════════ */
  root.innerHTML = '<p class="rcg-loading">Loading puzzles…</p>';

  // Preload every item and DIY image; anything that fails to load is left out.
  const srcs = new Set();
  const diyMap = typeof diyImages !== "undefined" ? diyImages : {};
  Object.keys(itemDatabase).forEach(k => {
    const d = itemDatabase[k];
    if (d && d.image) srcs.add(d.image);
    (d && d.diys || []).forEach(p => { if (diyMap[p.name]) srcs.add("images/" + diyMap[p.name]); });
  });
  Promise.all(Array.from(srcs).map(src => new Promise(res => {
    const img = new Image();
    img.onload = () => res();
    img.onerror = () => { brokenImages.add(src); res(); };
    img.src = src;
  }))).then(() => {
    buildItems();
    buildConditions();
    if (ITEMS.length < 4) {
      root.innerHTML = '<p class="rcg-loading">Not enough items with images to build a puzzle.</p>';
      return;
    }
    buildShell();
    renderHub();
  });
})();
