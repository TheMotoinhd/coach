const STORE = 'coachboard-client-test';
let me = JSON.parse(localStorage.getItem(STORE) || 'null');
let info = null;
const save = () => localStorage.setItem(STORE, JSON.stringify(me));
const say = t => { $('#msg').textContent = t; };
const show = (...n) => $('#view').replaceChildren(...n);
const api = (action, extra) => call(me.u, { action, key: me.k, ...extra });

function readLink(text) {
  const p = new URLSearchParams((text.split('#')[1] || '').trim());
  const u = p.get('u'), k = p.get('k');
  return u && k && goodServer(u) ? { u, k, queue: {} } : null;
}
async function start() {
  const fresh = readLink(location.href);
  if (fresh && (!me || me.k !== fresh.k)) { me = fresh; save(); }
  if (!me) return askLink();
  try { info = await api('join'); }
  catch (e) { return show(el('div', { class: 'card' }, e.message === 'access is off' ? 'Your coach has turned your access off.' : e.refused ? 'This link no longer works. Ask your coach for a new one.' : 'Could not reach your coach. Open this again when you are online.'), forget()); }
  if (!info.sharing) return consent();
  form(); flush(); notes(); rings();
}
function askLink() {
  const box = el('input', { id: 'link', placeholder: 'Paste the link from your coach' });
  show(el('div', { class: 'card' }, el('label', { for: 'link' }, 'Your coach link'), box,
    el('button', { class: 'go', onclick: () => { const r = readLink(box.value); if (!r) return say('That is not a coach link.'); me = r; save(); start(); } }, 'Connect')));
}
const forget = () => el('button', { onclick: () => { localStorage.removeItem(STORE); me = null; location.hash = ''; say(''); askLink(); } }, 'Disconnect this phone');
function consent() {
  const what = ['weight', info.bp && 'blood pressure', info.glucose && 'fasting glucose', 'meals', 'workouts', 'messages between you two', 'sleep, digestion and workout ratings', 'steps, sleep hours and resting heart rate if you add the watch shortcut'].filter(Boolean).join(', ');
  const ok = el('input', { type: 'checkbox', id: 'agree' });
  show(el('div', { class: 'card' }, el('h2', {}, 'Share with your coach?'),
    el('p', {}, `You are set up as ${info.name}. If you agree, this is sent to your coach: ${what}.`),
    el('p', { class: 'muted' }, 'It is kept in a spreadsheet in your coach\'s Google account. Your coach can read it. This is not a medical service, and nobody is watching it for emergencies. You can stop or delete it here at any time, although Google keeps older versions of a spreadsheet for a while.'),
    el('label', {}, ok, 'I agree to share this'),
    el('button', { class: 'go', onclick: async () => {
      if (!ok.checked) return say('Tick the box first.');
      try { info = await api('consent', { agree: true }); say(''); form(); notes(); rings(); } catch (e) { say('Could not connect. Try again.'); }
    } }, 'Start sharing')), forget());
}
const input = (id, label, attrs) => el('div', {}, el('label', { for: id }, label), el('input', { id, inputmode: 'decimal', ...attrs }));
const area = (id, label) => el('div', {}, el('label', { for: id }, label), el('textarea', { id, rows: 3 }));
const rate = (id, label) => el('div', {}, el('label', { for: id }, label),
  el('select', { id }, el('option', { value: '' }, 'Pick 1 to 5'), ['1 bad', '2', '3 ok', '4', '5 great'].map((t, i) => el('option', { value: i + 1 }, t))));
