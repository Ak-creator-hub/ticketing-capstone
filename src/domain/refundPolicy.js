import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'Refund amount must be a non-negative whole number of cents.');
  }

  const startTime = typeof startsAt === 'number' ? startsAt : new Date(startsAt).getTime();
  const currentTime = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(startTime) || !Number.isFinite(currentTime)) {
    throw new DomainError('VALIDATION', 'Refund dates must be valid.');
  }
  if (startTime <= currentTime) {
    throw new DomainError('EVENT_STARTED', 'A booking cannot be refunded after the event has started.');
  }

  const timeUntilStart = startTime - currentTime;
  if (timeUntilStart >= 7 * DAY_MS) return amountCents;
  if (timeUntilStart >= 2 * DAY_MS) return Math.floor(amountCents / 2);
  return 0;
}
