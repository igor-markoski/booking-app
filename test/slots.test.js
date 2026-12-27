import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findFreeSlots, isValidDate, shopClock, toMinutes, toTime } from '../src/slots.js';

const day = { open: 540, close: 660, step: 30, duration: 30 }; // 09:00 to 11:00

test('converts between times and minutes', () => {
  assert.equal(toMinutes('09:30'), 570);
  assert.equal(toTime(570), '09:30');
});

test('an empty day has every slot free', () => {
  assert.deepEqual(findFreeSlots({ ...day, taken: [] }), [540, 570, 600, 630]);
});

test('a slot that overlaps a booking is not offered, but one right after it is', () => {
  const taken = [{ start_min: 555, end_min: 600 }];
  assert.deepEqual(findFreeSlots({ ...day, taken }), [600, 630]);
});

test('an appointment must finish before closing time', () => {
  assert.deepEqual(findFreeSlots({ ...day, duration: 60, taken: [] }), [540, 570, 600]);
});

test('times that have passed are not offered', () => {
  assert.deepEqual(findFreeSlots({ ...day, taken: [], after: 570 }), [600, 630]);
});

test('rejects dates that do not exist', () => {
  assert.equal(isValidDate('2026-02-28'), true);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('tomorrow'), false);
});

test('uses the time zone of the shop', () => {
  const now = new Date('2026-01-01T23:30:00Z');
  assert.deepEqual(shopClock(now, 'Europe/Paris'), { date: '2026-01-02', minutes: 30 });
});
