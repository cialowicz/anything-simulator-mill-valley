// The cut (specs/63-fire-season.md#no-dull-drives): the screen goes black with a title on it, then
// fades up on wherever the game has just put you. The timing is the stylesheet's (#cut).
export class Cut {
  private readonly panel = document.getElementById('cut')!;
  private readonly title = this.panel.querySelector('strong')!;

  /** `over`: told once the black has gone. */
  constructor(over: () => void) {
    this.panel.addEventListener('animationend', (e) => {
      if (e.target !== this.panel) return;
      this.panel.hidden = true;
      over();
    });
  }

  /** Its screen is up. */
  get up() {
    return !this.panel.hidden;
  }

  /** `quick`: only a dip to black (specs/24-activities.md#time-trials). */
  show(title: string, quick = false) {
    this.panel.classList.toggle('quick', quick);
    this.title.textContent = title;
    // Off and on again, so one cut straight after another starts over.
    this.panel.hidden = true;
    void this.panel.offsetWidth;
    this.panel.hidden = false;
  }
}
