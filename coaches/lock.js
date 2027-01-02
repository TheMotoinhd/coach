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
