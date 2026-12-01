import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, verifyPassword } from '../src/lib/password.js';

describe('password hashing', () => {
  it('uses a fresh salt and verifies only the matching password', async () => {
    const firstHash = await hashPassword('a-secure-password');
    const secondHash = await hashPassword('a-secure-password');
    assert.notEqual(firstHash, secondHash);
    assert.equal(await verifyPassword('a-secure-password', firstHash), true);
    assert.equal(await verifyPassword('a-different-password', firstHash), false);
    assert.equal(await verifyPassword('a-secure-password', 'invalid'), false);
  });
});
