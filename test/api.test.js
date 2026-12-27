import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

const PASSWORD = 'test-password';
const MONDAY = '2026-06-01';
const SUNDAY = '2026-06-07';

let db;
let server;
let base;

before(async () => {
  db = openDatabase(':memory:');
  const app = createApp({
    db,
    adminPassword: PASSWORD,
    timeZone: 'UTC',
    now: () => new Date('2026-06-01T08:00:00Z'),
  });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => db.exec('DELETE FROM bookings; DELETE FROM days_off; DELETE FROM sessions;'));

async function call(method, path, { body, cookie } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') };
}

const booking = { serviceId: 1, date: MONDAY, time: '10:00', name: 'Test Customer', phone: '555 0100' };
const slots = async (date) => (await call('GET', `/api/slots?serviceId=1&date=${date}`)).data.slots;

async function login() {
  const { cookie } = await call('POST', '/api/admin/login', { body: { password: PASSWORD } });
  return cookie.split(';')[0];
}

test('a booked time is no longer offered', async () => {
  assert.ok((await slots(MONDAY)).includes('10:00'));
  assert.equal((await call('POST', '/api/bookings', { body: booking })).status, 201);
  const free = await slots(MONDAY);
  assert.ok(!free.includes('10:00'));
  assert.ok(!free.includes('09:45'));
  assert.ok(free.includes('10:30'));
});

test('two people cannot book the same time', async () => {
  const results = await Promise.all([
    call('POST', '/api/bookings', { body: booking }),
    call('POST', '/api/bookings', { body: booking }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test('closed days and past dates have no times', async () => {
  assert.deepEqual(await slots(SUNDAY), []);
  assert.deepEqual(await slots('2026-05-29'), []);
});

test('the page opens on the first day with free times', async () => {
  db.prepare('INSERT INTO days_off (date) VALUES (?)').run(MONDAY);
  const { data } = await call('GET', '/api/services');
  assert.equal(data.firstDate, MONDAY);
  assert.equal(data.nextOpenDate, '2026-06-02');
});

test('bad input is rejected', async () => {
  for (const change of [{ name: '' }, { phone: 'abc' }, { date: '2026-02-30' }, { serviceId: 99 }]) {
    const { status } = await call('POST', '/api/bookings', { body: { ...booking, ...change } });
    assert.equal(status, 400);
  }
});

test('admin pages need a login', async () => {
  assert.equal((await call('GET', '/api/admin/day')).status, 401);
  const wrong = await call('POST', '/api/admin/login', { body: { password: 'wrong' } });
  assert.equal(wrong.status, 401);
});

test('admin can see and cancel a booking, which frees the time', async () => {
  await call('POST', '/api/bookings', { body: booking });
  const cookie = await login();

  const { data } = await call('GET', `/api/admin/day?date=${MONDAY}`, { cookie });
  assert.equal(data.bookings.length, 1);
  assert.equal(data.bookings[0].name, 'Test Customer');

  const { id } = data.bookings[0];
  assert.equal((await call('POST', `/api/admin/bookings/${id}/cancel`, { cookie })).status, 200);
  assert.ok((await slots(MONDAY)).includes('10:00'));
});

test('a day off has no times until it is removed', async () => {
  const cookie = await login();
  await call('PUT', `/api/admin/days-off/${MONDAY}`, { cookie });
  assert.deepEqual(await slots(MONDAY), []);
  await call('DELETE', `/api/admin/days-off/${MONDAY}`, { cookie });
  assert.ok((await slots(MONDAY)).length > 0);
});

test('logging out ends the session', async () => {
  const cookie = await login();
  await call('POST', '/api/admin/logout', { cookie });
  assert.equal((await call('GET', '/api/admin/day', { cookie })).status, 401);
});
