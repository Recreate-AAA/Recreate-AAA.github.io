// Boot: load everything first, then attach the canvas so the clock starts on the recording's first frame.
import { Game } from './game.js';

const game = new Game();
const loading = document.getElementById('loading');
try {
  await game.load((p) => { if (loading) loading.textContent = '…'; });
  if (loading) loading.remove();
  game.attach(document.getElementById('stage'));
  game.start();
} catch (err) {
  console.error(err);
  if (loading) loading.textContent = 'Failed to load: ' + (err && err.message ? err.message : err);
}
