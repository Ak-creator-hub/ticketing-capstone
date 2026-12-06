import { createServer } from 'node:http';
import { realpath, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { DomainError } from '../domain/errors.js';
import { createMemoryRepository } from '../repositories/memory.js';
import { createBookingService } from '../services/bookingService.js';
import { createEventService } from '../services/eventService.js';
import { createAuthService } from '../services/authService.js';
import { charge, refund } from '../lib/mockPaymentGateway.js';
import { systemClock } from '../lib/clock.js';
import { createSeatService } from '../services/seatService.js';
import { createWaitlistService } from '../services/waitlistService.js';
import { createMaintenanceJob } from '../jobs/maintenance.js';
import { requireRole, requireUser } from './guards.js';
import { registerAuthRoutes } from '../routes/auth.js';
import { Router } from './router.js';
import { createCheckinService } from '../services/checkinService.js';
import { createRateLimiter } from '../lib/rateLimit.js';
import { applySecurityHeaders } from './securityHeaders.js';

const MAX_JSON_BYTES = 1_048_576;
const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8']
]);

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

function sendError(response, status, code, message) {
  sendJson(response, status, { error: { code, message } });
}

function errorDetails(error) {
  if (error instanceof HttpError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (error instanceof DomainError) {
    const statusByCode = {
      NOT_FOUND: 404,
      FORBIDDEN: 403,
      UNAUTHENTICATED: 401,
      EMAIL_TAKEN: 409,
      PAYMENT_DECLINED: 402,
      INVALID_TRANSITION: 409,
      INVALID_STATE: 409,
      SOLD_OUT: 409,
      NOT_SOLD_OUT: 409,
      ALREADY_ON_WAITLIST: 409,
      OFFER_EXPIRED: 409,
      BOOKING_EXPIRED: 409,
      EVENT_STARTED: 409,
      REFUND_FAILED: 502,
      DUPLICATE_SCAN: 409,
      RATE_LIMITED: 429
    };
    const status = statusByCode[error.code] ?? 400;
    return { status, code: error.code, message: error.message };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' };
}

function jsonResponse(status, body) {
  return { httpStatus: status, body };
}

function registerApiRoutes(router, repository, paymentGateway, clock, {
  ticketTokenSecret,
  loginLimiter,
  checkinLimiter
}) {
  const eventService = createEventService(repository);
  const waitlistService = createWaitlistService(repository, { clock });
  const seatService = createSeatService(repository, waitlistService, { clock });
  const bookingService = createBookingService(repository, paymentGateway, {
    clock,
    seatService,
    ticketTokenSecret
  });
  const maintenanceJob = createMaintenanceJob(repository, { clock, seatService, waitlistService });
  registerAuthRoutes(router, createAuthService(repository), {
    beforeLogin: (request) => {
      if (!loginLimiter.allow(request.socket.remoteAddress ?? 'unknown')) {
        throw new DomainError('RATE_LIMITED', 'Too many login attempts. Try again later.');
      }
    }
  });
  const checkinService = createCheckinService(repository, { clock, ticketTokenSecret });

  router.add('POST', '/api/events', async ({ request, body }) =>
    jsonResponse(201, await eventService.createEvent(requireRole(requireUser(request), 'organizer').id, body))
  );
  router.add('POST', '/api/events/:id/tiers', async ({ request, params, body }) =>
    jsonResponse(201, await eventService.addTier(requireRole(requireUser(request), 'organizer').id, params.id, body))
  );
  router.add('POST', '/api/events/:id/publish', async ({ request, params }) =>
    jsonResponse(200, await eventService.publishEvent(requireRole(requireUser(request), 'organizer').id, params.id))
  );
  router.add('GET', '/api/organizer/events', async ({ request }) =>
    jsonResponse(200, { events: await eventService.listOrganizerEvents(requireRole(requireUser(request), 'organizer').id) })
  );
  router.add('GET', '/api/events/:id', async ({ params }) =>
    jsonResponse(200, await eventService.getPublicEvent(params.id))
  );
  router.add('GET', '/api/events', async ({ url }) => {
    const criteria = Object.fromEntries(url.searchParams.entries());
    const { sortBy = 'date', ...filters } = criteria;
    return jsonResponse(200, { events: await eventService.search({ ...filters, sortBy }) });
  });
  router.add('POST', '/api/bookings', async ({ request, body }) =>
    jsonResponse(201, await bookingService.createBooking(requireRole(requireUser(request), 'attendee').id, body))
  );
  router.add('GET', '/api/bookings', async ({ request }) =>
    jsonResponse(200, { bookings: await bookingService.listBookings(requireRole(requireUser(request), 'attendee').id) })
  );
  router.add('GET', '/api/bookings/:reference', async ({ request, params }) =>
    jsonResponse(200, await bookingService.getBooking(
      params.reference,
      requireRole(requireUser(request), 'attendee').id
    ))
  );
  router.add('POST', '/api/bookings/:reference/pay', async ({ request, params, body }) => {
    if (body !== undefined && (body === null || typeof body !== 'object' || Array.isArray(body))) {
      throw new DomainError('VALIDATION', 'Payment request must be an object.');
    }
    const shouldDecline = body === undefined || body.decline === undefined ? false : body.decline;
    return jsonResponse(200, await bookingService.pay(
      params.reference,
      requireRole(requireUser(request), 'attendee').id,
      shouldDecline
    ));
  });
  router.add('POST', '/api/bookings/:reference/cancel', async ({ request, params }) =>
    jsonResponse(200, await bookingService.cancel(
      params.reference,
      requireRole(requireUser(request), 'attendee').id
    ))
  );
  router.add('POST', '/api/waitlist', async ({ request, body }) =>
    jsonResponse(201, await waitlistService.join(requireRole(requireUser(request), 'attendee').id, body))
  );
  router.add('GET', '/api/waitlist/offers', async ({ request }) =>
    jsonResponse(200, { offers: await waitlistService.listOffers(requireRole(requireUser(request), 'attendee').id) })
  );
  router.add('POST', '/api/waitlist/:offerId/accept', async ({ request, params }) =>
    jsonResponse(201, await waitlistService.accept(
      requireRole(requireUser(request), 'attendee').id,
      params.offerId
    ))
  );
  router.add('POST', '/api/checkin', async ({ request, body }) => {
    if (!checkinLimiter.allow(request.socket.remoteAddress ?? 'unknown')) {
      throw new DomainError('RATE_LIMITED', 'Too many check-in attempts. Try again later.');
    }
    requireRole(requireUser(request), 'staff');
    return jsonResponse(200, await checkinService.checkIn(body));
  });
  return maintenanceJob;
}

async function readJsonBody(request) {
  if (!request.headers['content-type']?.toLowerCase().includes('application/json')) {
    return undefined;
  }

  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_JSON_BYTES) {
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
    }
    chunks.push(chunk);
  }
  if (length === 0) return undefined;

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'BAD_JSON', 'Request body must contain valid JSON.');
  }
}

