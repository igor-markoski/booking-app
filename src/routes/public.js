import { Router } from 'express';
import { CURRENCY, MAX_DAYS_AHEAD } from '../config.js';
import { createLimiter } from '../limiter.js';
import { addDays, isValidDate } from '../slots.js';

const HOUR = 60 * 60 * 1000;

export function publicRoutes({ store, now, bookingLimit }) {
  const router = Router();
  const bookings = createLimiter({ max: bookingLimit, windowMs: HOUR, now });
  const failedLookups = createLimiter({ max: 10, windowMs: HOUR / 4, now });

  router.get('/config', (req, res) => {
    const shops = store.shops().map((shop) => ({ ...shop, barbers: store.barbers(shop.id) }));
    const services = store.services();
    const today = store.clock().date;
    res.json({
      shops,
      services,
      currency: CURRENCY,
      firstDate: today,
      lastDate: addDays(today, MAX_DAYS_AHEAD),
      nextOpenDate: store.nextOpenDate(shops[0], services[0]),
    });
  });

  router.get('/slots', (req, res) => {
    const shop = store.getShop(req.query.shopId);
    const service = store.getService(req.query.serviceId);
    const { date, barberId } = req.query;
    if (!shop || !service) return res.status(400).json({ error: 'Choose a shop and a service.' });
    if (!isValidDate(date)) return res.status(400).json({ error: 'Choose a valid date.' });
    res.json({ slots: store.freeTimes({ shop, service, date, barberId }) });
  });

  router.post('/bookings', (req, res) => {
    const { shopId, serviceId, barberId, date, time } = req.body ?? {};
    const name = String(req.body?.name ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const shop = store.getShop(shopId);
    const service = store.getService(serviceId);
    const fail = (status, error) => res.status(status).json({ error });

    if (!shop || !service) return fail(400, 'Choose a shop and a service.');
    if (!isValidDate(date)) return fail(400, 'Choose a valid date.');
    if (name.length < 2 || name.length > 80) return fail(400, 'Enter your name.');
    if (!/^\+?[\d\s()/-]{6,20}$/.test(phone)) return fail(400, 'Enter a valid phone number.');
    if (bookings.blocked(req.ip)) return fail(429, 'Too many bookings. Please try again later.');

    const booking = store.book({ shop, service, barberId, date, time, name, phone });
    if (!booking) return fail(409, 'That time is no longer available.');

    bookings.hit(req.ip);
    res.status(201).json({ ...booking, currency: CURRENCY });
  });

  // Looking up and cancelling share this check, which also slows down guessing codes.
  function customerBooking(req, res) {
    if (failedLookups.blocked(req.ip)) {
      res.status(429).json({ error: 'Too many attempts. Please try again later.' });
      return null;
    }
    const booking = store.findForCustomer(req.body?.code, req.body?.phone);
    if (!booking) {
      failedLookups.hit(req.ip);
      res.status(404).json({ error: 'No booking matches that code and phone number.' });
    }
    return booking;
  }

  const forCustomer = (booking) => ({
    ...booking,
    currency: CURRENCY,
    canCancel: booking.status === 'confirmed' && !store.hasStarted(booking),
  });

  router.post('/bookings/lookup', (req, res) => {
    const booking = customerBooking(req, res);
    if (booking) res.json(forCustomer(booking));
  });

  router.post('/bookings/cancel', (req, res) => {
    const booking = customerBooking(req, res);
    if (!booking) return;
    if (!forCustomer(booking).canCancel) {
      return res.status(409).json({ error: 'This booking can no longer be cancelled.' });
    }
    store.cancel(booking.id);
    res.json(forCustomer({ ...booking, status: 'cancelled' }));
  });

  return router;
}
