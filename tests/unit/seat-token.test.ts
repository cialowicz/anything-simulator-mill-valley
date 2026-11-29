import { afterEach, describe, expect, it } from 'vitest';
import { SeatToken } from '../../src/net/seat-token';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}
const open: SeatToken[] = [];
const token = (store: MemoryStorage, channel: string) => {
  const t = new SeatToken(store, channel);
  open.push(t);
  return t;
};
afterEach(() => {
  for (const t of open.splice(0)) t.close();
});
const settle = () => new Promise((r) => setTimeout(r, 50));

describe("a tab's seat token", () => {
  it('is kept across a reload of the same tab', async () => {
    const store = new MemoryStorage();
    const first = token(store, 'seats-1');
    const value = first.value;
    first.close();
    await settle();
    expect(token(store, 'seats-1').value).toBe(value);
  });

  // A duplicated tab copies the session storage, token and all: the two tabs took each other's
  // seat in turn, every second.
  it('is made fresh in a duplicated tab, while the first tab keeps its own', async () => {
    const one = new MemoryStorage();
    const a = token(one, 'seats-2');
    const original = a.value;
    const copy = new MemoryStorage();
    for (const [k, v] of one.data) copy.setItem(k, v);
    const b = token(copy, 'seats-2');
    await settle();
    expect(a.value).toBe(original);
    expect(b.value).not.toBe(original);
    expect([...copy.data.values()]).toContain(b.value);
  });
});
