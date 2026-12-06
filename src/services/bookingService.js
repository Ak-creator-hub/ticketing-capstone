import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { assertTransition } from '../domain/bookingStateMachine.js';
import { calculateRefund } from '../domain/refundPolicy.js';
import { systemClock } from '../lib/clock.js';
import { signTicketToken } from '../lib/ticketToken.js';
import { BOOKING_HOLD_MS, createSeatService } from './seatService.js';
import { createWaitlistService } from './waitlistService.js';

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError('VALIDATION', `${label} must be a non-empty string.`);
  }
  return value.trim();
}

function requireBookingOwner(booking, userId) {
  if (booking.userId !== userId) {
    throw new DomainError('NOT_FOUND', 'Booking was not found.');
  }
}

export function createBookingService(repository, paymentGateway, {
  clock = systemClock,
  seatService = createSeatService(repository, createWaitlistService(repository, { clock }), { clock }),
  holdDurationMs = BOOKING_HOLD_MS,
  ticketTokenSecret = process.env.TICKET_TOKEN_SECRET
} = {}) {
  return {
    async createBooking(userId, details) {
      requireNonEmptyString(userId, 'User ID');
      if (details === null || typeof details !== 'object' || Array.isArray(details)) {
        throw new DomainError('VALIDATION', 'Booking request must be an object.');
      }
      const eventId = requireNonEmptyString(details.eventId, 'Event ID');
      const tierId = requireNonEmptyString(details.tierId, 'Ticket tier ID');
      if (!Number.isSafeInteger(details.quantity) || details.quantity < 1 || details.quantity > 10) {
        throw new DomainError('VALIDATION', 'A booking must contain between 1 and 10 tickets.');
      }

      const event = await repository.getEvent(eventId);
      if (!event) throw new DomainError('NOT_FOUND', `Event "${eventId}" was not found.`);
      if (event.status !== 'published') {
        throw new DomainError('INVALID_STATE', 'Tickets can only be booked for a published event.');
      }
      const tier = await repository.getTier(tierId);
      if (!tier || tier.eventId !== eventId) {
        throw new DomainError('NOT_FOUND', `Ticket tier "${tierId}" was not found.`);
      }
      const totalCents = tier.priceCents * details.quantity;
      if (!Number.isSafeInteger(totalCents)) {
        throw new DomainError('VALIDATION', 'Booking total must fit in a safe whole number of cents.');
      }

      let reference;
      do {
        reference = newReference();
      } while (await repository.hasBookingReference(reference));

      const now = clock.now();
      const booking = {
        id: newId(),
        reference,
        userId,
        eventId,
        tierId,
        quantity: details.quantity,
        totalCents,
        status: 'pending',
        createdAt: now,
        holdExpiresAt: now + holdDurationMs
      };
      const reserved = await repository.reserveTierSeats(tier.id, details.quantity);
      if (!reserved) {
        throw new DomainError('SOLD_OUT', 'The requested tickets are no longer available.');
      }
      return repository.saveBooking(booking);
    },

    async pay(reference, userId, shouldDecline = false) {
      requireNonEmptyString(reference, 'Booking reference');
      requireNonEmptyString(userId, 'User ID');
      if (typeof shouldDecline !== 'boolean') {
        throw new DomainError('VALIDATION', 'decline must be a boolean.');
      }

      const booking = await repository.getBookingByReference(reference);
      if (!booking) throw new DomainError('NOT_FOUND', `Booking "${reference}" was not found.`);
      requireBookingOwner(booking, userId);
      if (booking.expiredAt !== null && booking.expiredAt !== undefined) {
        throw new DomainError('BOOKING_EXPIRED', 'This booking hold has expired.');
      }
      if (booking.status === 'pending' && booking.holdExpiresAt <= clock.now()) {
        await seatService.releaseBooking(reference, 'pending', 'cancelled', { expired: true });
        throw new DomainError('BOOKING_EXPIRED', 'This booking hold has expired.');
      }
      assertTransition(booking.status, 'paid');

      const payment = await paymentGateway.charge({ decline: shouldDecline });
      if (!payment.success) {
        throw new DomainError('PAYMENT_DECLINED', 'The mock payment was declined.');
      }
      booking.status = 'paid';
      return repository.saveBooking(booking);
    },

    async getBooking(reference, userId) {
      requireNonEmptyString(reference, 'Booking reference');
      requireNonEmptyString(userId, 'User ID');
      const booking = await repository.getBookingByReference(reference);
      if (!booking) throw new DomainError('NOT_FOUND', `Booking "${reference}" was not found.`);
      requireBookingOwner(booking, userId);
      return booking;
    },

    async listBookings(userId) {
      requireNonEmptyString(userId, 'User ID');
      const bookings = await repository.listBookingsByUser(userId);
      const withRefundPreviews = [];
      for (const booking of bookings) {
        const ticketToken = booking.status === 'paid'
          ? signTicketToken(booking.reference, { secret: ticketTokenSecret, now: clock.now() })
          : undefined;
        if (booking.status !== 'paid') {
          withRefundPreviews.push({ ...booking, refundPreviewCents: 0 });
          continue;
        }
        const event = await repository.getEvent(booking.eventId);
        try {
          withRefundPreviews.push({
            ...booking,
            ticketToken,
            refundPreviewCents: calculateRefund({
              amountCents: booking.totalCents,
              startsAt: event.startsAt,
              now: clock.now()
            })
          });
        } catch (error) {
          if (error.code !== 'EVENT_STARTED') throw error;
          withRefundPreviews.push({
            ...booking,
            ticketToken,
            refundPreviewCents: 0,
            canCancel: false
          });
        }
      }
      return withRefundPreviews;
    },

    async cancel(reference, userId) {
      requireNonEmptyString(reference, 'Booking reference');
      requireNonEmptyString(userId, 'User ID');
      const booking = await repository.getBookingByReference(reference);
      if (!booking) throw new DomainError('NOT_FOUND', `Booking "${reference}" was not found.`);
      requireBookingOwner(booking, userId);
      if (booking.status === 'pending') {
        assertTransition(booking.status, 'cancelled');
        const cancelled = await seatService.releaseBooking(reference, 'pending', 'cancelled');
        if (!cancelled) {
          throw new DomainError('INVALID_TRANSITION', 'Booking has already changed state.');
        }
        return cancelled;
      }

      assertTransition(booking.status, 'refunded');
      const event = await repository.getEvent(booking.eventId);
      if (!event) throw new DomainError('NOT_FOUND', `Event "${booking.eventId}" was not found.`);
      const refundCents = calculateRefund({
        amountCents: booking.totalCents,
        startsAt: event.startsAt,
        now: clock.now()
      });
      const claimed = await repository.claimBookingRefund(reference, refundCents);
      if (!claimed) {
        throw new DomainError('INVALID_TRANSITION', 'Booking has already changed state.');
      }

      let refund;
      try {
        if (typeof paymentGateway.refund !== 'function') {
          throw new TypeError('Payment gateway does not support refunds.');
        }
        refund = await paymentGateway.refund({ amountCents: refundCents });
      } catch (error) {
        await repository.releaseBookingRefundClaim(reference);
        throw error;
      }
      if (!refund.success) {
        await repository.releaseBookingRefundClaim(reference);
        throw new DomainError('REFUND_FAILED', 'The mock refund could not be completed.');
      }

      const refunded = await seatService.releaseBooking(
        reference,
        'paid',
        'refunded',
        { refundCents }
      );
      if (!refunded) {
        throw new DomainError('INVALID_STATE', 'Refund completed but booking seats were not released.');
      }
      return refunded;
    }
  };
}
