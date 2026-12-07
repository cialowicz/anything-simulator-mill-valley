import { bindFullScreenMenu } from './engine/full-screen';
import { startGame } from './engine/game';
import { LoadingBar, reportCrashes, showStartupStatus } from './engine/startup';
import { bindSaveMenu } from './engine/save-menu';
import './style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const status = document.querySelector<HTMLElement>('#startup-status');
const bar = document.querySelector<HTMLElement>('#loading');

if (!canvas || !status || !bar) {
  throw new Error('The game canvas or startup status is missing');
}

const reload = () => location.reload();
reportCrashes(window, document, reload);
bindFullScreenMenu();
// Before anything loads a save: old keys moved into place (specs/41-menus.md#your-save).
bindSaveMenu(reload);
const loading = new LoadingBar(bar, bar.querySelector('span')!.style, status, document.getElementById('loading-card')!);
void showStartupStatus(status, async () => {
  await startGame(canvas, (text) => (status.textContent = text), loading);
  loading.done();
}).then((started) => {
  if (started) return;
  loading.fail();
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Try again';
  retry.addEventListener('click', reload);
  status.after(retry);
});
