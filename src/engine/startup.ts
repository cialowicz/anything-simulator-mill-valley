export async function showStartupStatus(
  status: Pick<HTMLElement, 'textContent'>,
  startScene: () => Promise<void>,
): Promise<void> {
  try {
    await startScene();
    status.textContent = 'PlayCanvas ready';
  } catch (error) {
    console.error('PlayCanvas startup failed', error);
    status.textContent = 'PlayCanvas could not start. Check WebGL 2 support and reload.';
  }
}
