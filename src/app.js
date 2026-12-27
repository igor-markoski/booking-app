import express from 'express';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.js';
import { adminRoutes } from './routes/admin.js';
import { publicRoutes } from './routes/public.js';
import { createStore } from './store.js';

const folder = (path) => fileURLToPath(new URL(path, import.meta.url));

export function createApp({ db, adminPassword, timeZone, now = () => new Date(), bookingLimit = 5 }) {
  const app = express();
  const store = createStore({ db, timeZone, now });
  const auth = createAuth({ db, adminPassword, now });

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use('/vendor/leaflet', express.static(folder('../node_modules/leaflet/dist')));
  app.use(express.static(folder('../public'), { extensions: ['html'] }));

  app.use('/api/admin', adminRoutes({ db, store, auth }));
  app.use('/api', publicRoutes({ store, now, bookingLimit }));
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
