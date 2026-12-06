import {
  acceptWaitlistOffer,
  cancelBooking,
  getEvent,
  getCurrentUser,
  listMyBookings,
  listWaitlistOffers,
  pay
} from '../api.js';
import { clearSession, redirectToLogin } from '../session.js';
import { el, formatPriceCents } from '../ui.js';

const statusRoot = document.querySelector('#status');
const listRoot = document.querySelector('#ticket-list');
const offersRoot = document.querySelector('#waitlist-offers');
let countdownTimer;

async function loadTickets() {
  statusRoot.textContent = 'Loading your tickets...';
  try {
    const user = await getCurrentUser();
    if (user.role !== 'attendee') {
      statusRoot.textContent = 'This page is for attendee accounts.';
      return;
    }
    const [{ bookings }, { offers }] = await Promise.all([listMyBookings(), listWaitlistOffers()]);
    listRoot.replaceChildren();
    renderOffers(offers);
    if (bookings.length === 0) {
      statusRoot.textContent = 'You have no bookings yet.';
    } else {
      statusRoot.textContent = '';
    }

    for (const booking of bookings) {
      let event;
      try {
        event = await getEvent(booking.eventId);
      } catch {
        event = null;
      }
      const card = el('article', { className: 'event-card' }, [
        el('h2', {}, [event?.title ?? 'Event']),
        el('p', {}, [`Booking reference: ${booking.reference}`]),
        el('p', {}, [`${booking.quantity} ticket(s) - ${formatPriceCents(booking.totalCents)}`]),
        el('p', {}, [`Status: ${booking.status}`])
      ]);
      if (booking.status === 'paid' && booking.ticketToken) {
        card.append(
          el('p', { className: 'error' }, [
            'QR image is unavailable until public/js/qr.js is added. Use this signed code at staff check-in:'
          ]),
          el('pre', { className: 'ticket-code' }, [booking.ticketToken])
        );
      }
      if (booking.status === 'paid' && booking.canCancel === false) {
        card.append(el('p', {}, ['Cancellation is unavailable after the event has started.']));
      }
      if (booking.status === 'pending') {
        card.append(el('button', {
          type: 'button',
          className: 'secondary-button',
          onClick: async () => {
            statusRoot.textContent = 'Processing payment...';
            try {
              await pay(booking.reference);
              await loadTickets();
            } catch (error) {
              statusRoot.textContent = error.error?.message ?? 'Could not complete payment.';
            }
          }
        }, ['Pay now']));
      }
      if (booking.status === 'pending' || booking.status === 'paid') {
        card.append(el('button', {
          type: 'button',
          className: 'secondary-button',
          disabled: booking.canCancel === false,
          onClick: async () => {
            const refund = booking.refundPreviewCents ?? 0;
            const confirmation = booking.status === 'paid'
              ? `Cancel this booking? Your refund will be ${formatPriceCents(refund)}.`
              : 'Cancel this unpaid booking? No refund will be issued.';
            if (!window.confirm(confirmation)) return;
            statusRoot.textContent = 'Cancelling booking...';
            try {
              const cancelled = await cancelBooking(booking.reference);
              statusRoot.textContent = `Booking cancelled. Refund: ${formatPriceCents(cancelled.refundCents ?? 0)}.`;
              await loadTickets();
            } catch (error) {
              statusRoot.textContent = error.error?.message ?? 'Could not cancel booking.';
            }
          }
        }, ['Cancel booking']));
      }
      listRoot.append(card);
    }
  } catch (error) {
    if (error.error?.code === 'UNAUTHENTICATED') {
      clearSession();
      redirectToLogin();
      return;
    }
    statusRoot.textContent = error.error?.message ?? 'Could not load your tickets.';
  }
}

function renderOffers(offers) {
  clearInterval(countdownTimer);
  offersRoot.replaceChildren();
  if (offers.length === 0) {
    offersRoot.append(el('p', {}, ['No active waitlist offers.']));
    return;
  }
  const countdowns = [];
  for (const offer of offers) {
    const countdown = el('p', { className: 'countdown', 'aria-live': 'polite' });
    countdowns.push({ offer, countdown });
    const acceptButton = el('button', {
      type: 'button',
      className: 'primary-button',
      onClick: async () => {
        acceptButton.disabled = true;
        statusRoot.textContent = 'Accepting waitlist offer...';
        try {
          const booking = await acceptWaitlistOffer(offer.id);
          statusRoot.textContent = `Offer accepted. Booking ${booking.reference} is ready for payment.`;
          await loadTickets();
        } catch (error) {
          statusRoot.textContent = error.error?.message ?? 'Could not accept this offer.';
          acceptButton.disabled = false;
        }
      }
    }, ['Accept offer']);
    const card = el('article', { className: 'event-card' }, [
      el('h2', {}, [offer.eventTitle]),
      el('p', {}, [`${offer.tierName} - ${offer.quantity} ticket(s)`]),
      countdown,
      acceptButton
    ]);
    offersRoot.append(card);
  }
  countdownTimer = setInterval(() => {
    for (const { offer, countdown } of countdowns) {
      const seconds = Math.max(0, Math.ceil((offer.offerExpiresAt - Date.now()) / 1000));
      countdown.textContent = seconds === 0
        ? 'This offer has expired.'
        : `Offer expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.`;
    }
  }, 1000);
  for (const { offer, countdown } of countdowns) {
    const seconds = Math.max(0, Math.ceil((offer.offerExpiresAt - Date.now()) / 1000));
    countdown.textContent = seconds === 0
      ? 'This offer has expired.'
      : `Offer expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.`;
  }
}

loadTickets();
