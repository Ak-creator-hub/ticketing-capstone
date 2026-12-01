import { login, signup } from '../api.js';
import { saveToken } from '../session.js';

const statusRoot = document.querySelector('#auth-status');
const loginForm = document.querySelector('#login-form');
const signupForm = document.querySelector('#signup-form');
const returnTo = new URLSearchParams(window.location.search).get('returnTo');

function destination(role) {
  if (returnTo?.startsWith('/') && !returnTo.startsWith('//')) return returnTo;
  if (role === 'organizer') return '/organizer.html';
  if (role === 'attendee') return '/tickets.html';
  return '/index.html';
}

async function submitAuth(form, action) {
  statusRoot.textContent = 'Please wait...';
  for (const button of form.querySelectorAll('button')) button.disabled = true;
  const fields = Object.fromEntries(new FormData(form).entries());
  const result = await action(fields).catch((error) => {
    statusRoot.textContent = error.error?.message ?? 'Could not complete the request.';
    return null;
  });
  for (const button of form.querySelectorAll('button')) button.disabled = false;
  if (!result) return;
  saveToken(result.token);
  statusRoot.textContent = 'Signed in successfully.';
  window.location.assign(destination(result.user.role));
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitAuth(loginForm, login);
});

signupForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitAuth(signupForm, signup);
});
