/* Backup that only its owner can read: locked on the phone with their own password, then stored with the
   coach's script. The app decides what goes in; leave the private page out unless its owner ticks it.
   A forgotten password cannot be recovered. Uses sendFile/getFile from talk.js. */
const derive = async (password, salt) => crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
  await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
async function lockData(data, password) {
  if (!password || password.length < 8) throw new Error('Use at least 8 characters.');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(password, salt), new TextEncoder().encode(JSON.stringify(data)));
  return new Blob([salt, iv, body], { type: 'application/octet-stream' });
}
async function unlockData(blob, password) {
  const u = new Uint8Array(await blob.arrayBuffer());
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(16, 28) }, await derive(password, u.subarray(0, 16)), u.subarray(28));
  return JSON.parse(new TextDecoder().decode(clear));
}
const backUp = async (api, data, password) => sendFile(api, 'backup', await lockData(data, password));
async function restore(api, password) {
  const { backups } = await api('backups');
  if (!backups.length) throw new Error('No backup yet.');
  return unlockData(await getFile(api, backups[0].media), password);
}
