import { openDatabase } from '../src/db/connection.js';

const database = openDatabase();

try {
  const addUser = database.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)');
  const addEvent = database.prepare(`
    INSERT OR IGNORE INTO events (id, organizer_id, title, city, venue, starts_at, status)
    VALUES (?, ?, ?, ?, ?, ?, 'published')
  `);
  const addTier = database.prepare(`
    INSERT OR IGNORE INTO ticket_tiers (id, event_id, name, capacity, price_cents, sold)
    VALUES (?, ?, ?, ?, ?, 0)
  `);

  addUser.run('seed-organizer');
  addEvent.run(
    'seed-summer-sounds',
    'seed-organizer',
    'Summer Sounds',
    'Lagos',
    'City Hall',
    '2027-06-15T17:00:00.000Z'
  );
  addTier.run('seed-summer-general', 'seed-summer-sounds', 'General admission', 100, 2500);

  addEvent.run(
    'seed-lagos-jazz',
    'seed-organizer',
    'Lagos Jazz Night',
    'Lagos',
    'Freedom Park',
    '2027-08-20T18:00:00.000Z'
  );
  addTier.run('seed-jazz-general', 'seed-lagos-jazz', 'General admission', 80, 4000);

  console.log('Seed data is ready in the SQLite database.');
} finally {
  database.close();
}
