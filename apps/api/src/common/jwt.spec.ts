import { afterAll, describe, expect, it } from 'vitest';
import { getJwtSecret } from '../common/jwt';

describe('JWT configuration', () => {
  afterAll(() => {
    delete process.env.JWT_SECRET;
  });

  it('accepts a valid secret', () => {
    process.env.JWT_SECRET = 'a-valid-secret-value';
    expect(getJwtSecret()).toBe('a-valid-secret-value');
  });

  it('rejects a missing secret', () => {
    delete process.env.JWT_SECRET;
    expect(() => getJwtSecret()).toThrow('JWT_SECRET environment variable is required');
  });

  it('rejects an empty secret', () => {
    process.env.JWT_SECRET = '';
    expect(() => getJwtSecret()).toThrow('JWT_SECRET environment variable is required');
  });

  it('rejects a whitespace-only secret', () => {
    process.env.JWT_SECRET = '   ';
    expect(() => getJwtSecret()).toThrow('JWT_SECRET environment variable is required');
  });
});
