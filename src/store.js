import { randomInt } from 'node:crypto';
import { MAX_DAYS_AHEAD, OPENING_HOURS, SLOT_STEP } from './config.js';
import { addDays, findFreeSlots, shopClock, toMinutes, toTime, weekday } from './slots.js';

// No 0, O, 1, I or L, so a code is easy to read out over the phone.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const newCode = () =>
  Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

const SELECT_BOOKING = `
  SELECT b.id, b.code, b.date, b.start_min, b.end_min, b.price, b.status, b.phone,
         b.customer_name AS name, s.name AS service, br.id AS barberId, br.name AS barber,
         sh.id AS shopId, sh.name AS shop
  FROM bookings b
  JOIN services s ON s.id = b.service_id
  JOIN barbers br ON br.id = b.barber_id
  JOIN shops sh ON sh.id = br.shop_id`;

const format = ({ start_min, end_min, ...booking }) => ({
  ...booking,
  start: toTime(start_min),
  end: toTime(end_min),
});

export function createStore({ db, timeZone, now }) {
  const clock = () => shopClock(now(), timeZone);
  const byId = (table, id) => db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(id) || 0);

  const shops = () => db.prepare('SELECT * FROM shops ORDER BY id').all();
  const services = () => db.prepare('SELECT * FROM services ORDER BY id').all();
  const barbers = (shopId) =>
    db.prepare('SELECT id, name FROM barbers WHERE shop_id = ? ORDER BY id').all(shopId);
  const isDayOff = (shopId, date) =>
    Boolean(db.prepare('SELECT 1 FROM days_off WHERE shop_id = ? AND date = ?').get(shopId, date));

  // Maps each free start time on a day to the barber who would take it.
  function availability({ shop, service, date, barberId }) {
    const result = new Map();
    const today = clock();
    if (date < today.date || date > addDays(today.date, MAX_DAYS_AHEAD)) return result;

    const hours = OPENING_HOURS[weekday(date)];
    if (!hours || isDayOff(shop.id, date)) return result;

    const taken = db.prepare(
      "SELECT start_min, end_min FROM bookings WHERE barber_id = ? AND date = ? AND status = 'confirmed'",
    );
    const candidates = barbers(shop.id)
      .filter((barber) => !barberId || barber.id === Number(barberId))
      .map((barber) => ({ barber, taken: taken.all(barber.id, date) }))
      // The least busy barber comes first, so "any barber" bookings are shared fairly.
      .sort((a, b) => a.taken.length - b.taken.length);

    for (const { barber, taken } of candidates) {
      const free = findFreeSlots({
        open: toMinutes(hours.open),
        close: toMinutes(hours.close),
        duration: service.duration,
        step: SLOT_STEP,
        taken,
        after: date === today.date ? today.minutes : -1,
      });
      for (const start of free) if (!result.has(start)) result.set(start, barber);
    }
    return result;
  }

  const freeTimes = (query) => [...availability(query).keys()].sort((a, b) => a - b).map(toTime);

  function nextOpenDate(shop, service) {
    const today = clock().date;
    for (let i = 0; i <= MAX_DAYS_AHEAD; i++) {
      const date = addDays(today, i);
      if (availability({ shop, service, date }).size > 0) return date;
    }
    return today;
  }

  const find = (where, ...params) =>
    db.prepare(`${SELECT_BOOKING} WHERE ${where}`).all(...params).map(format);

  // Returns null if the time has been taken. SQLite calls are synchronous, so nothing
  // can run between checking the time and saving the booking.
  function book({ shop, service, barberId, date, time, name, phone }) {
    const start = toMinutes(time);
    const barber = availability({ shop, service, date, barberId }).get(start);
    if (!barber || toTime(start) !== time) return null;

    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO bookings (code, barber_id, service_id, date, start_min, end_min, price, customer_name, phone)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(newCode(), barber.id, service.id, date, start, start + service.duration, service.price, name, phone);
    return find('b.id = ?', lastInsertRowid)[0];
  }

  // The customer needs both the code and the phone number used to book.
  function findForCustomer(code, phone) {
    const digits = (value) => String(value ?? '').replace(/\D/g, '');
    const [booking] = find('b.code = ?', String(code ?? '').trim().toUpperCase());
    return booking && digits(booking.phone) === digits(phone) ? booking : null;
  }

  const hasStarted = (booking) => {
    const today = clock();
    return (
      booking.date < today.date ||
      (booking.date === today.date && toMinutes(booking.start) <= today.minutes)
    );
  };

  const cancel = (id) =>
    db
      .prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'")
      .run(Number(id) || 0).changes > 0;

  return {
    clock,
    shops,
    services,
    barbers,
    isDayOff,
    getShop: (id) => byId('shops', id),
    getService: (id) => byId('services', id),
    freeTimes,
    nextOpenDate,
    find,
    book,
    findForCustomer,
    hasStarted,
    cancel,
  };
}
