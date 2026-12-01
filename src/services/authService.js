import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signToken } from '../lib/token.js';

const ROLES = new Set(['attendee', 'organizer', 'staff']);
const INVALID_CREDENTIALS = 'Email or password is incorrect.';

function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new DomainError('VALIDATION', 'Email must be a valid email address.');
  }
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError('VALIDATION', 'Email must be a valid email address.');
  }
  return email;
}

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

export function createAuthService(repository) {
  return {
    async signup(details) {
      if (details === null || typeof details !== 'object' || Array.isArray(details)) {
        throw new DomainError('VALIDATION', 'Signup details must be an object.');
      }
      const email = normalizeEmail(details.email);
      if (typeof details.password !== 'string' || details.password.length < 8) {
        throw new DomainError('VALIDATION', 'Password must be at least 8 characters.');
      }
      const role = details.role ?? 'attendee';
      if (typeof role !== 'string' || !ROLES.has(role)) {
        throw new DomainError('VALIDATION', 'Role must be attendee, organizer or staff.');
      }
      if (await repository.findUserByEmail(email)) {
        throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists.');
      }

      const user = {
        id: newId(),
        email,
        passwordHash: await hashPassword(details.password),
        role
      };
      const savedUser = await repository.createUser(user);
      return {
        user: publicUser(savedUser),
        token: signToken(savedUser)
      };
    },

    async login(details) {
      if (details === null || typeof details !== 'object' || Array.isArray(details)) {
        throw new DomainError('VALIDATION', 'Login details must be an object.');
      }
      const email = normalizeEmail(details.email);
      if (typeof details.password !== 'string') {
        throw new DomainError('INVALID_CREDENTIALS', INVALID_CREDENTIALS);
      }
      const user = await repository.findUserByEmail(email);
      if (!user) {
        await hashPassword(details.password);
        throw new DomainError('INVALID_CREDENTIALS', INVALID_CREDENTIALS);
      }
      if (!(await verifyPassword(details.password, user.passwordHash))) {
        throw new DomainError('INVALID_CREDENTIALS', INVALID_CREDENTIALS);
      }
      return { user: publicUser(user), token: signToken(user) };
    },

    async getCurrentUser(userId) {
      const user = await repository.getUserById(userId);
      if (!user) throw new DomainError('UNAUTHENTICATED', 'The user account is no longer available.');
      return publicUser(user);
    }
  };
}
