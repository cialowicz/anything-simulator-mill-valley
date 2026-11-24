import { startGame } from './engine/game';
import { showStartupStatus } from './engine/startup';
import './style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const status = document.querySelector<HTMLElement>('#startup-status');

if (!canvas || !status) {
  throw new Error('The game canvas or startup status is missing');
}

void showStartupStatus(status, () => startGame(canvas, (text) => (status.textContent = text)));
