/* Phone side of alerts, voice notes and clips. Each function takes api(action, extra), which adds the key.
   The app can copy this file as it is. */
const toB64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/* Must be called straight from a tap. On iPhone only works from the Home Screen icon (iOS 16.4 or later). */
async function turnOnAlerts(api) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Add this page to your Home Screen first.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Alerts are not allowed in Settings.');
  const reg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
  const { key } = await api('alertkey');
  const raw = fromB64(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - key.length % 4) % 4));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await api('alerts', { endpoint: sub.endpoint });
}
/* Sends a voice note or clip in pieces. `to` is the client id when the coach sends. */
async function sendFile(api, kind, blob, { to, progress } = {}) {
  const mime = (blob.type || (kind === 'voice' ? 'audio/mp4' : 'video/mp4')).split(';')[0];
  const { media, piece } = await api('upload', { kind, mime, size: blob.size, id: to });
  for (let at = 0; at < blob.size; at += piece) {
    await api('chunk', { media, offset: at, data: await toB64(blob.slice(at, at + piece)) });
    progress?.(Math.min(1, (at + piece) / blob.size));
  }
  return media;
}
async function getFile(api, media) {
  const parts = []; let at = 0, mime;
  while (at !== null) { const r = await api('fetch', { media, offset: at }); parts.push(fromB64(r.data)); mime = r.mime; at = r.next; }
  return new Blob(parts, { type: mime });
}
/* Tap to start, tap again to stop. mp4 first because it plays on both kinds of phone. */
async function record(maxSeconds = 60) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 }), parts = [];
  rec.ondataavailable = e => parts.push(e.data);
  const done = new Promise(ok => rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); ok(new Blob(parts, { type: type.split(';')[0] })); });
  rec.start();
  const limit = setTimeout(() => rec.state === 'recording' && rec.stop(), maxSeconds * 1000);
  return { done, stop: () => { clearTimeout(limit); if (rec.state === 'recording') rec.stop(); } };
}
/* Buttons shared by both test pages: record a voice note, pick a clip. */
function talkButtons(api, opts, after) {
  let rec = null;
  const send = async (kind, blob) => {
    try { say('Sending…'); await sendFile(api, kind, blob, { ...opts, progress: p => say(`Sending ${Math.round(p * 100)}%`) }); say('Sent.'); after(); }
    catch (e) { say('Not sent: ' + e.message); }
  };
  const voice = el('button', { onclick: async () => {
    if (rec) { rec.stop(); return; }
    try { rec = await record(); } catch { return say('The microphone is not allowed.'); }
    voice.textContent = 'Stop and send';
    const blob = await rec.done; rec = null; voice.textContent = 'Voice message'; send('voice', blob);
  } }, 'Voice message');
  const pick = el('input', { type: 'file', accept: 'video/*', capture: 'environment', hidden: true, 'aria-label': 'Video clip' });
  pick.addEventListener('change', () => { if (pick.files[0]) send('clip', pick.files[0]); pick.value = ''; });
  return el('div', {}, voice, el('button', { onclick: () => pick.click() }, 'Send a clip'), pick);
}
function playButton(api, media) {
  const b = el('button', { onclick: async () => {
    b.textContent = 'Loading…';
    try {
      const url = URL.createObjectURL(await getFile(api, media.id));
      b.replaceWith(el(media.kind === 'voice' ? 'audio' : 'video', { src: url, controls: true, playsinline: true, style: 'width:100%' }));
    } catch { b.textContent = 'Not available'; }
  } }, media.kind === 'voice' ? 'Play voice' : 'Play clip');
  return b;
}
const alertButton = api => el('button', { onclick: async () => {
  try { await turnOnAlerts(api); say('Alerts are on.'); } catch (e) { say('Alerts not on: ' + e.message); }
} }, 'Turn on alerts');
