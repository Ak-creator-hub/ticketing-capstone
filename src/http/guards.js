import { DomainError } from '../domain/errors.js';
import { verifyToken } from '../lib/token.js';

export function requireUser(request) {
  const authorization = request.headers.authorization;
  const match = typeof authorization === 'string'
    ? /^Bearer ([^\s]+)$/i.exec(authorization)
    : null;
  if (!match) {
    throw new DomainError('UNAUTHENTICATED', 'A valid bearer token is required.');
  }

  try {
    const claims = verifyToken(match[1]);
    return { id: claims.sub, role: claims.role };
  } catch {
    throw new DomainError('UNAUTHENTICATED', 'A valid bearer token is required.');
  }
}

export function requireRole(user, ...roles) {
  if (!user || !roles.includes(user.role)) {
    throw new DomainError('FORBIDDEN', 'Your account does not have permission to do this.');
  }
  return user;
}
