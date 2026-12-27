import { createApp } from './app.js';
import { openDatabase } from './db.js';

const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminPassword) {
  console.error('ADMIN_PASSWORD is not set. Copy .env.example to .env and choose a password.');
  process.exit(1);
}

const app = createApp({
  db: openDatabase(process.env.DATABASE_FILE || 'bookings.db'),
  adminPassword,
  timeZone: process.env.SHOP_TIMEZONE || undefined,
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Booking app running at http://localhost:${port}`));
