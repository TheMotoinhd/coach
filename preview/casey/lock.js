"use strict";
// Opens the app. The code is asked once per phone; only the key made from it is kept there.
(() => {
  const STORE = "coach-preview-casey-key", main = document.getElementById("main");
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
  async function start() {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    let raw = null; try { raw = localStorage.getItem(STORE); } catch (e) {}
    if (!raw) return ask();
    // A changed code asks again. The logs are stored apart and stay.
    try { await open(raw); } catch (e) { if (e.name === "OperationError") { keep(null); ask("The code changed. Enter the new one."); } else ask("Could not open. Check your signal and try again."); }
  }
  start();
})();
