const ENDPOINT = 'http://127.0.0.1:47821/media-sync';

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== 'AXIOM_MEDIA_SYNC' || !msg.payload) return;
  fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(msg.payload),
  }).catch(() => {
    // Axiom Island may not be running; ignore silently
  });
});
