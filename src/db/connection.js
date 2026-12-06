import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultDatabasePath = fileURLToPath(new URL('../../data/ticketing.db', import.meta.url));
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function openDatabase(databasePath = process.env.DATABASE_PATH ?? defaultDatabasePath) {
  const resolvedPath = databasePath === ':memory:' ? databasePath : path.resolve(databasePath);
  if (resolvedPath !== ':memory:') {
    mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const database = new DatabaseSync(resolvedPath);
  database.exec('PRAGMA foreign_keys = ON');
  database.exec(schema);
  const userColumns = new Set(database.prepare('PRAGMA table_info(users)').all().map((column) => column.name));
  if (!userColumns.has('email')) database.exec('ALTER TABLE users ADD COLUMN email TEXT');
  if (!userColumns.has('password_hash')) database.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  if (!userColumns.has('role')) database.exec('ALTER TABLE users ADD COLUMN role TEXT');
  database.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email) WHERE email IS NOT NULL');
  const bookingColumns = new Set(database.prepare('PRAGMA table_info(bookings)').all().map((column) => column.name));
  if (!bookingColumns.has('created_at')) database.exec('ALTER TABLE bookings ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0');
  if (!bookingColumns.has('hold_expires_at')) {
    database.exec('ALTER TABLE bookings ADD COLUMN hold_expires_at INTEGER NOT NULL DEFAULT 9223372036854775807');
  }
  if (!bookingColumns.has('expired_at')) database.exec('ALTER TABLE bookings ADD COLUMN expired_at INTEGER');
  if (!bookingColumns.has('refund_cents')) database.exec('ALTER TABLE bookings ADD COLUMN refund_cents INTEGER');
  if (!bookingColumns.has('refund_claimed')) {
    database.exec('ALTER TABLE bookings ADD COLUMN refund_claimed INTEGER NOT NULL DEFAULT 0');
  }
  if (!bookingColumns.has('checked_in_at')) database.exec('ALTER TABLE bookings ADD COLUMN checked_in_at INTEGER');
  return database;
}