function isWithinDirectory(directory, filePath) {
  const relativePath = path.relative(directory, filePath);
  return relativePath === '' || (!relativePath.startsWith(`..${path.sep}`) && relativePath !== '..' && !path.isAbsolute(relativePath));
}

async function serveStatic(request, response, pathname, publicDirectory) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    throw new HttpError(400, 'BAD_PATH', 'Request path is invalid.');
  }
  if (decodedPath.includes('\0')) {
    throw new HttpError(400, 'BAD_PATH', 'Request path is invalid.');
  }

  try {
    const root = await realpath(publicDirectory);
    const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^[/\\]+/, '');
    const candidate = path.resolve(root, relativePath);
    if (!isWithinDirectory(root, candidate)) {
      throw new HttpError(404, 'NOT_FOUND', 'Resource not found.');
    }

    const filePath = await realpath(candidate);
    if (!isWithinDirectory(root, filePath) || !(await stat(filePath)).isFile()) {
      throw new HttpError(404, 'NOT_FOUND', 'Resource not found.');
    }
    const contents = await readFile(filePath);
    response.writeHead(200, {
      'content-type': contentTypes.get(path.extname(filePath).toLowerCase()) ?? 'application/octet-stream',
      'content-length': contents.length
    });
    response.end(request.method === 'HEAD' ? undefined : contents);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      throw new HttpError(404, 'NOT_FOUND', 'Resource not found.');
    }
    if (error.code === 'EACCES' || error.code === 'EPERM') {
      throw new HttpError(403, 'FORBIDDEN', 'Resource cannot be accessed.');
    }
    throw error;
  }
}

export function createApp({
  publicDir = path.resolve('public'),
  router = new Router(),
  repository = createMemoryRepository(),
  paymentGateway = { charge, refund },
  clock = systemClock,
  ticketTokenSecret = process.env.TICKET_TOKEN_SECRET
} = {}) {
  const maintenanceJob = registerApiRoutes(router, repository, paymentGateway, clock, {
    ticketTokenSecret,
    loginLimiter: createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 }),
    checkinLimiter: createRateLimiter({ limit: 30, windowMs: 60 * 1000 })
  });

  if (!router.match('GET', '/health')) {
    router.add('GET', '/health', () => ({ status: 'ok' }));
  }

  const server = createServer(async (request, response) => {
    applySecurityHeaders(response);
    try {
      const url = new URL(request.url, 'http://localhost');
      const body = await readJsonBody(request);
      const route = router.match(request.method, url.pathname);
      if (route) {
        const result = await route.handler({ request, params: route.params, body, url });
        if (result !== null && typeof result === 'object' && Number.isInteger(result.httpStatus) && 'body' in result) {
          sendJson(response, result.httpStatus, result.body);
        } else {
          sendJson(response, 200, result);
        }
        return;
      }
      if (url.pathname === '/health' || url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        sendError(response, 404, 'NOT_FOUND', 'Route not found.');
        return;
      }
      if (request.method === 'GET' || request.method === 'HEAD') {
        await serveStatic(request, response, url.pathname, path.resolve(publicDir));
        return;
      }
      sendError(response, 404, 'NOT_FOUND', 'Route not found.');
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      const details = errorDetails(error);
      sendError(response, details.status, details.code, details.message);
    }
  });
  server.runMaintenance = () => maintenanceJob.run();
  return server;
}