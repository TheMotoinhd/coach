"use strict";
// Who may open a copy. No server: a phone makes its own key, a coach seals a code to that key, and an off
// switch is a small signed list read from a separate repository. Nothing here is secret; the codes are.
window.ACC = (() => {
  const EC = { name: "ECDH", namedCurve: "P-256" }, SIG = { name: "ECDSA", namedCurve: "P-256" }, HASH = { name: "ECDSA", hash: "SHA-256" };
  const OWNER_LIST = "TheMotoinhd/coach-access", GRACE = 3 * 86400000;
  const text = new TextEncoder(), plain = new TextDecoder();
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const raw = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const pub = (k, alg) => crypto.subtle.importKey("raw", raw(k), alg, true, alg.name === "ECDH" ? [] : ["verify"]);
  const hash = async s => b64(await crypto.subtle.digest("SHA-256", text.encode(s))).slice(0, 22);
  const pack = (kind, o) => kind + "." + b64(text.encode(JSON.stringify(o)));
  // Codes arrive by text message, often with words around them.
  const unpack = (kind, s) => { const m = new RegExp(kind + "\\.([A-Za-z0-9_\\-]+)").exec(String(s).replace(/\s+/g, "")); if (!m) return null; try { return JSON.parse(plain.decode(raw(m[1]))); } catch (e) { return null; } };
  async function aes(priv, theirs, use) {
    return crypto.subtle.deriveKey({ name: "ECDH", public: await pub(theirs, EC) }, priv, { name: "AES-GCM", length: 256 }, false, [use]);
  }
  async function seal(to, o) {
    const eph = await crypto.subtle.generateKey(EC, false, ["deriveKey"]), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(eph.privateKey, to, "encrypt"), text.encode(JSON.stringify(o)));
    return b64(await crypto.subtle.exportKey("raw", eph.publicKey)) + "~" + b64(iv) + "~" + b64(ct);
  }
  async function unseal(priv, s) {
    const [eph, iv, ct] = String(s).split("~");
    return JSON.parse(plain.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw(iv) }, await aes(priv, eph, "decrypt"), raw(ct))));
  }
  // The phone's own key stays in this installed app and can't be read out of it.
  const db = () => new Promise((ok, no) => { const r = indexedDB.open("coach-phone", 1); r.onupgradeneeded = () => r.result.createObjectStore("k"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const idb = (d, mode, run) => new Promise((ok, no) => { const r = run(d.transaction("k", mode).objectStore("k")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function phone(app, make) {
    const d = await db(); let k = await idb(d, "readonly", s => s.get(app));
    if (!k && make) { const pair = await crypto.subtle.generateKey(EC, false, ["deriveKey"]);
      k = { priv: pair.privateKey, pub: b64(await crypto.subtle.exportKey("raw", pair.publicKey)) }; await idb(d, "readwrite", s => s.put(k, app)); }
    return k;
  }
  // Keys a coach or the owner signs and reads with. They are kept as text so the backup can carry them.
  async function makeKeys() {
    const s = await crypto.subtle.generateKey(SIG, true, ["sign", "verify"]), e = await crypto.subtle.generateKey(EC, true, ["deriveKey"]);
    const both = async p => ({ pub: b64(await crypto.subtle.exportKey("raw", p.publicKey)), priv: await crypto.subtle.exportKey("jwk", p.privateKey) });
    return { sign: await both(s), seal: await both(e) };
  }
  const privSeal = k => crypto.subtle.importKey("jwk", k.seal.priv, EC, false, ["deriveKey"]);
  async function sign(k, o) {
    const key = await crypto.subtle.importKey("jwk", k.sign.priv, SIG, false, ["sign"]), body = JSON.stringify(o);
    return { body, sig: b64(await crypto.subtle.sign(HASH, key, text.encode(body))) };
  }
  const verify = async (p, signed) => !!signed?.sig && crypto.subtle.verify(HASH, await pub(p, SIG), raw(signed.sig), text.encode(signed.body ?? ""));
  // A list's address is "owner/repository". It is read without a key, fresh where the network allows.
  const listUrl = repo => (window.ACC_BASE || "https://raw.githubusercontent.com/") + repo + "/main/access.json";
  async function fetchList(repo) {
    const r = await fetch(listUrl(repo) + "?t=" + Math.floor(Date.now() / 60000), { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("list " + r.status);
    return r.json();
  }
  const read = (k, blank) => { try { return JSON.parse(localStorage.getItem(k)) ?? blank; } catch (e) { return blank; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const passBody = l => JSON.stringify(["pass", l.coach, l.id]);
  // What the last look said, so a weak signal never holds the app up: "on" only while that look is recent.
  const last = app => { const was = read("coach-" + app + "-checked", { at: 0, seen: 0 }); return !was.off && was.at && Math.max(Date.now(), was.seen) - was.at <= GRACE ? "on" : "look"; };
  // "on", "off", or "unchecked" when it hasn't been able to look for too long.
  // lic: { coach: id, id: phone's short name }. A clock set back doesn't buy time.
  async function check(app, lic) {
    const key = "coach-" + app + "-checked", was = read(key, { at: 0, seen: 0, v: 0, ov: 0, off: false });
    const now = Math.max(Date.now(), was.seen);
    try {
      const owner = await fetchList(OWNER_LIST), coach = owner.coaches?.[lic.coach];
      if (!coach || !(owner.v >= was.ov)) throw new Error("old list");
      // A client's pass is signed by their coach, for this phone alone. A coach's phone is named in the owner's list.
      if (lic.isCoach ? coach.p !== lic.id : !(await verify(coach.s, { body: passBody(lic), sig: lic.sig }))) { write(key, { ...was, at: now, seen: now, off: true }); return "off"; }
      let off = owner.block?.[lic.id] === true || (lic.isCoach && coach.on === false), v = was.v;
      if (!lic.isCoach) {
        const signed = await fetchList(coach.repo);
        if (!(await verify(coach.s, signed))) throw new Error("bad list");
        const list = JSON.parse(signed.body);
        if (list.coach !== lic.coach || !(list.v >= was.v)) throw new Error("old list");
        v = list.v; off ||= list.c?.[lic.id] === false;
      }
      write(key, { at: now, seen: now, v, ov: owner.v, off });
      return off ? "off" : "on";
    } catch (e) {
      write(key, { ...was, seen: now });
      return was.off ? "off" : now - was.at > GRACE ? "unchecked" : "on";
    }
  }
  return { OWNER_LIST, b64, raw, hash, pack, unpack, seal, unseal, phone, makeKeys, privSeal, sign, verify, fetchList, check, last, passBody, read, write };
})();
// The door for the client and coach copies once access control is on. Joined onto lock.js at build time.
// A phone that already opened the app keeps opening it. A new phone needs a code sealed to its own key.
window.ACC_GATE = async ({ app, coaching, main, open, keep, raw, ask }) => {
  const LIC = "coach-" + app + "-lic", REG = "coach-" + app + "-reg";
  const lic = ACC.read(LIC, null);
  // The owner looking at this version from their own app: no code needed, and the closed doors can be looked at.
  const look = window.PRACTICE;
  const page = (title, html) => { main.innerHTML = '<div class="install door"><h1></h1>' + html + '<p class="said" role="status"></p></div>'; main.querySelector("h1").textContent = title; };
  const say = words => { const p = main.querySelector(".said"); if (p) p.textContent = words; };
  const shut = state => {
    page(state === "off" ? "Access is off" : "Go online once", '<p class="sub">' + (state === "off" ? "Text your coach. Your logs are still on this phone." : "It has been a few days. Connect to the internet and try again. Your logs are safe.") + '</p><button type="button" class="wide primary on">Try again</button>');
    main.querySelector("button").addEventListener("click", () => location.reload());
  };
  if (look?.show === "off" || look?.show === "unchecked") return shut(look.show);
  if (look && look.show !== "code") return open(look.key);
  if (raw && !lic) return open(raw);
  if (raw && !look) {
    if (ACC.last(app) === "on") ACC.check(app, lic).then(state => { if (state !== "on") location.reload(); });
    else { const state = await ACC.check(app, lic); if (state !== "on") return shut(state); }
    // Looked again each time the app comes back to the front.
    document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && (await ACC.check(app, lic)) !== "on") location.reload(); });
    return open(raw);
  }
  let phone, reg = ACC.read(REG, {});
  try { phone = await ACC.phone(app, true); } catch (e) { return ask("This browser can't keep a key. Open the app from your Home Screen."); }
  const who = coaching ? "the app owner" : "your coach";
  page(document.title, '<ol><li><b>1</b><div><p>Type your name and send this to ' + who + '.</p><input class="field" aria-label="Your name" placeholder="Your name" maxlength="30" autocomplete="name"><button type="button" class="wide primary on" data-ask>Send to ' + who + '</button></div></li>' +
    '<li><b>2</b><div><p>Paste the code ' + who + ' sends back.</p><textarea class="field" aria-label="Your code" placeholder="Paste it here" rows="3" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea><button type="button" class="wide ring" data-open>Open</button></div></li></ol>');
  const name = main.querySelector("input"), code = main.querySelector("textarea"); name.value = reg.name ?? "";
  main.querySelector("[data-ask]").addEventListener("click", async () => {
    const n = name.value.trim(); if (!n) return say("Type your name first.");
    // A coach also signs an on and off list, so their keys are made here and stay on this phone.
    reg = { ...reg, name: n, ...(coaching && !reg.keys ? { keys: await ACC.makeKeys() } : {}) }; ACC.write(REG, reg);
    const text = ACC.pack("REQ1", { n, k: phone.pub, ...(coaching ? { s: reg.keys.sign.pub, e: reg.keys.seal.pub } : {}) });
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else navigator.clipboard.writeText(text).then(() => say("Copied. Paste it into a text to " + who + "."), () => say(text));
  });
  main.querySelector("[data-open]").addEventListener("click", async () => {
    const o = ACC.unpack("OPEN1", code.value); if (!o) return say("That isn't the code. Copy the whole message.");
    let d; try { d = await ACC.unseal(phone.priv, o.d); } catch (e) { return say("This code was made for a different phone. Send a new request."); }
    const next = { coach: d.coach, id: await ACC.hash(phone.pub), name: d.name, sig: d.sig, isCoach: coaching };
    say("Checking…");
    const state = await ACC.check(app, next);
    if (state !== "on") return say(state === "off" ? "Access is turned off. Text " + who + "." : "Couldn't check. Connect to the internet and tap Open again.");
    // Seen at least once before it is let in: an old or made-up coach never gets this far.
    if (!ACC.read("coach-" + app + "-checked", {}).at) return say("Couldn't check. Connect to the internet and tap Open again.");
    try { await open(d.k); } catch (e) { return say("Could not open. Check your signal and try again."); }
    keep(d.k); ACC.write(LIC, next);
    if (coaching) ACC.write("coach-" + app + "-access", { keys: reg.keys, cid: d.coach, repo: d.repo, token: d.token, clientKey: d.clientKey, owner: d.owner, name: d.name, people: {} });
    try { localStorage.removeItem(REG); } catch (e) {}
  });
};
"use strict";
// Opens the app. The code is asked once per phone; only the key made from it is kept there.
(() => {
  // Opened inside the owner's own app to look at this version: everything it keeps goes under its own practice names.
  if (location.search === "?practice" && window.parent !== window) { let on = null; try { on = window.parent.PRACTICE_FOR; } catch (e) {}
    if (on) { window.PRACTICE = on; const P = Storage.prototype;
      for (const f of ["getItem", "setItem", "removeItem"]) { const real = P[f]; P[f] = function (k, ...v) { return real.call(this, "practice-" + k, ...v); }; }
      const realOpen = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, ...v) { return realOpen.call(this, "practice-" + n, ...v); }; } }
  const STORE = "coach-coaches-key", main = document.getElementById("main");
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); window.coachInstall = e; });
  const bytes = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));
  const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
  const keep = v => { try { v ? localStorage.setItem(STORE, v) : localStorage.removeItem(STORE); } catch (e) {} };
  async function open(raw) {
    const data = new Uint8Array(await (await fetch("app.enc")).arrayBuffer());
    const key = await crypto.subtle.importKey("raw", bytes(raw), "AES-GCM", false, ["decrypt"]);
    const text = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, key, data.slice(12));
    const script = document.createElement("script");
    script.src = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    main.textContent = "";
    document.body.appendChild(script);
  }
  async function derive(code) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
    return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: bytes("68ed1516d77b9d459c23e358222ae5ac"), iterations: 2000000, hash: "SHA-256" }, base, 256));
  }
  function ask(message) {
    main.innerHTML = '<form class="lock"><h1></h1><p>Enter your code</p><input class="num" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="Code"><button class="wide primary on">Open</button><p class="gold" role="alert"></p></form>';
    const form = main.firstChild, input = form.querySelector("input"), button = form.querySelector("button"), alert = form.querySelector("[role=alert]");
    form.querySelector("h1").textContent = document.title; alert.textContent = message || "";
    form.addEventListener("submit", async e => {
      e.preventDefault(); if (!input.value) return;
      button.disabled = true; alert.textContent = "Opening…";
      try { const raw = await derive(input.value.trim()); await open(raw); keep(raw); }
      catch (err) { button.disabled = false; input.value = ""; alert.textContent = err.name === "OperationError" ? "That's not it." : "Could not open. Check your signal and try again."; }
    });
  }
  // A phone browser is shown how to put the app on the Home Screen first, because what is typed in the browser doesn't carry over to the app.
  // Never in the installed app, and never in a browser that already holds a code or logs.
  function gate(go) {
    const ua = navigator.userAgent, ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), ios = ipad || /iPhone|iPod/.test(ua), android = /Android/.test(ua);
    const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    let used = false; try { used = ["key", "v1", "here", "clients"].some(k => localStorage.getItem("coach-coaches-" + k)); } catch (e) {}
    if (window.PRACTICE || installed || used || !(ios || android)) return go();
    // Messages, mail and social apps open links in their own small browser, which can't add to the Home Screen.
    const inApp = /FBAN|FBAV|Instagram|Line\/|Snapchat|GSA\/|Twitter|LinkedInApp|MicroMessenger|; wv\)/.test(ua) || (ios && !/Safari\//.test(ua)) || (ios && /CriOS|FxiOS|EdgiOS/.test(ua));
    const version = +(/Version\/(\d+)/.exec(ua)?.[1] ?? 26);
    let older = version < 26, offer = window.coachInstall, done = false;
    const share = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 10H5v11h14V10h-2"/></svg>';
    const plus = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>';
    const dots = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
    const step = (n, words, picture) => '<li><b>' + n + '</b><div><p>' + words + '</p>' + picture + '</div></li>';
    const bar = '<div class="pic addr"><span class="url">themotoinhd.github.io</span><i class="hit">' + dots + '</i></div>';
    const toolbar = '<div class="pic tools"><i>‹</i><i>›</i><i class="hit">' + share + '</i><i>▢</i><i>❐</i></div>';
    const row = (words, icon) => '<div class="pic row hit"><span>' + words + '</span>' + icon + '</div>';
    const add = '<div class="pic sheet"><span>Add to Home Screen</span><em class="hit">Add</em></div>';
    function draw() {
      let body, arrow = "";
      if (done) body = '<p class="lead">Installed. Close this and open it from your Home Screen.</p>';
      else if (inApp) body = '<p class="lead">First open this in ' + (ios ? "Safari" : "Chrome") + '.</p><ol>' + step(1, 'Tap <strong>' + (ios ? "the compass or ••• button" : "⋮") + '</strong> in the corner of this screen.', '<div class="pic addr"><span class="url">themotoinhd.github.io</span><i class="hit">' + dots + '</i></div>') +
        step(2, 'Tap <strong>Open in ' + (ios ? "Safari" : "Chrome") + '</strong>.', row("Open in " + (ios ? "Safari" : "Chrome"), "")) + '</ol><button type="button" class="wide ring" data-copy>Copy the link instead</button>';
      else if (android) body = offer ? '<p class="lead">One tap puts it on your Home Screen.</p><button type="button" class="wide primary on" data-install>Install</button>'
        : '<ol>' + step(1, "Tap <strong>⋮</strong> at the top right.", '<div class="pic addr"><span class="url">themotoinhd.github.io</span><i class="hit">⋮</i></div>') + step(2, "Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.", row("Add to Home screen", plus)) + '</ol>';
      else {
        const first = older ? step(1, "Tap <strong>Share</strong> " + (ipad ? "at the top of the screen." : "at the bottom of the screen."), toolbar)
          : step(1, "Tap <strong>•••</strong> " + (ipad ? "at the top of the screen." : "at the bottom right, beside the address."), bar) + step(2, "Tap <strong>Share</strong>.", row("Share", share));
        const n = older ? 2 : 3;
        body = '<ol>' + first + step(n, "Scroll down and tap <strong>Add to Home Screen</strong>. If you don't see it, tap <strong>View More</strong> first.", row("Add to Home Screen", plus)) + step(n + 1, "Tap <strong>Add</strong>, then open it from the new icon.", add) + '</ol>' +
          (ipad ? "" : '<button type="button" class="link" data-other>' + (older ? "I see ••• instead" : "I see a Share button instead") + '</button>');
        arrow = '<div class="point ' + (ipad ? "top" : older ? "middle" : "right") + '" aria-hidden="true">' + (ipad ? "↑" : "↓") + '</div>';
      }
      main.innerHTML = '<div class="install"><h1></h1><p class="sub">Add to your Home Screen. What you enter in the browser doesn\'t move to the app, so do this first.</p>' + body +
        '<p class="said" role="status"></p><button type="button" class="link quiet" data-here>Use it here instead</button></div>' + arrow;
      main.querySelector("h1").textContent = document.title;
    }
    const click = e => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.matches("[data-here]")) { try { localStorage.setItem("coach-coaches-here", "1"); } catch (x) {} main.removeEventListener("click", click); main.textContent = ""; offer = null; go(); }
      else if (t.matches("[data-other]")) { older = !older; draw(); }
      else if (t.matches("[data-copy]")) navigator.clipboard.writeText(location.href).then(() => (main.querySelector(".said").textContent = "Copied. Paste it into " + (ios ? "Safari" : "Chrome") + "."), () => (main.querySelector(".said").textContent = location.href));
      else if (t.matches("[data-install]") && offer) { const o = offer; offer = null; o.prompt(); o.userChoice.then(c => { if (c.outcome === "accepted") done = true; draw(); }); }
    };
    main.addEventListener("click", click);
    window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); offer = e; if (main.querySelector(".install")) draw(); });
    window.addEventListener("appinstalled", () => { done = true; if (main.querySelector(".install")) draw(); });
    draw();
  }
  async function start() {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    gate(unlock);
  }
  async function unlock() {
    let raw = null; try { raw = localStorage.getItem(STORE); } catch (e) {}
    if (window.ACC_GATE) return ACC_GATE({ app: "coaches", coaching: "coaches" === "coaches", main, open, keep, raw, ask });
    if (!raw) return ask();
    // A changed code asks again. The logs are stored apart and stay.
    try { await open(raw); } catch (e) { if (e.name === "OperationError") { keep(null); ask("The code changed. Enter the new one."); } else ask("Could not open. Check your signal and try again."); }
  }
  start();
})();
