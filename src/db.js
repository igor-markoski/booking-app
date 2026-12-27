import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SERVICES } from './config.js';

export function openDatabase(file) {
  const db = new DatabaseSync(file);

  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      duration INTEGER NOT NULL,
      price INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY,
      service_id INTEGER NOT NULL REFERENCES services(id),
      date TEXT NOT NULL,
      start_min INTEGER NOT NULL,
      end_min INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS bookings_by_date ON bookings(date);

    CREATE TABLE IF NOT EXISTS days_off (date TEXT PRIMARY KEY);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
  `);

  const { total } = db.prepare('SELECT COUNT(*) AS total FROM services').get();
  if (total === 0) {
    const insert = db.prepare('INSERT INTO services (name, duration, price) VALUES (?, ?, ?)');
    for (const s of DEFAULT_SERVICES) insert.run(s.name, s.duration, s.price);
  }

  return db;
}
