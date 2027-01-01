const STORE = 'coachboard-coach-test';
let me = JSON.parse(localStorage.getItem(STORE) || 'null');
const say = t => { $('#msg').textContent = t; };
const api = (action, extra) => call(me.u, { action, key: me.k, ...extra });

function connect() {
  const u = el('input', { id: 'u', placeholder: 'https://script.google.com/macros/s/…/exec' });
  const k = el('input', { id: 'k', type: 'password', autocomplete: 'off' });
  $('#view').replaceChildren(el('div', { class: 'card' },
    el('label', { for: 'u' }, 'Web app address'), u, el('label', { for: 'k' }, 'Coach key'), k,
    el('button', { class: 'go', onclick: async () => {
      if (!goodServer(u.value.trim())) return say('That is not an Apps Script web app address.');
      me = { u: u.value.trim(), k: k.value.trim() };
      try { await api('board'); localStorage.setItem(STORE, JSON.stringify(me)); say(''); shell(); }
      catch (e) { me = null; say(e.refused ? 'That key was not accepted.' : 'Could not reach that address.'); }
    } }, 'Connect')));
}
function shell() {
  const name = el('input', { id: 'newname', placeholder: 'Client name' });
  const bp = el('input', { type: 'checkbox', id: 'askbp' }), gl = el('input', { type: 'checkbox', id: 'askgl' });
  const link = el('div', { id: 'link' });
  const all = el('textarea', { rows: 2, id: 'all', 'aria-label': 'Message everyone' });
  $('#view').replaceChildren(
    el('div', { class: 'card' }, el('h2', {}, 'Message everyone'), all, el('button', { onclick: async () => {
      if (!all.value.trim()) return;
      try { const r = await api('announce', { text: all.value }); all.value = ''; say(`Sent to ${r.sent}.`); refresh(); } catch { say('Not sent.'); }
    } }, 'Send to all'), alertButton(api)),
    el('div', { class: 'board', id: 'board' }),
    el('div', { class: 'card' }, el('h2', {}, 'Add a client'), name,
      el('label', {}, bp, 'Ask for blood pressure'), el('label', {}, gl, 'Ask for fasting glucose'),
      el('button', { class: 'go', onclick: async () => {
        if (!name.value.trim()) return say('Type a name.');
        try {
          const r = await api('add', { name: name.value, bp: bp.checked, glucose: gl.checked });
          const url = new URL('client.html', location.href).href + '#' + new URLSearchParams({ u: me.u, k: r.clientKey });
          link.replaceChildren(el('p', {}, `Send this only to ${name.value}. It is shown once.`), el('code', { id: 'newlink' }, url),
            el('button', { onclick: () => navigator.clipboard.writeText(url).then(() => say('Copied.')) }, 'Copy link'));
          name.value = ''; say(''); refresh();
        } catch { say('Could not add the client.'); }
      } }, 'Make their link'), link),
    ringKeys(),
    el('button', { onclick: refresh }, 'Refresh'),
    el('button', { onclick: () => { localStorage.removeItem(STORE); me = null; connect(); } }, 'Disconnect'));
  refresh();
}
const num = (label, v) => v == null ? null : el('div', {}, String(v), el('span', {}, label));
const line = (title, v) => v == null ? null : [el('h3', {}, title), el('p', { class: 'text' }, String(v))];
function card(c) {
  const t = c.days[day(0)] || {}, y = c.days[day(-1)] || {};
  const before = Object.keys(c.days).filter(d => d < day(0) && c.days[d].weight != null).sort().pop();
  const change = t.weight != null && before ? Math.round((t.weight - c.days[before].weight) * 10) / 10 : null;
  const flags = [
    !c.active && 'Access off', c.active && !c.sharing && 'Not sharing',
    c.active && c.sharing && t.weight == null && 'No weigh-in today',
    (t.bp_sys >= 140 || t.bp_dia >= 90) && 'Blood pressure 140/90 or higher',
    t.glucose >= 100 && 'Fasting glucose 100 or higher',
    y.digestion <= 2 && 'Poor digestion', t.sleep_quality <= 2 && 'Poor sleep', y.workout_quality <= 2 && 'Poor workout'
  ].filter(Boolean);
  const drop = (label, sure, action) => el('button', { onclick: async e => {
    if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = sure; return; }
    try { await api(action, { id: c.id }); refresh(); } catch { say('Could not do that.'); }
  } }, label);
  return el('div', { class: 'card', 'data-name': c.name }, el('h2', {}, c.name), flags.map(f => el('span', { class: 'flag' }, f)),
    el('div', { class: 'nums' }, num('lb today', t.weight), num('change', change == null ? null : (change > 0 ? '+' : '') + change),
      num('blood pressure', t.bp_sys && t.bp_dia ? `${t.bp_sys}/${t.bp_dia}` : null), num('glucose', t.glucose),
      num('sleep 1-5', t.sleep_quality), num('hours slept', t.sleep_hours), num('resting HR', t.resting_hr), num('sleep score', t.sleep_score), num('recovery', t.recovery), num('steps yesterday', y.steps)),
    line('Yesterday\'s workout', y.workout), line('Overload', y.overload), line('Yesterday\'s meals', y.meals),
    el('div', { class: 'nums' }, num('workout 1-5', y.workout_quality), num('digestion 1-5', y.digestion)),
    (c.notes.length || (c.active && c.sharing)) ? el('h3', {}, 'Messages') : null, noteList(c.notes.slice(-6), 'coach', api),
    c.active && c.sharing ? writeTo(c) : null,
    c.active && c.sharing ? talkButtons(api, { to: c.id }, () => refresh()) : null,
    c.active ? drop('Access off', 'Tap again to turn off', 'off') : drop('Access on', 'Tap again to turn on', 'on'),
    drop('Delete', 'Tap again to delete all their data', 'delete'));
}
function writeTo(c) {
  const box = el('textarea', { rows: 2, 'aria-label': 'Message to ' + c.name, placeholder: 'Message or reminder' });
  return [box, el('button', { onclick: async () => {
    if (!box.value.trim()) return;
    try { await api('note', { id: c.id, text: box.value }); box.value = ''; say('Sent.'); refresh(); } catch { say('Not sent.'); }
  } }, 'Send to ' + c.name)];
}
function ringKeys() {
  const who = el('select', { 'aria-label': 'Maker' }, el('option', { value: 'oura' }, 'Oura'), el('option', { value: 'whoop' }, 'Whoop'));
  const id = el('input', { placeholder: 'Client ID', 'aria-label': 'Client ID', autocomplete: 'off' });
  const secret = el('input', { placeholder: 'Client secret', 'aria-label': 'Client secret', type: 'password', autocomplete: 'off' });
  return el('div', { class: 'card' }, el('h2', {}, 'Ring and band keys'), el('p', { class: 'muted' }, 'Redirect address to give them:'), el('code', {}, me.u), who, id, secret,
    el('button', { onclick: async () => {
      try { await api('ringsetup', { provider: who.value, clientId: id.value, secret: secret.value, redirect: me.u }); id.value = secret.value = ''; say('Saved.'); }
      catch { say('Not saved. Check both keys.'); }
    } }, 'Save keys'));
}
/* Do not redraw over a message being typed or a delete being confirmed. */
const inUse = () => document.querySelector('[data-sure="1"]') || [...document.querySelectorAll('#board textarea')].some(t => t.value);
async function refresh() {
  if (!me || !$('#board')) return;
  try {
    const r = await api('board');
    if (inUse()) return;
    $('#board').replaceChildren(...(r.clients.length ? r.clients.map(card) : [el('p', { class: 'muted' }, 'No clients yet. Add one below.')]));
  } catch { say('Could not refresh.'); }
}
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
me ? shell() : connect();
