const TOKEN_KEY = 'ticketing.token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function saveToken(token) {
  if (typeof token !== 'string' || token.length === 0) {
    throw new TypeError('A valid session token is required.');
  }
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
}

export function redirectToLogin() {
  const returnTo = `${window.location.pathname}${window.location.search}`;
  window.location.assign(`/login.html?returnTo=${encodeURIComponent(returnTo)}`);
}