const TODAY = ['weight', 'bp_sys', 'bp_dia', 'glucose', 'sleep_quality'];
const YDAY = ['meals', 'workout', 'workout_quality', 'overload', 'digestion'];
function form() {
  const pick = ids => Object.fromEntries(ids.map(i => [i, $('#' + i)?.value.trim()]).filter(([, v]) => v));
  show(
    el('div', { class: 'card' }, el('h2', {}, 'Messages'), el('div', { id: 'notes' }, el('p', { class: 'muted' }, 'No messages yet.')),
      el('label', { for: 'reply' }, 'Write to your coach'), el('textarea', { id: 'reply', rows: 2 }),
      el('button', { onclick: async () => {
        const text = $('#reply').value.trim();
        if (!text) return;
        try { drawNotes((await api('reply', { text })).notes); $('#reply').value = ''; say(''); }
        catch { say('Message not sent. Try again when you are online.'); }
      } }, 'Send message'), talkButtons(api, {}, notes), alertButton(api)),
    el('div', { id: 'rings' }),
    el('div', { class: 'card' }, el('h2', {}, 'This morning'),
      input('weight', 'Weight (lb)'),
      info.bp && el('div', { class: 'row' }, input('bp_sys', 'Blood pressure, top'), input('bp_dia', 'Bottom')),
      info.glucose && input('glucose', 'Fasting glucose (mg/dL)'),
      rate('sleep_quality', 'How did you sleep?')),
    el('div', { class: 'card' }, el('h2', {}, 'Yesterday'),
      area('meals', 'Meals'), area('workout', 'Workout'), rate('workout_quality', 'How was the workout?'),
      input('overload', 'Progress: more weight or reps?', { inputmode: 'text' }), rate('digestion', 'Digestion')),
    el('button', { class: 'go', onclick: async () => {
      const t = pick(TODAY), y = pick(YDAY);
      if (!Object.keys(t).length && !Object.keys(y).length) return say('Fill in something first.');
      for (const [date, data] of [[day(0), t], [day(-1), y]]) if (Object.keys(data).length) me.queue[date] = { ...me.queue[date], ...data };
      save(); await flush();
    } }, 'Send to coach'),
    el('button', { onclick: () => navigator.clipboard.writeText(location.origin + location.pathname + '#' + new URLSearchParams({ u: me.u, k: me.k })).then(() => say('Copied. Keep it private.')) }, 'Copy my private link'),
    el('button', { onclick: async () => { try { info = await api('stop'); me.queue = {}; save(); say('Sharing is off.'); consent(); } catch { say('Could not reach your coach. Try again.'); } } }, 'Stop sharing'),
    el('button', { onclick: async (e) => {
      if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = 'Tap again to delete everything'; return; }
      try { info = await api('erase'); me.queue = {}; save(); say('Your data was deleted.'); consent(); } catch { say('Could not reach your coach. Try again.'); }
    } }, 'Delete my data'));
}
/* Ring or band: only shows makers the coach has set up. */
async function rings() {
  if (!me || !info?.sharing || !$('#rings')) return;
  let list; try { list = (await api('rings')).rings; } catch { return; }
  const name = { oura: 'Oura', whoop: 'Whoop' };
  $('#rings').replaceChildren(...(list.length ? [el('div', { class: 'card' }, el('h2', {}, 'Ring or band'), list.map(r => r.connected
    ? el('button', { onclick: async () => { await api('ringoff', { provider: r.provider }); rings(); } }, 'Disconnect ' + name[r.provider])
    : el('button', { onclick: async e => {
        const { url } = await api('ringlink', { provider: r.provider });     // a real link, so iPhone lets it open
        e.target.replaceWith(el('a', { href: url, target: '_blank', rel: 'noopener', style: 'display:inline-block;color:#c9a45c;padding:12px 0' }, `Continue to ${name[r.provider]}`));
      } }, 'Connect ' + name[r.provider])))] : []));
}
function drawNotes(list) {
  if ($('#notes') && list.length) $('#notes').replaceChildren(...noteList(list, 'client', api));
}
/* Messages are read from the coach's sheet each time the page is opened or comes back. */
async function notes() {
  if (!me || !info?.sharing || !$('#notes')) return;
  try { drawNotes((await api('notes')).notes); } catch { /* shows next time */ }
}
/* What has not arrived stays on the phone and goes the next time the page is open and online. */
let busy = false;
async function flush() {
  if (busy || !me || !info?.sharing) return;
  busy = true;
  try {
    for (const date of Object.keys(me.queue)) {
      try { await api('send', { date, data: me.queue[date] }); delete me.queue[date]; save(); say('Sent.'); }
      catch (e) {
        if (!e.refused) { say('No connection. It will send when you open this again online.'); break; }
        delete me.queue[date]; save(); say('Not saved: ' + e.message + '.');
      }
    }
  } finally { busy = false; }
}
addEventListener('online', flush);
addEventListener('visibilitychange', () => { if (!document.hidden) { flush(); notes(); rings(); } });
start();
