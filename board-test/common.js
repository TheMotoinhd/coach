const $ = s => document.querySelector(s);
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c);
  return n;
}
/* Only a Google Apps Script address is accepted, so a made-up link can't send data somewhere else.
   (localhost is allowed only when this page itself runs on localhost, for testing.) */
function goodServer(u) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) ||
    (location.hostname === 'localhost' && /^http:\/\/localhost:\d+\//.test(u));
}
/* A plain string body makes a "simple" request, which Apps Script can answer from another site. */
async function call(server, body) {
  const r = await fetch(server, { method: 'POST', body: JSON.stringify(body), redirect: 'follow', credentials: 'omit', referrerPolicy: 'no-referrer' });
  const j = await r.json();
  if (!j.ok) throw Object.assign(new Error(j.error), { refused: true });
  return j;
}
function noteList(notes, mine, api) {
  return notes.map(n => el('p', { class: 'text note' + (n.from === mine ? ' mine' : '') },
    el('span', { class: 'muted' }, (n.from === mine ? 'You' : n.from === 'coach' ? 'Coach' : 'Client') + ', ' +
      new Date(n.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })), '\n' + n.text.trim(), n.media && api ? el('br') : null, n.media && api ? playButton(api, n.media) : null));
}
function day(offset) {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
