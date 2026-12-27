import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { addDemoBookings } from '../src/demo.js';

const PASSWORD = 'test-password';
const MONDAY = '2026-06-01';
const SUNDAY = '2026-06-07';

let db;
const servers = [];
let base;

function start(options = {}) {
  const app = createApp({
    db,
    adminPassword: PASSWORD,
    timeZone: 'UTC',
    now: () => new Date('2026-06-01T08:00:00Z'),
    bookingLimit: 1000,
    ...options,
  });
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(`http://localhost:${server.address().port}`));
    servers.push(server);
  });
}

before(async () => {
  db = openDatabase(':memory:');
  base = await start();
});

after(() => servers.forEach((server) => server.close()));

beforeEach(() => db.exec('DELETE FROM bookings; DELETE FROM days_off; DELETE FROM sessions;'));

async function call(method, path, { body, cookie, host = base } = {}) {
  const res = await fetch(host + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') };
}

// Shop 1 has barbers 1 and 2.
const booking = {
  shopId: 1, serviceId: 1, barberId: 1, date: MONDAY, time: '10:00',
  name: 'Test Customer', phone: '555 0100',
};
const book = (changes, options) =>
  call('POST', '/api/bookings', { body: { ...booking, ...changes }, ...options });
const slots = async (date, extra = '&barberId=1', shopId = 1) =>
  (await call('GET', `/api/slots?shopId=${shopId}&serviceId=1&date=${date}${extra}`)).data.slots;

async function login() {
  const { cookie } = await call('POST', '/api/admin/login', { body: { password: PASSWORD } });
  return cookie.split(';')[0];
}

test('a booked time is no longer offered for that barber', async () => {
  assert.equal((await book()).status, 201);
  const free = await slots(MONDAY);
  assert.ok(!free.includes('10:00'));
  assert.ok(!free.includes('09:45'));
  assert.ok(free.includes('10:30'));
  assert.ok((await slots(MONDAY, '&barberId=2')).includes('10:00'));
});

test('two people cannot book the same barber at the same time', async () => {
  const results = await Promise.all([book(), book()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test('"any barber" uses each free barber once', async () => {
  const any = { barberId: null };
  const first = await book(any);
  const second = await book(any);
  assert.notEqual(first.data.barber, second.data.barber);
  assert.equal((await book(any)).status, 409);
  assert.ok(!(await slots(MONDAY, '')).includes('10:00'));
});

test('closed days and past dates have no times', async () => {
  assert.deepEqual(await slots(SUNDAY), []);
  assert.deepEqual(await slots('2026-05-29'), []);
});

test('bad input is rejected', async () => {
  for (const change of [{ name: '' }, { phone: 'abc' }, { date: '2026-02-30' }, { serviceId: 99 }, { shopId: 99 }]) {
    assert.equal((await book(change)).status, 400);
  }
});

test('one address cannot fill the calendar', async () => {
  const host = await start({ bookingLimit: 2 });
  assert.equal((await book({ time: '10:00' }, { host })).status, 201);
  assert.equal((await book({ time: '11:00' }, { host })).status, 201);
  assert.equal((await book({ time: '12:00' }, { host })).status, 429);
});

test('a customer can find and cancel a booking with its code and phone', async () => {
  const { data } = await book();
  const wrongPhone = await call('POST', '/api/bookings/lookup', { body: { code: data.code, phone: '000 0000' } });
  assert.equal(wrongPhone.status, 404);

  const proof = { code: data.code.toLowerCase(), phone: '5550100' };
  const found = await call('POST', '/api/bookings/lookup', { body: proof });
  assert.equal(found.data.canCancel, true);

  assert.equal((await call('POST', '/api/bookings/cancel', { body: proof })).data.status, 'cancelled');
  assert.ok((await slots(MONDAY)).includes('10:00'));
  assert.equal((await call('POST', '/api/bookings/cancel', { body: proof })).status, 409);
});

test('staff routes need a login', async () => {
  assert.equal((await call('GET', '/api/admin/overview')).status, 401);
  assert.equal((await call('GET', '/api/admin/bookings?shopId=1&view=upcoming')).status, 401);
  const wrong = await call('POST', '/api/admin/login', { body: { password: 'wrong' } });
  assert.equal(wrong.status, 401);
});

test('staff see totals, the week and a searchable list', async () => {
  await book();
  await book({ time: '12:00', name: 'Another Person' });
  const cookie = await login();

  const overview = (await call('GET', '/api/admin/overview', { cookie })).data;
  assert.deepEqual(overview.shops[0].stats, { today: 2, week: 2, income: 30, cancelled: 0 });

  const week = (await call('GET', `/api/admin/week?shopId=1&start=${MONDAY}`, { cookie })).data;
  assert.equal(week.days.length, 7);
  assert.equal(week.bookings.length, 2);

  const found = (await call('GET', '/api/admin/bookings?shopId=1&view=upcoming&q=another', { cookie })).data;
  assert.equal(found.total, 1);

  const { id } = found.bookings[0];
  assert.equal((await call('POST', `/api/admin/bookings/${id}/cancel`, { cookie })).status, 200);
  const cancelled = (await call('GET', '/api/admin/bookings?shopId=1&view=cancelled', { cookie })).data;
  assert.equal(cancelled.total, 1);
});

test('a day off closes one shop only', async () => {
  const cookie = await login();
  await call('PUT', `/api/admin/days-off/${MONDAY}?shopId=1`, { cookie });
  assert.deepEqual(await slots(MONDAY), []);
  assert.ok((await slots(MONDAY, '', 2)).length > 0);
  await call('DELETE', `/api/admin/days-off/${MONDAY}?shopId=1`, { cookie });
  assert.ok((await slots(MONDAY)).length > 0);
});

test('logging out ends the session', async () => {
  const cookie = await login();
  await call('POST', '/api/admin/logout', { cookie });
  assert.equal((await call('GET', '/api/admin/overview', { cookie })).status, 401);
});

test('demo bookings never overlap', () => {
  addDemoBookings(db, MONDAY);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM bookings').get();
  const overlaps = db
    .prepare(
      `SELECT COUNT(*) AS total FROM bookings a JOIN bookings b
       ON a.id < b.id AND a.barber_id = b.barber_id AND a.date = b.date
       AND a.start_min < b.end_min AND a.end_min > b.start_min`,
    )
    .get().total;
  assert.ok(total > 50);
  assert.equal(overlaps, 0);
});
