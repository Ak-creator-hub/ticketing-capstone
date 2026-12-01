import { createHmac, timingSafeEqual } from 'node:crypto';

const TOKEN_LIFETIME_SECONDS = 60 * 60;

function getSecret(secret = process.env.JWT_SECRET) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
    throw new Error('JWT_SECRET must be set to a secret of at least 32 bytes.');
  }
  return secret;
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signature(input, secret) {
  return createHmac('sha256', secret).update(input).digest();
}

export function signToken(user, {
  secret = process.env.JWT_SECRET,
  expiresInSeconds = TOKEN_LIFETIME_SECONDS,
  now = Date.now()
} = {}) {
  const signingSecret = getSecret(secret);
  if (!Number.isSafeInteger(expiresInSeconds) || expiresInSeconds < 1) {
    throw new TypeError('Token lifetime must be a positive whole number of seconds.');
  }
  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson({
    sub: user.id,
    role: user.role,
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + expiresInSeconds
  });
  const input = `${header}.${payload}`;
  return `${input}.${signature(input, signingSecret).toString('base64url')}`;
}

export function verifyToken(token, {
  secret = process.env.JWT_SECRET,
  now = Date.now()
} = {}) {
  const signingSecret = getSecret(secret);
  if (typeof token !== 'string') throw new Error('Invalid token.');

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw new Error('Invalid token.');
  }

  let header;
  let payload;
  let suppliedSignature;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    suppliedSignature = Buffer.from(parts[2], 'base64url');
  } catch {
    throw new Error('Invalid token.');
  }
  if (!header || header.alg !== 'HS256') throw new Error('Invalid token algorithm.');

  const expectedSignature = signature(`${parts[0]}.${parts[1]}`, signingSecret);
  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    throw new Error('Invalid token signature.');
  }
  if (
    !payload ||
    typeof payload.sub !== 'string' ||
    typeof payload.role !== 'string' ||
    !Number.isSafeInteger(payload.exp) ||
    payload.exp <= Math.floor(now / 1000)
  ) {
    throw new Error('Invalid or expired token.');
  }
  return payload;
}
