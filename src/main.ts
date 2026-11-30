import { bindFullScreenMenu } from './engine/full-screen';
import { startGame } from './engine/game';
import { LoadingBar, reportCrashes, showStartupStatus } from './engine/startup';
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
const loading = new LoadingBar(bar, bar.querySelector('span')!.style, status);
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
