import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createSqliteRepository } from '../src/repositories/sqlite.js';

describe('SQLite repository', () => {
  it('stores authentication accounts separately from passwords and reloads them', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'ticketing-auth-'));
    const databasePath = path.join(directory, 'ticketing.db');

    let repository;
    try {
      repository = createSqliteRepository(databasePath);
      const user = {
        id: 'auth-user',
        email: 'person@example.test',
        passwordHash: 'scrypt$salt$derived-key',
        role: 'attendee'
      };
      await repository.createUser(user);
      assert.deepEqual(await repository.findUserByEmail(user.email), user);
      repository.close();
      repository = null;
      repository = createSqliteRepository(databasePath);
      assert.deepEqual(await repository.getUserById(user.id), user);
    } finally {
      if (repository) repository.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('keeps events, tiers, and bookings after the database connection is reopened', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'ticketing-sqlite-'));
    const databasePath = path.join(directory, 'ticketing.db');

    let repository;
    try {
      repository = createSqliteRepository(databasePath);
      await repository.saveEvent({
        id: 'event-1',
        organizerId: 'organizer-1',
        title: 'Summer Sounds',
        city: 'Lagos',
        venue: 'City Hall',
        startsAt: '2027-06-15T17:00:00.000Z',
        status: 'published'
      });
      await repository.saveTier({
        id: 'tier-1',
        eventId: 'event-1',
        name: 'General',
        capacity: 2,
        priceCents: 2500,
        sold: 1
      });
      await repository.saveBooking({
        id: 'booking-1',
        reference: 'BK-TEST123',
        userId: 'attendee-1',
        eventId: 'event-1',
        tierId: 'tier-1',
        quantity: 1,
        totalCents: 2500,
        status: 'pending'
      });
      repository.close();
      repository = null;
      repository = createSqliteRepository(databasePath);

      assert.equal((await repository.getEvent('event-1')).title, 'Summer Sounds');
      assert.equal((await repository.getTier('tier-1')).sold, 1);
      assert.equal((await repository.getBookingByReference('BK-TEST123')).userId, 'attendee-1');
      assert.equal(await repository.hasBookingReference('BK-TEST123'), true);

      await assert.rejects(
        repository.saveTier({
          id: 'invalid-tier',
          eventId: 'event-1',
          name: 'Invalid',
          capacity: 1,
          priceCents: 100,
          sold: 2
        })
      );
    } finally {
      if (repository) repository.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
