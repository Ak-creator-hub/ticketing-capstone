import { requireUser } from '../http/guards.js';

function jsonResponse(status, body) {
  return { httpStatus: status, body };
}

export function registerAuthRoutes(router, authService, { beforeLogin = () => {} } = {}) {
  router.add('POST', '/api/auth/signup', async ({ body }) =>
    jsonResponse(201, await authService.signup(body))
  );
  router.add('POST', '/api/auth/login', async ({ request, body }) => {
    beforeLogin(request);
    return jsonResponse(200, await authService.login(body));
  });
  router.add('GET', '/api/auth/me', async ({ request }) =>
    jsonResponse(200, await authService.getCurrentUser(requireUser(request).id))
  );
}
