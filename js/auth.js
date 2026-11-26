// ════════════════════════════════════════════════════════════
//  LOGIN / SIGN-UP  ·  js/auth.js   (loaded on every page)
//
//  The 👤 button opens a panel (on auth.html the panel is the page):
//    • Log in       → username (or email) + password
//    • Create account → username + email + password
//    • Continue as guest → closes the panel / back to index.html
//  After logging in, a menu offers: My account · Shares · Main page.
//
//  Usernames are unique (case-insensitive). If one is taken, free
//  alternatives are suggested. Errors say exactly which field is wrong.
//
//  Username login needs supabase/auth_setup.sql to be run once in the
//  Supabase SQL editor (function rh_login_lookup). Until then, logging
//  in with an email still works and the panel says so.
// ════════════════════════════════════════════════════════════
(function () {
  const USERNAME_MIN = 3;
  const USERNAME_MAX = 24;
  const PASSWORD_MIN = 6;

  function client() {
    return window.supabase;
  }

  // ── Result of a confirmation-email link ─────────────────────
  // Supabase sends people back with e.g. #access_token=…&type=signup
  // or #error_code=otp_expired&error_description=…  Read it now,
  // before supabase-js removes it from the address bar.
  const emailLinkResult = (function () {
    try {
      const h = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
      const q = new URLSearchParams(window.location.search);
      const get = (k) => h.get(k) || q.get(k);
      if (get("error_code") || get("error")) {
        return { error: get("error_code") || get("error"), description: get("error_description") || "" };
      }
      if (get("type") && (h.get("access_token") || q.get("code") || q.get("token_hash"))) {
        return { type: get("type") };
      }
    } catch (_) {}
    return null;
  })();

  // Where confirmation links should bring people back to
  function confirmRedirectUrl() {
    return window.location.origin + "/index.html";
  }

  async function resendConfirmation(email) {
    const { error } = await client().auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: confirmRedirectUrl() }
    });
    if (!error) return null;
    const m = error.message || "";
    if (/after \d+ seconds|rate limit|too many/i.test(m)) {
      const s = (m.match(/after (\d+) seconds/) || [])[1];
      return s ? `Please wait ${s} seconds before asking for another email.` : "Please wait a minute before asking for another email.";
    }
    return m || "Couldn't send the email. Please try again.";
  }

  function currentPath() {
    return window.location.pathname || "";
  }
  function isAuthPage() {
    const p = currentPath();
    return p.endsWith("auth.html") || p.endsWith("/auth");
  }
  function isProtectedPage() {
    return currentPath().endsWith("account.html");
  }
  function isIndexPage() {
    const p = currentPath();
    return p === "" || p.endsWith("/") || p.endsWith("index.html");
  }

  async function getSession() {
    const sbClient = client();
    if (!sbClient?.auth?.getSession) return null;
    const { data, error } = await sbClient.auth.getSession();
    if (error) console.error(error);
    return data?.session || null;
  }

  function escapeHtml(s) {
    const d = document.createElement("div");
    d.textContent = s == null ? "" : String(s);
    return d.innerHTML;
  }

  // ══════════════════════════════════════════════════════════
  //  STYLES
  // ══════════════════════════════════════════════════════════
  function injectAuthStyles() {
    if (document.getElementById("auth-nav-styles")) return;
    const style = document.createElement("style");
    style.id = "auth-nav-styles";
    style.textContent = `
      nav { flex-wrap: wrap; }
      .nav-ctrl-group { display: flex; align-items: center; margin-left: auto; flex-shrink: 0; }
      .nav-ctrl-group.nav-ctrl-fixed { position: fixed; top: 16px; right: 16px; z-index: 1000; margin-left: 0; }
      .nav-ctrl-group .theme-switcher { margin-left: 0; }
      .nav-ctrl-group a.auth-person-btn {
        margin-right: 28px;
        background: rgba(255, 255, 255, 0.55);
        border-color: rgba(255, 255, 255, 0.65);
        display: inline-flex; align-items: center; justify-content: center;
        font-size: 13px; line-height: 1; text-decoration: none; padding: 0; flex-shrink: 0;
        position: relative;
      }
      .auth-person-btn.is-signed-in::after {
        content: ""; position: absolute; right: -2px; bottom: -2px;
        width: 8px; height: 8px; border-radius: 50%;
        background: #2fbf71; border: 2px solid #fff;
      }
      [data-theme="dark"] .nav-ctrl-group a.auth-person-btn {
        background: rgba(45, 60, 58, 0.9);
        border-color: rgba(160, 220, 200, 0.35);
      }

      /* ── Panel (modal on normal pages, inline on auth.html) ── */
      .auth-overlay {
        position: fixed; inset: 0; z-index: 5000;
        display: flex; align-items: center; justify-content: center;
        padding: 16px;
        background: rgba(10, 20, 40, 0.45);
        backdrop-filter: blur(4px);
        animation: authFade 0.18s ease;
      }
      @keyframes authFade { from { opacity: 0; } to { opacity: 1; } }
      .auth-panel, #auth-box {
        position: relative;
        width: 100%; max-width: 380px; box-sizing: border-box;
        max-height: calc(100vh - 32px); overflow-y: auto;
        padding: 26px 24px 20px;
        border-radius: 22px;
        background: rgba(255, 255, 255, 0.92);
        box-shadow: 0 18px 50px rgba(0, 0, 0, 0.25);
        font-family: "DM Sans", sans-serif;
        color: #1d2b3a;
        animation: authPop 0.2s ease;
      }
      #auth-box { margin: 56px auto 40px; background: rgba(255, 255, 255, 0.6); backdrop-filter: blur(12px); }
      @keyframes authPop { from { transform: translateY(10px); opacity: 0; } to { transform: none; opacity: 1; } }
      .auth-close {
        position: absolute; top: 10px; right: 14px;
        border: none; background: none; font-size: 1.4rem; line-height: 1;
        color: #7a8696; cursor: pointer;
      }
      .auth-panel h2, #auth-box h2 {
        margin: 0 0 6px; text-align: center;
        font-family: "Gasoek One", sans-serif; font-size: 1.5rem; font-weight: 400;
        color: #0e0973;
      }
      .auth-sub { text-align: center; margin: 0 0 16px; font-size: 0.9rem; color: #4a5562; }
      .auth-field { display: block; margin-bottom: 12px; }
      .auth-label { display: block; font-size: 0.8rem; font-weight: 700; margin: 0 0 4px 12px; color: #3a4654; }
      .auth-field input {
        width: 100%; box-sizing: border-box;
        padding: 11px 14px;
        border: 2px solid transparent; border-radius: 999px;
        background: #fff; font: inherit; font-size: 1rem; color: #1d2b3a;
        box-shadow: inset 0 0 0 1px rgba(0,0,0,0.08);
        outline: none;
      }
      .auth-field input:focus { border-color: #8ac4c6; }
      .auth-field input[aria-invalid="true"] { border-color: #e04848; background: #fff6f6; }
      .auth-field-msg { display: block; min-height: 0; margin: 4px 12px 0; font-size: 0.8rem; line-height: 1.35; }
      .auth-field-msg.err { color: #c62828; }
      .auth-field-msg.ok  { color: #2a7a2a; }
      .auth-chip {
        display: inline-block; margin: 4px 4px 0 0; padding: 2px 10px;
        border: none; border-radius: 20px; cursor: pointer;
        background: rgba(138, 196, 198, 0.3); color: #0e4a4c; font: inherit; font-size: 0.8rem; font-weight: 700;
      }
      .auth-chip:hover { background: rgba(138, 196, 198, 0.55); }
      .auth-btn {
        display: block; width: 100%; margin-top: 8px; padding: 12px 16px;
        border: none; border-radius: 999px; cursor: pointer;
        font: inherit; font-weight: 800; text-align: center; text-decoration: none; box-sizing: border-box;
        background: linear-gradient(135deg, #89f19e, #8ac4c6); color: #1a3d2e;
      }
      .auth-btn:disabled { opacity: 0.6; cursor: wait; }
      .auth-btn.secondary { background: #e6eaee; color: #2a3440; }
      .auth-btn.menu { text-align: left; padding-left: 20px; }
      .auth-form-msg { min-height: 1.2em; margin: 10px 0 0; text-align: center; font-size: 0.88rem; }
      .auth-form-msg.err { color: #c62828; }
      .auth-form-msg.ok  { color: #2a7a2a; }
      .auth-links { display: flex; flex-direction: column; align-items: center; gap: 6px; margin-top: 14px; font-size: 0.9rem; }
      .auth-link { border: none; background: none; padding: 0; font: inherit; color: #0e0973; font-weight: 700; cursor: pointer; text-decoration: underline; }
      .auth-link.muted { color: #5a6573; font-weight: 400; }
      .auth-divider { height: 1px; margin: 14px 0 4px; background: rgba(0,0,0,0.08); }

      [data-theme="dark"] .auth-panel, [data-theme="dark"] #auth-box { background: rgba(24, 36, 34, 0.96); color: #e8f4ec; }
      [data-theme="dark"] .auth-panel h2, [data-theme="dark"] #auth-box h2 { color: #b8e6ff; }
      [data-theme="dark"] .auth-sub, [data-theme="dark"] .auth-label { color: #b9c9c2; }
      [data-theme="dark"] .auth-field input { background: rgba(10, 22, 20, 0.95); color: #e8f4ec; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
      [data-theme="dark"] .auth-field input[aria-invalid="true"] { background: rgba(80, 20, 20, 0.5); }
      [data-theme="dark"] .auth-field-msg.err, [data-theme="dark"] .auth-form-msg.err { color: #ff9a9a; }
      [data-theme="dark"] .auth-field-msg.ok,  [data-theme="dark"] .auth-form-msg.ok  { color: #8fe0a0; }
      [data-theme="dark"] .auth-btn.secondary { background: rgba(255,255,255,0.12); color: #e8f4ec; }
      [data-theme="dark"] .auth-link { color: #b8e6ff; }
      [data-theme="dark"] .auth-link.muted { color: #9fb0a8; }
      [data-theme="dark"] .auth-chip { color: #d6f5f2; background: rgba(138, 196, 198, 0.25); }

      @media (max-width: 768px) {
        .nav-ctrl-group a.auth-person-btn { margin-right: 14px; width: 20px; height: 20px; font-size: 11px; }
        .nav-ctrl-group.nav-ctrl-fixed { top: 10px; right: 10px; }
        #auth-box { margin: 32px 16px 28px; width: auto; }
        .auth-field input, .auth-btn { font-size: 16px; min-height: 46px; }
        body > h1[style] { font-size: 1.5rem !important; margin-top: 16px !important; padding: 0 12px; }
      }
      @media (max-width: 480px) {
        .nav-ctrl-group a.auth-person-btn { margin-right: 10px; }
        .auth-panel, #auth-box { padding: 22px 16px 16px; }
      }
    `;
    document.head.appendChild(style);
  }

  // ══════════════════════════════════════════════════════════
  //  PROFILES & USERNAMES
  // ══════════════════════════════════════════════════════════
  async function getProfile(userId) {
    const { data, error } = await client()
      .from("profiles")
      .select("id, display_name")
      .eq("id", userId)
      .maybeSingle();
    if (error) console.error(error);
    return data;
  }

  // Returns { profile } or { error: 'taken' | 'failed' }
  async function ensureProfile(userId, displayName) {
    const existing = await getProfile(userId);
    if (existing?.display_name) return { profile: existing };

    const { data, error } = await client()
      .from("profiles")
      .insert({ id: userId, display_name: displayName })
      .select("id, display_name")
      .single();

    if (error) {
      console.error(error);
      return { error: error.code === "23505" ? "taken" : "failed" };
    }
    return { profile: data };
  }

  function validateUsername(name) {
    if (!name) return "Enter a username.";
    if (/\s/.test(name)) return "Usernames can't contain spaces. Try " + name.replace(/\s+/g, "_") + ".";
    if (name.length < USERNAME_MIN) return `Username must be at least ${USERNAME_MIN} characters.`;
    if (name.length > USERNAME_MAX) return `Username must be ${USERNAME_MAX} characters or less.`;
    if (!/^[A-Za-z0-9_]+$/.test(name)) return "Use only letters, numbers and _ in your username.";
    return null;
  }

  function validateEmail(email) {
    if (!email) return "Enter your email.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return "This doesn't look like an email address (example: name@mail.com).";
    return null;
  }

  // Escape LIKE wildcards so "eco_anna" only matches itself
  function likeEscape(s) {
    return s.replace(/[\\%_]/g, (m) => "\\" + m);
  }

  async function isUsernameTaken(name) {
    const { data, error } = await client()
      .from("profiles")
      .select("id")
      .ilike("display_name", likeEscape(name))
      .limit(1);
    if (error) throw error;
    return (data || []).length > 0;
  }

  // Up to `count` free usernames based on `name`
  async function suggestUsernames(name, count = 3) {
    let base = (name || "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 17);
    if (base.length < USERNAME_MIN) base = (base + "eco").slice(0, 17);
    let taken = new Set();
    try {
      const { data } = await client()
        .from("profiles")
        .select("display_name")
        .ilike("display_name", likeEscape(base) + "%")
        .limit(300);
      taken = new Set((data || []).map((p) => (p.display_name || "").toLowerCase()));
    } catch (_) {}
    const rnd = (min, max) => Math.floor(min + Math.random() * (max - min));
    const pool = [
      base + "_eco", base + rnd(10, 100), base + "_green",
      base + new Date().getFullYear(), base + "_recycles", base + rnd(100, 1000), base + "_" + rnd(10, 100)
    ];
    const out = [];
    for (const c of pool) {
      if (c.length <= USERNAME_MAX && !taken.has(c.toLowerCase()) && !out.includes(c)) out.push(c);
      if (out.length >= count) break;
    }
    return out;
  }

  function maskEmail(email) {
    const [u, d] = String(email || "").split("@");
    if (!d) return email || "";
    return (u.length <= 2 ? u[0] + "*" : u.slice(0, 2) + "*".repeat(Math.min(5, u.length - 2))) + "@" + d;
  }

  // ══════════════════════════════════════════════════════════
  //  PANEL
  // ══════════════════════════════════════════════════════════
  let overlay = null;
  let panelEl = null;
  let lastFocus = null;

  function container() {
    if (isAuthPage()) return document.getElementById("auth-box");
    return panelEl;
  }

  function openPanel(view, opts) {
    injectAuthStyles();
    if (!isAuthPage() && !panelEl) {
      lastFocus = document.activeElement;
      overlay = document.createElement("div");
      overlay.className = "auth-overlay";
      overlay.innerHTML = `<div class="auth-panel" role="dialog" aria-modal="true" aria-labelledby="auth-title"></div>`;
      panelEl = overlay.firstElementChild;
      overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) closePanel(); });
      document.addEventListener("keydown", onPanelKey);
      document.body.appendChild(overlay);
    }
    render(view, opts || {});
  }

  function onPanelKey(e) {
    if (e.key === "Escape") closePanel();
  }

  function closePanel() {
    if (overlay) overlay.remove();
    overlay = null;
    panelEl = null;
    document.removeEventListener("keydown", onPanelKey);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // Guest: close the panel; elsewhere go back to the main page
  function continueAsGuest() {
    if (isAuthPage() || !isIndexPage()) {
      window.location.href = "index.html";
      return;
    }
    closePanel();
  }

  function goMainPage() {
    if (isIndexPage() && !isAuthPage()) closePanel();
    else window.location.href = "index.html";
  }

  function field(id, label, type, attrs = "") {
    return `<label class="auth-field">
        <span class="auth-label">${label}</span>
        <input id="${id}" type="${type}" ${attrs}>
        <span class="auth-field-msg" id="${id}-msg" aria-live="polite"></span>
      </label>`;
  }

  function closeBtn() {
    return isAuthPage() ? "" : `<button type="button" class="auth-close" data-act="close" aria-label="Close">×</button>`;
  }

  function guestLink() {
    return `<button type="button" class="auth-link muted" data-act="guest">Continue as guest</button>`;
  }

  // Shows a message under one field; `chips` = clickable suggestions
  function setFieldMsg(id, text, kind = "err", chips = [], onChip) {
    const input = document.getElementById(id);
    const msg = document.getElementById(id + "-msg");
    if (input) input.setAttribute("aria-invalid", kind === "err" && text ? "true" : "false");
    if (!msg) return;
    msg.className = "auth-field-msg " + (text ? kind : "");
    msg.innerHTML = escapeHtml(text || "") +
      (chips.length ? "<br>" + chips.map((c) => `<button type="button" class="auth-chip" data-chip="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("") : "");
    msg.querySelectorAll(".auth-chip").forEach((b) =>
      b.addEventListener("click", () => onChip && onChip(b.dataset.chip)));
  }

  // resendEmail: show a "Send a new confirmation email" button for this address
  function setFormMsg(text, kind = "err", resendEmail = "") {
    const el = document.getElementById("auth-form-msg");
    if (!el) return;
    el.className = "auth-form-msg " + (text ? kind : "");
    el.innerHTML = escapeHtml(text || "") +
      (resendEmail ? `<br><button type="button" class="auth-link" id="auth-resend-btn">Send a new confirmation email</button>` : "");
    const btn = document.getElementById("auth-resend-btn");
    if (btn) btn.addEventListener("click", async () => {
      btn.disabled = true;
      const err = await resendConfirmation(resendEmail);
      setFormMsg(err || `New confirmation email sent to ${maskEmail(resendEmail)}. Check your inbox (and spam folder).`, err ? "err" : "ok");
    });
  }

  function clearMessages() {
    const box = container();
    if (!box) return;
    box.querySelectorAll(".auth-field-msg").forEach((m) => { m.textContent = ""; m.className = "auth-field-msg"; });
    box.querySelectorAll("input").forEach((i) => i.setAttribute("aria-invalid", "false"));
    setFormMsg("");
  }

  function setBusy(busy, label) {
    const btn = document.getElementById("auth-submit");
    if (!btn) return;
    if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label || "Please wait…"; }
    else if (btn.dataset.label) btn.textContent = btn.dataset.label;
    btn.disabled = busy;
  }

  // ── Views ──────────────────────────────────────────────────
  function render(view, opts = {}) {
    const box = container();
    if (!box) return;

    if (view === "login") {
      box.innerHTML = `${closeBtn()}
        <h2 id="auth-title">Log in</h2>
        <p class="auth-sub">Welcome back to RecycleHelper</p>
        ${opts.notice ? `<p class="auth-form-msg ${opts.noticeKind || "ok"}" style="margin:0 0 12px">${escapeHtml(opts.notice)}</p>` : ""}
        <form id="auth-form" novalidate>
          ${field("auth-login", "Username", "text", 'autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="Your username or email"')}
          ${field("auth-password", "Password", "password", 'autocomplete="current-password" placeholder="Your password"')}
          <button type="submit" class="auth-btn" id="auth-submit">Log in</button>
          <p class="auth-form-msg" id="auth-form-msg" aria-live="polite"></p>
        </form>
        <div class="auth-links">
          <span>No account yet? <button type="button" class="auth-link" data-act="register">Create an account</button></span>
          ${guestLink()}
        </div>`;
      if (opts.login) document.getElementById("auth-login").value = opts.login;
      document.getElementById("auth-form").addEventListener("submit", (e) => { e.preventDefault(); doLogin(); });
    }

    else if (view === "register") {
      box.innerHTML = `${closeBtn()}
        <h2 id="auth-title">Create account</h2>
        <p class="auth-sub">Your username is how others see you on Shares</p>
        <form id="auth-form" novalidate>
          ${field("auth-username", "Username", "text", `autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="${USERNAME_MAX}" placeholder="e.g. EcoAnna"`)}
          ${field("auth-email", "Email", "email", 'autocomplete="email" placeholder="name@mail.com"')}
          ${field("auth-password", "Password", "password", `autocomplete="new-password" placeholder="At least ${PASSWORD_MIN} characters"`)}
          ${field("auth-password2", "Repeat password", "password", 'autocomplete="new-password" placeholder="Type it again"')}
          <button type="submit" class="auth-btn" id="auth-submit">Create account</button>
          <p class="auth-form-msg" id="auth-form-msg" aria-live="polite"></p>
        </form>
        <div class="auth-links">
          <span>Already have an account? <button type="button" class="auth-link" data-act="login">Log in</button></span>
          ${guestLink()}
        </div>`;
      if (opts.username) document.getElementById("auth-username").value = opts.username;
      if (opts.email) document.getElementById("auth-email").value = opts.email;
      setupLiveUsernameCheck("auth-username");
      document.getElementById("auth-form").addEventListener("submit", (e) => { e.preventDefault(); doRegister(); });
    }

    else if (view === "menu") {
      const name = opts.name ? "@" + escapeHtml(opts.name) : "";
      const title = opts.confirmed ? "Email confirmed!" : opts.newAccount ? "Account created!" : opts.welcome ? "You're logged in!" : "Your account";
      box.innerHTML = `${closeBtn()}
        <h2 id="auth-title">${title}</h2>
        <p class="auth-sub">${name ? `Hi, <b>${name}</b>! ` : ""}Where would you like to go?</p>
        <a class="auth-btn menu" href="account.html">👤&nbsp; My account</a>
        <a class="auth-btn menu" href="shares.html">🖼&nbsp; Shares</a>
        <button type="button" class="auth-btn menu secondary" data-act="main">🏠&nbsp; Continue to the main page</button>
        <div class="auth-divider"></div>
        <div class="auth-links"><button type="button" class="auth-link muted" data-act="logout">Log out</button></div>`;
    }

    else if (view === "setup") {
      box.innerHTML = `${closeBtn()}
        <h2 id="auth-title">Choose a username</h2>
        <p class="auth-sub">This is how you appear on Shares</p>
        <form id="auth-form" novalidate>
          ${field("auth-username", "Username", "text", `autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="${USERNAME_MAX}" placeholder="e.g. EcoAnna"`)}
          <button type="submit" class="auth-btn" id="auth-submit">Save username</button>
          <p class="auth-form-msg" id="auth-form-msg" aria-live="polite"></p>
        </form>
        <div class="auth-links"><button type="button" class="auth-link muted" data-act="logout">Log out</button></div>`;
      setupLiveUsernameCheck("auth-username");
      document.getElementById("auth-form").addEventListener("submit", (e) => { e.preventDefault(); saveDisplayName(); });
    }

    else if (view === "check-email") {
      box.innerHTML = `${closeBtn()}
        <h2 id="auth-title">Check your email</h2>
        <p class="auth-sub">We sent a confirmation link to <b>${escapeHtml(opts.email || "your email")}</b>.
          Click it, then come back and log in with your username <b>${escapeHtml(opts.username || "")}</b>.</p>
        <button type="button" class="auth-btn" data-act="login">Go to log in</button>
        <p class="auth-form-msg" id="auth-form-msg" aria-live="polite"></p>
        <div class="auth-links">
          <button type="button" class="auth-link" id="auth-resend-again">Didn't get it? Send the email again</button>
          ${guestLink()}
        </div>`;
      document.getElementById("auth-resend-again").addEventListener("click", async (e) => {
        e.target.disabled = true;
        const err = await resendConfirmation(opts.email);
        setFormMsg(err || "Sent again. Check your inbox and spam folder.", err ? "err" : "ok");
        e.target.disabled = false;
      });
    }

    else if (view === "link-expired") {
      box.innerHTML = `${closeBtn()}
        <h2 id="auth-title">Link expired</h2>
        <p class="auth-sub">This confirmation link has expired or was already used.
          If you already confirmed, just log in. Otherwise we can send you a new link.</p>
        <form id="auth-form" novalidate>
          ${field("auth-email", "Email", "email", 'autocomplete="email" placeholder="The email you signed up with"')}
          <button type="submit" class="auth-btn" id="auth-submit">Send a new link</button>
          <p class="auth-form-msg" id="auth-form-msg" aria-live="polite"></p>
        </form>
        <div class="auth-links">
          <button type="button" class="auth-link" data-act="login">Log in</button>
          ${guestLink()}
        </div>`;
      document.getElementById("auth-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        clearMessages();
        const email = document.getElementById("auth-email").value.trim();
        const eErr = validateEmail(email);
        if (eErr) { setFieldMsg("auth-email", eErr); return; }
        setBusy(true, "Sending…");
        const err = await resendConfirmation(email);
        setBusy(false);
        setFormMsg(err || `New link sent to ${maskEmail(email)}. Check your inbox (and spam folder).`, err ? "err" : "ok");
      });
    }

    // Shared buttons
    box.querySelectorAll("[data-act]").forEach((el) => {
      el.addEventListener("click", () => {
        const act = el.dataset.act;
        if (act === "close") closePanel();
        else if (act === "guest") continueAsGuest();
        else if (act === "register") render("register", readTypedLogin());
        else if (act === "login") render("login", { login: opts.username || "" });
        else if (act === "main") goMainPage();
        else if (act === "logout") logout();
      });
    });

    const first = box.querySelector("input");
    if (first) setTimeout(() => first.focus(), 30);
  }

  // Carry what was typed in the login box over to sign-up
  function readTypedLogin() {
    const v = document.getElementById("auth-login")?.value?.trim() || "";
    return v.includes("@") ? { email: v } : { username: v };
  }

  // Live "✓ available / taken" while typing a username
  function setupLiveUsernameCheck(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    let timer = null;
    let seq = 0;
    const fill = (name) => { input.value = name; input.dispatchEvent(new Event("input")); input.focus(); };
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const name = input.value.trim();
      const mySeq = ++seq;
      if (!name) { setFieldMsg(inputId, ""); return; }
      const err = validateUsername(name);
      if (err) { setFieldMsg(inputId, err); return; }
      setFieldMsg(inputId, "Checking…", "ok");
      timer = setTimeout(async () => {
        try {
          const taken = await isUsernameTaken(name);
          if (mySeq !== seq) return;
          if (!taken) { setFieldMsg(inputId, "✓ This username is free.", "ok"); return; }
          const ideas = await suggestUsernames(name);
          if (mySeq !== seq) return;
          setFieldMsg(inputId, `"${name}" is already taken. Try one of these:`, "err", ideas, fill);
        } catch (_) {
          if (mySeq === seq) setFieldMsg(inputId, "");
        }
      }, 400);
    });
  }

  // ══════════════════════════════════════════════════════════
  //  LOG IN
  // ══════════════════════════════════════════════════════════
  // Asks the database which email belongs to a username (and whether the
  // password is right). Returns { status, email? }.
  async function lookupLogin(login, password) {
    const { data, error } = await client().rpc("rh_login_lookup", { p_login: login, p_password: password });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883" || /function .*does not exist|could not find the function/i.test(error.message || "")) {
        return { status: "no_rpc" };
      }
      throw error;
    }
    return data || { status: "error" };
  }

  async function doLogin() {
    clearMessages();
    const login = document.getElementById("auth-login")?.value?.trim() || "";
    const password = document.getElementById("auth-password")?.value || "";

    let bad = false;
    if (!login) { setFieldMsg("auth-login", "Enter your username."); bad = true; }
    if (!password) { setFieldMsg("auth-password", "Enter your password."); bad = true; }
    if (bad) return;

    setBusy(true, "Logging in…");
    try {
      let email = null;
      let res;
      try {
        res = await lookupLogin(login, password);
      } catch (_) {
        setFormMsg("Couldn't reach the server. Check your internet connection and try again.");
        return;
      }

      const isEmail = login.includes("@");
      switch (res.status) {
        case "ok":
          email = res.email;
          break;
        case "no_user":
          setFieldMsg("auth-login",
            isEmail ? "No account uses this email." : `There's no account called "${login}". Check the spelling or create an account.`);
          return;
        case "wrong_password":
          setFieldMsg("auth-password", "Wrong password. Check it (is Caps Lock on?) and try again.");
          document.getElementById("auth-password")?.select();
          return;
        case "locked":
          setFormMsg(`Too many wrong passwords. Please wait ${Math.max(1, Math.ceil((res.retry_after || 60) / 60))} min and try again.`);
          return;
        case "not_confirmed":
          setFormMsg(`Please confirm your email first. We sent a link to ${maskEmail(res.email)}.`, "err", res.email);
          return;
        case "missing":
          setFormMsg("Enter your username and password.");
          return;
        case "no_rpc":
          // Database setup (supabase/auth_setup.sql) not run yet → email login only
          if (!isEmail) {
            setFieldMsg("auth-login", "Logging in with a username isn't switched on yet. Please use your email for now.");
            return;
          }
          email = login;
          break;
        default:
          setFormMsg("Something went wrong. Please try again.");
          return;
      }

      const { data, error } = await client().auth.signInWithPassword({ email, password });
      if (error) {
        const m = error.message || "";
        if (/email not confirmed/i.test(m)) setFormMsg(`Please confirm your email first. We sent a link to ${maskEmail(email)}.`, "err", email);
        else if (/invalid login credentials/i.test(m)) {
          // Only reachable without the database helper: Supabase can't tell which part is wrong
          setFieldMsg("auth-login", " ");
          setFieldMsg("auth-password", "Email or password is wrong.");
        }
        else if (/rate limit|too many/i.test(m)) setFormMsg("Too many attempts. Please wait a minute and try again.");
        else setFormMsg(m || "Couldn't log in. Please try again.");
        return;
      }

      const session = data?.session;
      if (!session) { setFormMsg("Couldn't log in. Please try again."); return; }
      await afterLogin(session, false);
    } finally {
      setBusy(false);
    }
  }

  async function afterLogin(session, newAccount) {
    // Username chosen during an older sign-up flow, saved until first login
    const pending = localStorage.getItem("pending_display_name");
    if (pending) {
      await ensureProfile(session.user.id, pending);
      localStorage.removeItem("pending_display_name");
    }
    const profile = await getProfile(session.user.id);
    if (!profile?.display_name) { render("setup"); return; }
    render("menu", { name: profile.display_name, welcome: true, newAccount });
  }

  // ══════════════════════════════════════════════════════════
  //  CREATE ACCOUNT
  // ══════════════════════════════════════════════════════════
  async function doRegister() {
    clearMessages();
    const username = document.getElementById("auth-username")?.value?.trim() || "";
    const email = document.getElementById("auth-email")?.value?.trim() || "";
    const password = document.getElementById("auth-password")?.value || "";
    const password2 = document.getElementById("auth-password2")?.value || "";
    const fillName = (n) => { const i = document.getElementById("auth-username"); if (i) { i.value = n; i.dispatchEvent(new Event("input")); } };

    // Check every field and show all problems at once
    let bad = false;
    const uErr = validateUsername(username);
    if (uErr) { setFieldMsg("auth-username", uErr); bad = true; }
    const eErr = validateEmail(email);
    if (eErr) { setFieldMsg("auth-email", eErr); bad = true; }
    if (!password) { setFieldMsg("auth-password", "Choose a password."); bad = true; }
    else if (password.length < PASSWORD_MIN) { setFieldMsg("auth-password", `Password is too short: use at least ${PASSWORD_MIN} characters.`); bad = true; }
    if (password && password2 !== password) { setFieldMsg("auth-password2", "The passwords don't match."); bad = true; }
    if (bad) return;

    setBusy(true, "Creating account…");
    try {
      // Username free?
      try {
        if (await isUsernameTaken(username)) {
          const ideas = await suggestUsernames(username);
          setFieldMsg("auth-username", `"${username}" is already taken. Try one of these:`, "err", ideas, fillName);
          return;
        }
      } catch (_) {
        setFormMsg("Couldn't reach the server. Check your internet connection and try again.");
        return;
      }

      const { data, error } = await client().auth.signUp({
        email,
        password,
        options: {
          data: { username },
          emailRedirectTo: confirmRedirectUrl()
        }
      });

      if (error) {
        const m = error.message || "";
        if (/already registered|already exists|already been registered/i.test(m)) {
          setFieldMsg("auth-email", "An account with this email already exists. Log in instead, or use another email.");
        } else if (/database error saving new user/i.test(m)) {
          // The database refused the username (taken a moment ago, or invalid)
          const ideas = await suggestUsernames(username);
          setFieldMsg("auth-username", `"${username}" can't be used (it may have just been taken). Try one of these:`, "err", ideas, fillName);
        } else if (/password/i.test(m)) {
          setFieldMsg("auth-password", m);
        } else if (/email/i.test(m) && /invalid/i.test(m)) {
          setFieldMsg("auth-email", "This email address isn't valid.");
        } else if (/rate limit|too many/i.test(m)) {
          setFormMsg("Too many sign-ups from this device. Please wait a few minutes and try again.");
        } else {
          setFormMsg(m || "Couldn't create the account. Please try again.");
        }
        return;
      }

      // Supabase hides duplicate emails when email confirmation is on:
      // it "succeeds" but returns a user without identities.
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setFieldMsg("auth-email", "An account with this email already exists. Log in instead, or use another email.");
        return;
      }

      if (data?.session && data?.user) {
        const res = await ensureProfile(data.user.id, username);
        if (res.error === "taken") {
          render("setup");
          const ideas = await suggestUsernames(username);
          setFieldMsg("auth-username", `"${username}" was just taken. Pick another one:`, "err", ideas, (n) => {
            const i = document.getElementById("auth-username"); if (i) { i.value = n; i.dispatchEvent(new Event("input")); }
          });
          return;
        }
        await afterLogin(data.session, true);
        return;
      }

      // Email confirmation needed. Keep the name in case the database helper isn't installed yet.
      localStorage.setItem("pending_display_name", username);
      render("check-email", { email, username });
    } finally {
      setBusy(false);
    }
  }

  // ══════════════════════════════════════════════════════════
  //  USERNAME FOR AN ACCOUNT WITHOUT ONE
  // ══════════════════════════════════════════════════════════
  async function saveDisplayName() {
    clearMessages();
    const input = document.getElementById("auth-username") || document.getElementById("setup-display-name");
    const name = input?.value?.trim() || "";
    const err = validateUsername(name);
    if (err) { setFieldMsg("auth-username", err); return; }

    const session = await getSession();
    if (!session) { setFormMsg("Please log in again."); return; }

    setBusy(true, "Saving…");
    try {
      const fill = (n) => { input.value = n; input.dispatchEvent(new Event("input")); };
      if (await isUsernameTaken(name)) {
        setFieldMsg("auth-username", `"${name}" is already taken. Try one of these:`, "err", await suggestUsernames(name), fill);
        return;
      }
      const res = await ensureProfile(session.user.id, name);
      if (res.error === "taken") {
        setFieldMsg("auth-username", `"${name}" is already taken. Try one of these:`, "err", await suggestUsernames(name), fill);
        return;
      }
      if (res.error) { setFormMsg("Couldn't save the username. Please try again."); return; }
      render("menu", { name: res.profile.display_name, welcome: true });
    } catch (_) {
      setFormMsg("Couldn't reach the server. Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  // ══════════════════════════════════════════════════════════
  //  LOG OUT / REDIRECTS
  // ══════════════════════════════════════════════════════════
  async function logout() {
    await client().auth.signOut();
    if (isAuthPage() || isProtectedPage()) {
      window.location.href = "index.html";
      return;
    }
    closePanel();
  }

  function redirectAfterLogin() {
    const params = new URLSearchParams(window.location.search);
    const target = params.get("redirect");
    if (target) {
      try {
        const decoded = decodeURIComponent(target);
        // Only same-site relative paths
        if (decoded && !decoded.includes("auth.html") && !/^[a-z]+:|^\/\//i.test(decoded)) {
          window.location.href = decoded;
          return;
        }
      } catch (e) { /* ignore */ }
    }
    window.location.href = "index.html";
  }

  function authPageUrl() {
    const returnTo = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
    return "auth.html?redirect=" + returnTo;
  }

  async function requireAuth() {
    const session = await getSession();
    if (session) return session;
    window.location.replace(authPageUrl());
    return null;
  }

  // ══════════════════════════════════════════════════════════
  //  👤 BUTTON
  // ══════════════════════════════════════════════════════════
  async function openFromButton(e) {
    if (!client()?.auth) return;      // Supabase didn't load → follow the link to auth.html
    e.preventDefault();
    const session = await getSession();
    if (!session) { openPanel("login"); return; }
    const profile = await getProfile(session.user.id);
    if (!profile?.display_name) openPanel("setup");
    else openPanel("menu", { name: profile.display_name });
  }

  function injectPersonButton() {
    if (document.getElementById("auth-person-btn")) return;
    const switcher = document.querySelector(".theme-switcher");
    if (!switcher) return;

    const btn = document.createElement("a");
    btn.id = "auth-person-btn";
    btn.className = "auth-person-btn theme-dot";
    btn.href = authPageUrl();
    btn.setAttribute("aria-label", "Log in / account");
    btn.setAttribute("aria-haspopup", "dialog");
    btn.title = "Log in / account";
    btn.textContent = "👤";
    btn.addEventListener("click", openFromButton);

    const group = switcher.parentElement;
    if (group && group.classList.contains("nav-ctrl-group")) group.insertBefore(btn, switcher);
    else switcher.insertAdjacentElement("beforebegin", btn);

    getSession().then(updatePersonButton);
  }

  function updatePersonButton(session) {
    const btn = document.getElementById("auth-person-btn");
    if (!btn) return;
    btn.classList.toggle("is-signed-in", !!session);
    btn.title = session ? "My account" : "Log in / account";
    btn.setAttribute("aria-label", btn.title);
  }

  function schedulePersonButton() {
    const run = () => injectPersonButton();
    window.addEventListener("themeReady", run);
    window.addEventListener("load", run);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
    else run();
  }

  // ══════════════════════════════════════════════════════════
  //  ARRIVING FROM A CONFIRMATION EMAIL
  // ══════════════════════════════════════════════════════════
  function domReady() {
    return document.readyState === "loading"
      ? new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }))
      : Promise.resolve();
  }

  // Returns true if it showed something
  async function handleEmailLink() {
    if (!emailLinkResult || !client()) return false;
    const cleanUrl = () => {
      try { history.replaceState(null, "", window.location.pathname); } catch (_) {}
    };

    // getSession() waits until supabase-js has read the token from the URL
    const session = await getSession();
    await domReady();
    cleanUrl();

    if (emailLinkResult.error) {
      if (session) {
        // Link already used, but they're logged in anyway
        const profile = await getProfile(session.user.id);
        openPanel("menu", { name: profile?.display_name, confirmed: true });
      } else {
        openPanel("link-expired");
      }
      return true;
    }

    if (session) {
      const pending = localStorage.getItem("pending_display_name");
      if (pending) {
        await ensureProfile(session.user.id, pending);
        localStorage.removeItem("pending_display_name");
      }
      const profile = await getProfile(session.user.id);
      if (!profile?.display_name) openPanel("setup");
      else openPanel("menu", { name: profile.display_name, confirmed: emailLinkResult.type === "signup" });
    } else {
      openPanel("login", { notice: "Your email is confirmed! Log in with your username and password." });
    }
    return true;
  }

  // ══════════════════════════════════════════════════════════
  //  AUTH PAGE (auth.html shows the panel inline)
  // ══════════════════════════════════════════════════════════
  async function initAuthPage() {
    injectAuthStyles();
    if (!client()) return;
    if (await handleEmailLink()) return;
    const session = await getSession();
    if (!session) { render("login"); return; }
    const profile = await getProfile(session.user.id);
    if (!profile?.display_name) render("setup");
    else render("menu", { name: profile.display_name });
  }

  // ══════════════════════════════════════════════════════════
  //  EXPORTS & BOOT
  // ══════════════════════════════════════════════════════════
  window.login = doLogin;
  window.register = doRegister;
  window.logout = logout;
  window.saveDisplayName = saveDisplayName;
  window.redirectAfterLogin = redirectAfterLogin;
  window.toggleForm = function () { render("register"); return false; };
  window.openAuthPanel = openPanel;
  window.injectAuthPersonBtn = injectPersonButton;
  window.getAuthSession = getSession;

  function notifyAuthChange(session) {
    updatePersonButton(session);
    window.dispatchEvent(new CustomEvent("authStateChanged", { detail: { session: session || null } }));
  }

  function ensureViewport() {
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta && !meta.content.includes("viewport-fit")) {
      meta.content = "width=device-width, initial-scale=1.0, viewport-fit=cover";
    }
  }

  async function boot() {
    ensureViewport();
    injectAuthStyles();
    schedulePersonButton();

    if (isAuthPage()) {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initAuthPage);
      else await initAuthPage();
      return;
    }

    if (isProtectedPage()) {
      const session = await requireAuth();
      if (!session) return;
    }

    const sbClient = client();
    if (sbClient?.auth?.onAuthStateChange) {
      sbClient.auth.onAuthStateChange((event, newSession) => {
        notifyAuthChange(newSession);
        if ((event === "SIGNED_OUT" || !newSession) && isProtectedPage()) {
          window.location.replace(authPageUrl());
        }
      });
    }

    notifyAuthChange(await getSession());
    await handleEmailLink();
  }

  boot();
})();
