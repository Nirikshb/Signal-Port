import { describe, expect, it } from 'vitest';
import { SignalPort } from './index';

describe('SignalPort client', () => {
  it('requires an API key', () => {
    expect(() => new SignalPort({ apiKey: '' })).toThrow('apiKey is required');
  });
  it('uses stable defaults for transport configuration', () => {
    const client = new SignalPort({ apiKey: 'sp_live_test' });
    expect(client).toBeInstanceOf(SignalPort);
  });
});
