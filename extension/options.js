/* global chrome, document */
import { TOKEN_KEY, tokenShape } from './shared.mjs';
import { PREFS_KEY, normalizePrefs } from './notify.mjs';

// Writes the pairing token to chrome.storage.local; only background.js ever reads it back. The page
// asks the worker whether a token is stored, so the token itself is never shown again.
const input = document.getElementById('token');
const status = document.getElementById('status');

async function refresh() {
  try {
    const answer = await chrome.runtime.sendMessage({ type: 'bookflip:paired' });
    status.textContent = answer?.paired
      ? 'Wtyczka jest sparowana (token zapisany).'
      : 'Wtyczka nie jest sparowana.';
  } catch {
    status.textContent = 'Nie udało się sprawdzić stanu parowania.';
  }
}

document.getElementById('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const token = input.value.trim();
  if (!tokenShape(token)) {
    status.textContent = 'To nie wygląda na token z „npm run extension-token”.';
    return;
  }
  await chrome.storage.local.set({ [TOKEN_KEY]: token });
  input.value = '';
  await refresh();
});
document.getElementById('clear').addEventListener('click', async () => {
  await chrome.storage.local.remove(TOKEN_KEY);
  input.value = '';
  await refresh();
});
refresh();

// Notification switches: saved on every change, both on by default.
const enabled = document.getElementById('notify-enabled');
const quiet = document.getElementById('notify-quiet');
async function loadPrefs() {
  const stored = await chrome.storage.local.get(PREFS_KEY);
  const prefs = normalizePrefs(stored[PREFS_KEY]);
  enabled.checked = prefs.enabled;
  quiet.checked = prefs.quiet;
  quiet.disabled = !prefs.enabled;
}
async function savePrefs() {
  await chrome.storage.local.set({
    [PREFS_KEY]: normalizePrefs({ enabled: enabled.checked, quiet: quiet.checked }),
  });
  quiet.disabled = !enabled.checked;
}
enabled.addEventListener('change', savePrefs);
quiet.addEventListener('change', savePrefs);
loadPrefs();
