import { OPENING_HOURS } from './config.js';
import { addDays, toMinutes, weekday } from './slots.js';
import { newCode } from './store.js';

const NAMES = ['Alex Sample', 'Sam Example', 'Kim Tester', 'Robin Demo', 'Jo Placeholder', 'Pat Mock'];

// Fills an empty database with made-up bookings around today, to try out the app.
export function addDemoBookings(db, today) {
  if (db.prepare('SELECT 1 FROM bookings LIMIT 1').get()) return;

  const barbers = db.prepare('SELECT id FROM barbers').all();
  const services = db.prepare('SELECT * FROM services').all();
  const insert = db.prepare(
    `INSERT INTO bookings (code, barber_id, service_id, date, start_min, end_min, price, customer_name, phone, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  // A fixed sequence, so the demo looks the same on every start.
  let seed = 7;
  const random = (max) => (seed = (seed * 48271) % 2147483647) % max;

  for (let offset = -6; offset <= 12; offset++) {
    const date = addDays(today, offset);
    const hours = OPENING_HOURS[weekday(date)];
    if (!hours) continue;

    for (const barber of barbers) {
      let start = toMinutes(hours.open) + random(8) * 15;
      for (;;) {
        const service = services[random(services.length)];
        const end = start + service.duration;
        if (end > toMinutes(hours.close)) break;
        insert.run(
          newCode(), barber.id, service.id, date, start, end, service.price,
          NAMES[random(NAMES.length)], `555 01${String(random(100)).padStart(2, '0')}`,
          random(9) === 0 ? 'cancelled' : 'confirmed',
        );
        start = end + (3 + random(10)) * 15;
      }
    }
  }
}
