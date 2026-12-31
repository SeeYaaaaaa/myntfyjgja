import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_NATIVE_API_ORIGIN, resolveApiBaseUrl, resolveApiUrl } from './apiBase';

test('resolveApiBaseUrl uses same-origin on web when env var is unset', () => {
  assert.equal(resolveApiBaseUrl({ envBaseUrl: '', isNative: false }), '');
  assert.equal(
    resolveApiUrl('/api/auth-otp', { envBaseUrl: '', isNative: false }),
    '/api/auth-otp'
  );
});

test('resolveApiBaseUrl uses live Vercel origin on native Capacitor builds', () => {
  assert.equal(
    resolveApiBaseUrl({ envBaseUrl: '', isNative: true }),
    DEFAULT_NATIVE_API_ORIGIN
  );
  assert.equal(
    resolveApiUrl('api/dashboard-feed', { envBaseUrl: '', isNative: true }),
    `${DEFAULT_NATIVE_API_ORIGIN}/api/dashboard-feed`
  );
});

test('resolveApiBaseUrl prioritizes explicit VITE_API_BASE_URL and trims trailing slashes', () => {
  assert.equal(
    resolveApiBaseUrl({ envBaseUrl: 'https://custom.example.com///', isNative: true }),
    'https://custom.example.com'
  );
  assert.equal(
    resolveApiUrl('/api/health', { envBaseUrl: 'https://custom.example.com/', isNative: false }),
    'https://custom.example.com/api/health'
  );
});
