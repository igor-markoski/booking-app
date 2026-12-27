import { createApp } from './app.js';
import { openDatabase } from './db.js';
import { addDemoBookings } from './demo.js';
import { shopClock } from './slots.js';

const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminPassword) {
  console.error('ADMIN_PASSWORD is not set. Copy .env.example to .env and choose a password.');
  process.exit(1);
}

const db = openDatabase(process.env.DATABASE_FILE || 'bookings.db');
const timeZone = process.env.SHOP_TIMEZONE || undefined;
if (process.env.DEMO_DATA === 'true') addDemoBookings(db, shopClock(new Date(), timeZone).date);

const app = createApp({ db, adminPassword, timeZone });

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Booking app running at http://localhost:${port}`));
