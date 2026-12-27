import { Router } from 'express';
import { CURRENCY, OPENING_HOURS } from '../config.js';
import { addDays, isValidDate, weekday, weekStart } from '../slots.js';

export function adminRoutes({ db, store, auth }) {
  const router = Router();

  router.post('/login', auth.login);
  router.post('/logout', auth.logout);
  router.use(auth.requireAdmin);

  // Every route below works on one shop.
  const withShop = (handler) => (req, res) => {
    const shop = store.getShop(req.query.shopId);
    if (!shop) return res.status(400).json({ error: 'Choose a shop.' });
    handler(req, res, shop);
  };

  router.get('/overview', (req, res) => {
    const today = store.clock().date;
    const nextWeek = addDays(today, 6);
    const shops = store.shops().map((shop) => {
      const week = store.find('sh.id = ? AND b.date BETWEEN ? AND ?', shop.id, today, nextWeek);
      const confirmed = week.filter((b) => b.status === 'confirmed');
      return {
        ...shop,
        stats: {
          today: confirmed.filter((b) => b.date === today).length,
          week: confirmed.length,
          income: confirmed.reduce((sum, b) => sum + b.price, 0),
          cancelled: week.length - confirmed.length,
        },
      };
    });

    // Open on the week of the next working day, so a Sunday shows the week ahead.
    const workday = OPENING_HOURS[weekday(today)] ? today : addDays(today, 1);
    res.json({ today, week: weekStart(workday), currency: CURRENCY, shops });
  });

  router.get('/week', withShop((req, res, shop) => {
    if (!isValidDate(req.query.start)) return res.status(400).json({ error: 'Choose a valid date.' });
    const start = weekStart(req.query.start);
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i);
      return { date, hours: OPENING_HOURS[weekday(date)], dayOff: store.isDayOff(shop.id, date) };
    });
    const bookings = store.find(
      "sh.id = ? AND b.status = 'confirmed' AND b.date BETWEEN ? AND ? ORDER BY b.date, b.start_min",
      shop.id,
      start,
      addDays(start, 6),
    );
    res.json({ start, days, barbers: store.barbers(shop.id), bookings });
  }));

  router.get('/bookings', withShop((req, res, shop) => {
    const today = store.clock().date;
    const views = {
      upcoming: ["b.status = 'confirmed' AND b.date >= ? ORDER BY b.date, b.start_min", [today]],
      past: ["b.status = 'confirmed' AND b.date < ? ORDER BY b.date DESC, b.start_min DESC", [today]],
      cancelled: ["b.status = 'cancelled' ORDER BY b.date DESC, b.start_min DESC", []],
    };
    const view = views[req.query.view];
    if (!view) return res.status(400).json({ error: 'Unknown view.' });

    const search = String(req.query.q ?? '').trim().toLowerCase();
    const bookings = store
      .find(`sh.id = ? AND ${view[0]}`, shop.id, ...view[1])
      .filter((b) => [b.name, b.phone, b.code].some((v) => v.toLowerCase().includes(search)));
    res.json({ total: bookings.length, bookings: bookings.slice(0, 100) });
  }));

  router.post('/bookings/:id/cancel', (req, res) => {
    if (!store.cancel(req.params.id)) return res.status(404).json({ error: 'Booking not found.' });
    res.json({ ok: true });
  });

  router.put('/days-off/:date', withShop((req, res, shop) => {
    if (!isValidDate(req.params.date)) return res.status(400).json({ error: 'Choose a valid date.' });
    db.prepare('INSERT OR IGNORE INTO days_off (shop_id, date) VALUES (?, ?)').run(shop.id, req.params.date);
    res.json({ ok: true });
  }));

  router.delete('/days-off/:date', withShop((req, res, shop) => {
    db.prepare('DELETE FROM days_off WHERE shop_id = ? AND date = ?').run(shop.id, req.params.date);
    res.json({ ok: true });
  }));

  return router;
}
