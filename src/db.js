import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SERVICES, SHOPS } from './config.js';

export function openDatabase(file) {
  const db = new DatabaseSync(file);

  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS shops (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      area TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS barbers (
      id INTEGER PRIMARY KEY,
      shop_id INTEGER NOT NULL REFERENCES shops(id),
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      duration INTEGER NOT NULL,
      price INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      barber_id INTEGER NOT NULL REFERENCES barbers(id),
      service_id INTEGER NOT NULL REFERENCES services(id),
      date TEXT NOT NULL,
      start_min INTEGER NOT NULL,
      end_min INTEGER NOT NULL,
      price INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS bookings_by_date ON bookings(date, barber_id);

    CREATE TABLE IF NOT EXISTS days_off (
      shop_id INTEGER NOT NULL REFERENCES shops(id),
      date TEXT NOT NULL,
      PRIMARY KEY (shop_id, date)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
  `);

  const isEmpty = (table) => db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get().total === 0;

  if (isEmpty('services')) {
    const insert = db.prepare('INSERT INTO services (name, duration, price) VALUES (?, ?, ?)');
    for (const s of DEFAULT_SERVICES) insert.run(s.name, s.duration, s.price);
  }

  if (isEmpty('shops')) {
    const addShop = db.prepare('INSERT INTO shops (name, area, lat, lng) VALUES (?, ?, ?, ?)');
    const addBarber = db.prepare('INSERT INTO barbers (shop_id, name) VALUES (?, ?)');
    for (const shop of SHOPS) {
      const { lastInsertRowid } = addShop.run(shop.name, shop.area, shop.lat, shop.lng);
      for (const barber of shop.barbers) addBarber.run(lastInsertRowid, barber);
    }
  }

  return db;
}
