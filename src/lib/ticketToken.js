import { createHmac, timingSafeEqual } from 'node:crypto';

function getSecret(secret = process.env.TICKET_TOKEN_SECRET) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
    throw new Error('TICKET_TOKEN_SECRET must be set to a secret of at least 32 bytes.');
  }
  if (secret === process.env.JWT_SECRET) {
    throw new Error('TICKET_TOKEN_SECRET must be different from JWT_SECRET.');
  }
  return secret;
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function sign(input, secret) {
  return createHmac('sha256', secret).update(input).digest();
}

export function signTicketToken(reference, {
  secret = process.env.TICKET_TOKEN_SECRET,
  now = Date.now()
} = {}) {
  if (typeof reference !== 'string' || reference.trim() === '') {
    throw new TypeError('A booking reference is required.');
  }
  if (!Number.isFinite(now) || now < 0) {
    throw new TypeError('Ticket token time must be a non-negative number.');
  }

  const signingSecret = getSecret(secret);
  const header = encodeJson({ alg: 'HS256', typ: 'TKT' });
  const payload = encodeJson({ reference, iat: Math.floor(now / 1000) });
  const input = `${header}.${payload}`;
  return `${input}.${sign(input, signingSecret).toString('base64url')}`;
}

export function verifyTicketToken(token, {
  secret = process.env.TICKET_TOKEN_SECRET
} = {}) {
  const signingSecret = getSecret(secret);
  if (typeof token !== 'string' || token.length > 4096) {
    throw new Error('Invalid ticket token.');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error('Invalid ticket token.');
  }

  let header;
  let payload;
  let suppliedSignature;
  try {
    const headerBytes = Buffer.from(parts[0], 'base64url');
    const payloadBytes = Buffer.from(parts[1], 'base64url');
    suppliedSignature = Buffer.from(parts[2], 'base64url');
    if (
      headerBytes.toString('base64url') !== parts[0] ||
      payloadBytes.toString('base64url') !== parts[1] ||
      suppliedSignature.toString('base64url') !== parts[2]
    ) {
      throw new Error('Invalid ticket token encoding.');
    }
    header = JSON.parse(headerBytes.toString('utf8'));
    payload = JSON.parse(payloadBytes.toString('utf8'));
  } catch {
    throw new Error('Invalid ticket token.');
  }

  if (!header || header.alg !== 'HS256' || header.typ !== 'TKT') {
    throw new Error('Invalid ticket token header.');
  }

  const expectedSignature = sign(`${parts[0]}.${parts[1]}`, signingSecret);
  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    throw new Error('Invalid ticket token signature.');
  }

  if (
    !payload ||
    Object.keys(payload).length !== 2 ||
    typeof payload.reference !== 'string' ||
    payload.reference.trim() === '' ||
    !Number.isSafeInteger(payload.iat) ||
    payload.iat < 0
  ) {
    throw new Error('Invalid ticket token payload.');
  }
  return payload;
}
