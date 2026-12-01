import { el, formatPriceCents } from '../ui.js';
import { getEvent, createBooking, pay } from '../api.js';

const statusRoot = document.querySelector('#status');
const detailsRoot = document.querySelector('#event-details');
const bookingSection = document.querySelector('#booking-section');
const paymentForm = document.querySelector('#payment-form');
const paymentError = document.querySelector('#payment-error');
const paymentSuccess = document.querySelector('#payment-success');
const countdownRoot = document.querySelector('#hold-countdown');
const payButton = document.querySelector('#pay-button');

const eventId = new URLSearchParams(window.location.search).get('id');
let currentEvent;
let currentBooking;
let countdownTimer;

function labelControl(id, text, control) {
  return el('div', { className: 'field' }, [
    el('label', { for: id }, [text]),
    control
  ]);
}

async function renderEvent() {
  if (!eventId) {
    statusRoot.textContent = 'No event was selected.';
    return;
  }

  statusRoot.textContent = 'Loading event...';
  currentEvent = await getEvent(eventId).catch((error) => {
    statusRoot.textContent = error.error?.message ?? 'Could not load event.';
    return null;
  });
  if (!currentEvent) return;

  statusRoot.textContent = '';
  const date = new Date(currentEvent.startsAt).toLocaleString('en-NG', {
    dateStyle: 'full',
    timeStyle: 'short'
  });
  detailsRoot.replaceChildren(
    el('p', { className: 'eyebrow' }, [currentEvent.city]),
    el('h1', {}, [currentEvent.title]),
    el('p', {}, [`${currentEvent.venue} - ${date}`])
  );

  const tierSelect = el('select', { id: 'tier', name: 'tierId' });
  for (const tier of currentEvent.tiers) {
    const seatsLeft = tier.capacity - tier.sold;
    tierSelect.append(el('option', {
      value: tier.id,
      disabled: seatsLeft <= 0
    }, [`${tier.name} - ${formatPriceCents(tier.priceCents)}${seatsLeft <= 0 ? ' - Sold out' : ` - ${seatsLeft} left`}`]));
  }

  const quantityInput = el('input', {
    id: 'quantity',
    name: 'quantity',
    type: 'number',
    min: '1',
    max: '10',
    value: '1'
  });

  function updateQuantityLimit() {
    const tier = currentEvent.tiers.find((item) => item.id === tierSelect.value);
    const seatsLeft = tier ? tier.capacity - tier.sold : 0;
    const maximum = Math.min(10, seatsLeft);
    quantityInput.max = String(maximum);
    if (Number(quantityInput.value) > maximum) quantityInput.value = String(maximum);
  }

  tierSelect.addEventListener('change', updateQuantityLimit);
  updateQuantityLimit();

  const tierCards = currentEvent.tiers.map((tier) => {
    const seatsLeft = tier.capacity - tier.sold;
    return el('article', { className: `tier-card${seatsLeft <= 0 ? ' sold-out' : ''}` }, [
      el('h2', {}, [tier.name]),
      el('p', { className: 'tier-price' }, [formatPriceCents(tier.priceCents)]),
      el('p', {}, [seatsLeft <= 0 ? 'Sold out' : `${seatsLeft} seats left`]),
      el('button', {
        type: 'button',
        className: 'secondary-button',
        disabled: seatsLeft <= 0,
        onClick: () => {
          tierSelect.value = tier.id;
          updateQuantityLimit();
          document.querySelector('#booking-form').scrollIntoView({ behavior: 'smooth' });
        }
      }, [seatsLeft <= 0 ? 'Sold out' : `Choose ${tier.name}`])
    ]);
  });

  const bookingForm = el('form', { id: 'booking-form', className: 'panel' });
  bookingForm.append(
    el('h2', {}, ['Choose tickets']),
    labelControl('tier', 'Ticket tier', tierSelect),
    labelControl('quantity', 'Quantity', quantityInput),
    el('button', { type: 'submit', className: 'primary-button' }, ['Reserve tickets'])
  );
  bookingForm.addEventListener('submit', handleBooking);

  detailsRoot.append(
    el('section', { className: 'tier-grid', 'aria-label': 'Ticket tiers' }, tierCards),
    bookingForm
  );
}

async function handleBooking(event) {
  event.preventDefault();
  const tierId = document.querySelector('#tier').value;
  const quantity = Number(document.querySelector('#quantity').value);
  const tier = currentEvent.tiers.find((item) => item.id === tierId);
  const maximum = Math.min(10, tier.capacity - tier.sold);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maximum) {
    statusRoot.textContent = `Quantity must be between 1 and ${maximum}.`;
    return;
  }

  statusRoot.textContent = 'Reserving tickets...';
  currentBooking = await createBooking({
    eventId: currentEvent.id,
    tierId,
    quantity
  }).catch((error) => {
    statusRoot.textContent = error.error?.message ?? 'Could not reserve tickets.';
    return null;
  });
  if (!currentBooking) return;

  statusRoot.textContent = '';
  const tierName = tier.name;
  document.querySelector('#booking-summary').textContent =
    `${quantity} x ${tierName} - ${formatPriceCents(currentBooking.totalCents)}`;
  bookingSection.hidden = false;
  paymentError.textContent = '';
  paymentSuccess.textContent = '';
  startCountdown(currentBooking.heldUntil);
  bookingSection.scrollIntoView({ behavior: 'smooth' });
}

function startCountdown(heldUntil) {
  clearInterval(countdownTimer);
  function update() {
    const remaining = Math.max(0, heldUntil - Date.now());
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    countdownRoot.textContent = `Seats held for ${minutes}:${String(seconds).padStart(2, '0')}`;
    if (remaining === 0) {
      clearInterval(countdownTimer);
      payButton.disabled = true;
      paymentError.textContent = 'The seat hold has expired.';
    }
  }
  update();
  countdownTimer = setInterval(update, 1000);
}

paymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentBooking) return;
  paymentError.textContent = '';
  paymentSuccess.textContent = '';
  payButton.disabled = true;

  const declined = document.querySelector('#decline-card').checked;
  const result = await pay(currentBooking.reference, { decline: declined }).catch((error) => {
    paymentError.textContent = error.error?.message ?? 'Payment could not be completed.';
    payButton.disabled = false;
    return null;
  });
  if (!result) return;

  clearInterval(countdownTimer);
  countdownRoot.textContent = 'Payment complete';
  paymentSuccess.textContent = `Booking confirmed. Reference: ${result.reference}`;
  payButton.disabled = true;
});

renderEvent();
