import express from 'express';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.js';
import { CURRENCY, MAX_DAYS_AHEAD, OPENING_HOURS, SLOT_STEP } from './config.js';
import {
  addDays,
  findFreeSlots,
  isValidDate,
  shopClock,
  toMinutes,
  toTime,
  weekday,
} from './slots.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));

export function createApp({ db, adminPassword, timeZone, now = () => new Date() }) {
  const app = express();
  const auth = createAuth({ db, adminPassword, now });

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

  const getService = (id) => db.prepare('SELECT * FROM services WHERE id = ?').get(Number(id) || 0);

  function freeSlots(date, service) {
    const today = shopClock(now(), timeZone);
    if (date < today.date || date > addDays(today.date, MAX_DAYS_AHEAD)) return [];

    const hours = OPENING_HOURS[weekday(date)];
    if (!hours) return [];
    if (db.prepare('SELECT 1 FROM days_off WHERE date = ?').get(date)) return [];

    const taken = db
      .prepare("SELECT start_min, end_min FROM bookings WHERE date = ? AND status = 'confirmed'")
      .all(date);

    return findFreeSlots({
      open: toMinutes(hours.open),
      close: toMinutes(hours.close),
      duration: service.duration,
      step: SLOT_STEP,
      taken,
      after: date === today.date ? today.minutes : -1,
    }).map(toTime);
  }

  // Customer routes

  app.get('/api/services', (req, res) => {
    const today = shopClock(now(), timeZone).date;
    const services = db.prepare('SELECT * FROM services ORDER BY id').all();

    // The first day with a free time, so the page doesn't open on a closed day.
    let nextOpenDate = today;
    for (let i = 0; i <= MAX_DAYS_AHEAD; i++) {
      const date = addDays(today, i);
      if (freeSlots(date, services[0]).length > 0) {
        nextOpenDate = date;
        break;
      }
    }

    res.json({
      services,
      currency: CURRENCY,
      firstDate: today,
      lastDate: addDays(today, MAX_DAYS_AHEAD),
      nextOpenDate,
    });
  });

  app.get('/api/slots', (req, res) => {
    const service = getService(req.query.serviceId);
    if (!service) return res.status(400).json({ error: 'Choose a service.' });
    if (!isValidDate(req.query.date)) return res.status(400).json({ error: 'Choose a valid date.' });
    res.json({ slots: freeSlots(req.query.date, service) });
  });

  app.post('/api/bookings', (req, res) => {
    const { serviceId, date, time } = req.body ?? {};
    const name = String(req.body?.name ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const service = getService(serviceId);

    if (!service) return res.status(400).json({ error: 'Choose a service.' });
    if (!isValidDate(date)) return res.status(400).json({ error: 'Choose a valid date.' });
    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'Enter your name.' });
    }
    if (!/^\+?[\d\s()/-]{6,20}$/.test(phone)) {
      return res.status(400).json({ error: 'Enter a valid phone number.' });
    }

    // The slot is checked again here, because someone else may have taken it since the
    // page loaded. SQLite calls are synchronous, so nothing can run between the check
    // and the insert.
    if (!freeSlots(date, service).includes(time)) {
      return res.status(409).json({ error: 'That time is no longer available.' });
    }

    const start = toMinutes(time);
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO bookings (service_id, date, start_min, end_min, customer_name, phone)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(service.id, date, start, start + service.duration, name, phone);

    res.status(201).json({ id: Number(lastInsertRowid), service: service.name, date, time });
  });

  // Admin routes

  app.post('/api/admin/login', auth.login);
  app.post('/api/admin/logout', auth.logout);
  app.use('/api/admin', auth.requireAdmin);

  app.get('/api/admin/day', (req, res) => {
    const date = req.query.date ?? shopClock(now(), timeZone).date;
    if (!isValidDate(date)) return res.status(400).json({ error: 'Choose a valid date.' });

    const bookings = db
      .prepare(
        `SELECT b.id, b.start_min, b.end_min, b.customer_name, b.phone, b.status, s.name AS service
         FROM bookings b JOIN services s ON s.id = b.service_id
         WHERE b.date = ? ORDER BY b.start_min, b.id`,
      )
      .all(date)
      .map(({ start_min, end_min, customer_name, ...rest }) => ({
        ...rest,
        name: customer_name,
        start: toTime(start_min),
        end: toTime(end_min),
      }));

    const dayOff = Boolean(db.prepare('SELECT 1 FROM days_off WHERE date = ?').get(date));
    res.json({ date, dayOff, bookings });
  });

  app.post('/api/admin/bookings/:id/cancel', (req, res) => {
    const { changes } = db
      .prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'")
      .run(Number(req.params.id) || 0);
    if (!changes) return res.status(404).json({ error: 'Booking not found.' });
    res.json({ ok: true });
  });

  app.put('/api/admin/days-off/:date', (req, res) => {
    if (!isValidDate(req.params.date)) return res.status(400).json({ error: 'Choose a valid date.' });
    db.prepare('INSERT OR IGNORE INTO days_off (date) VALUES (?)').run(req.params.date);
    res.json({ ok: true });
  });

  app.delete('/api/admin/days-off/:date', (req, res) => {
    db.prepare('DELETE FROM days_off WHERE date = ?').run(req.params.date);
    res.json({ ok: true });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: 'Invalid request.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong.' });
  });

  return app;
}
