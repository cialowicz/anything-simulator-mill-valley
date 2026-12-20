import { expect, it } from 'vitest';
import { runDetailSlice } from '../../src/engine/detail-slice';

it('resumes the next road batch at the frame deadline and publishes only when complete', () => {
  const built: number[] = [];
  let shown = false;
  function* road() {
    for (let i = 0; i < 5; i++) {
      built.push(i);
      yield;
    }
    shown = true;
  }
  const job = road();
  const clock = () => built.length;
  expect(runDetailSlice(job, false, clock)).toBe(false);
  expect(built).toEqual([0, 1, 2]);
  expect(shown).toBe(false);
  expect(runDetailSlice(job, false, clock)).toBe(true);
  expect(built).toEqual([0, 1, 2, 3, 4]);
  expect(shown).toBe(true);
});

it('limits work on a coarse clock but finishes the whole chunk during loading', () => {
  let batches = 0;
  function* road() {
    while (batches < 30) {
      batches++;
      yield;
    }
  }
  const job = road();
  expect(runDetailSlice(job, false, () => 0)).toBe(false);
  expect(batches).toBe(8);
  expect(runDetailSlice(job, true, () => batches)).toBe(true);
  expect(batches).toBe(30);
});
