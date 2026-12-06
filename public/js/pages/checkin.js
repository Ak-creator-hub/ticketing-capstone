import { checkInTicket, getCurrentUser } from '../api.js';
import { clearSession, redirectToLogin } from '../session.js';

const form = document.querySelector('#checkin-form');
const statusRoot = document.querySelector('#status');
const submitButton = form.querySelector('button[type="submit"]');

async function initialize() {
  statusRoot.textContent = 'Loading staff access...';
  try {
    const user = await getCurrentUser();
    if (user.role !== 'staff') {
      statusRoot.textContent = 'This page is for staff accounts.';
      form.hidden = true;
      return;
    }
    statusRoot.textContent = 'Enter the event ID and scan or paste a ticket code.';
  } catch (error) {
    if (error.error?.code === 'UNAUTHENTICATED') {
      clearSession();
      redirectToLogin();
      return;
    }
    statusRoot.textContent = error.error?.message ?? 'Could not verify staff access.';
    form.hidden = true;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  statusRoot.textContent = 'Checking ticket...';
  try {
    const result = await checkInTicket(
      form.elements.code.value.trim(),
      form.elements.eventId.value.trim()
    );
    statusRoot.textContent = `Ticket ${result.reference} admitted at ${new Date(result.checkedInAt).toLocaleString()}.`;
    form.elements.code.value = '';
    form.elements.code.focus();
  } catch (error) {
    statusRoot.textContent = error.error?.message ?? 'Could not check in this ticket.';
  } finally {
    submitButton.disabled = false;
  }
});

initialize();
