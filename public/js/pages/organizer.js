import {
  addTier,
  createEvent,
  getCurrentUser,
  listOrganizerEvents,
  publishEvent
} from '../api.js';
import { clearSession, redirectToLogin } from '../session.js';
import { el, formatPriceCents } from '../ui.js';

const statusRoot = document.querySelector('#status');
const eventsRoot = document.querySelector('#organizer-events');
const createForm = document.querySelector('#create-event-form');

function showError(error, fallback) {
  if (error.error?.code === 'UNAUTHENTICATED') {
    clearSession();
    redirectToLogin();
    return;
  }
  statusRoot.textContent = error.error?.message ?? fallback;
}

async function loadEvents() {
  statusRoot.textContent = 'Loading your events...';
  try {
    const user = await getCurrentUser();
    if (user.role !== 'organizer') {
      statusRoot.textContent = 'This page is for organizer accounts.';
      createForm.hidden = true;
      return;
    }
    const { events } = await listOrganizerEvents();
    eventsRoot.replaceChildren();
    statusRoot.textContent = events.length ? '' : 'You have not created any events yet.';
    for (const event of events) {
      const card = el('article', { className: 'event-card' }, [
        el('p', { className: 'eyebrow' }, [event.status]),
        el('h3', {}, [event.title]),
        el('p', {}, [`${event.city} - ${event.venue}`]),
        el('p', {}, [new Date(event.startsAt).toLocaleString('en-NG')])
      ]);
      for (const tier of event.tiers) {
        card.append(el('p', {}, [
          `${tier.name}: ${formatPriceCents(tier.priceCents)}, ${tier.capacity} seats`
        ]));
      }

      const tierForm = el('form', { className: 'tier-form' }, [
        el('h4', {}, ['Add ticket tier']),
        el('div', { className: 'field' }, [
          el('label', { for: `tier-name-${event.id}` }, ['Tier name']),
          el('input', { id: `tier-name-${event.id}`, name: 'name', required: true })
        ]),
        el('div', { className: 'field' }, [
          el('label', { for: `tier-price-${event.id}` }, ['Price (cents)']),
          el('input', { id: `tier-price-${event.id}`, name: 'priceCents', type: 'number', min: '0', step: '1', required: true })
        ]),
        el('div', { className: 'field' }, [
          el('label', { for: `tier-capacity-${event.id}` }, ['Capacity']),
          el('input', { id: `tier-capacity-${event.id}`, name: 'capacity', type: 'number', min: '1', step: '1', required: true })
        ]),
        el('button', { type: 'submit', className: 'secondary-button' }, ['Add tier'])
      ]);
      tierForm.addEventListener('submit', async (formEvent) => {
        formEvent.preventDefault();
        const values = Object.fromEntries(new FormData(tierForm).entries());
        statusRoot.textContent = 'Adding ticket tier...';
        try {
          await addTier(event.id, {
            name: values.name,
            priceCents: Number(values.priceCents),
            capacity: Number(values.capacity)
          });
          await loadEvents();
        } catch (error) {
          showError(error, 'Could not add ticket tier.');
        }
      });
      card.append(tierForm);

      if (event.status === 'draft') {
        card.append(el('button', {
          type: 'button',
          className: 'primary-button',
          disabled: event.tiers.length === 0,
          onClick: async () => {
            statusRoot.textContent = 'Publishing event...';
            try {
              await publishEvent(event.id);
              await loadEvents();
            } catch (error) {
              showError(error, 'Could not publish event.');
            }
          }
        }, ['Publish event']));
      } else {
        card.append(el('a', { href: `/event.html?id=${encodeURIComponent(event.id)}` }, ['View event']));
      }
      eventsRoot.append(card);
    }
  } catch (error) {
    showError(error, 'Could not load your events.');
  }
}

createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(createForm).entries());
  statusRoot.textContent = 'Creating event...';
  try {
    await createEvent({
      title: values.title,
      city: values.city,
      venue: values.venue,
      startsAt: new Date(values.startsAt).toISOString()
    });
    createForm.reset();
    await loadEvents();
  } catch (error) {
    showError(error, 'Could not create event.');
  }
});

loadEvents();
