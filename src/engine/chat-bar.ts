// Chat in the game: the last few lines over the minimap, fading after 10 s, and a chat line
// opened with Enter or T. Lines go in as text only.
import type { ChatLine } from '../net/lobby';

const shown = 5;

export class ChatBar {
  private readonly feed = document.getElementById('chat-feed') as HTMLOListElement;
  private readonly bar = document.getElementById('chat-bar') as HTMLFormElement;
  private readonly field = document.getElementById('chat-line') as HTMLInputElement;

  constructor(private readonly send: (text: string) => void) {
    this.bar.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.field.value.trim()) this.send(this.field.value);
      this.close();
    });
    this.field.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        // Esc closes the chat line only; the game keeps going.
        e.stopPropagation();
        this.close();
      }
    });
    this.field.addEventListener('blur', () => this.close());
  }

  get open() {
    return !this.bar.hidden;
  }

  /** Opens the chat line. Call from a key press; focus waits a tick so the key isn't typed. */
  show() {
    this.bar.hidden = false;
    document.body.classList.add('chatting');
    setTimeout(() => this.field.focus(), 0);
  }

  close() {
    if (this.bar.hidden) return;
    this.field.value = '';
    this.bar.hidden = true;
    document.body.classList.remove('chatting');
    this.field.blur();
  }

  add(line: ChatLine) {
    const li = document.createElement('li');
    if (line.from === null) {
      li.className = 'system';
      li.textContent = line.text;
    } else {
      const from = document.createElement('b');
      from.textContent = line.from;
      li.append(from, ': ' + line.text);
    }
    this.feed.append(li);
    while (this.feed.children.length > shown) this.feed.firstElementChild!.remove();
    // Gone once faded, unless the chat line is open (then it stays to read).
    setTimeout(() => {
      if (!document.body.classList.contains('chatting')) li.remove();
    }, 10_000);
  }
}
