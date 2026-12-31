import test from 'node:test';
import assert from 'node:assert/strict';
import { isDuplicateCloudPayload, parseFirebaseEnvConfig } from './firebaseEnv';

test('parseFirebaseEnvConfig returns null when required env vars are missing or blank', () => {
  assert.equal(parseFirebaseEnvConfig({}), null);
  assert.equal(
    parseFirebaseEnvConfig({
      VITE_FIREBASE_API_KEY: 'key',
      VITE_FIREBASE_AUTH_DOMAIN: 'example.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: '   ',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    }),
    null
  );
});

test('parseFirebaseEnvConfig trims quotes/whitespace and omits empty optional vars', () => {
  const cfg = parseFirebaseEnvConfig({
    VITE_FIREBASE_API_KEY: ' "test-key" ',
    VITE_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'demo-project',
    VITE_FIREBASE_APP_ID: '1:100:web:xyz',
    VITE_FIREBASE_STORAGE_BUCKET: '',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '100',
  });

  assert.deepEqual(cfg, {
    apiKey: 'test-key',
    authDomain: 'demo.firebaseapp.com',
    projectId: 'demo-project',
    appId: '1:100:web:xyz',
    messagingSenderId: '100',
  });
});

test('isDuplicateCloudPayload suppresses echoing back an identical snapshot per key', () => {
  const lastRemote = new Map<string, string>();
  lastRemote.set('chats', '[{"id":"a"}]');

  assert.equal(isDuplicateCloudPayload(lastRemote, 'chats', '[{"id":"a"}]'), true);
  assert.equal(isDuplicateCloudPayload(lastRemote, 'chats', '[{"id":"b"}]'), false);
  assert.equal(isDuplicateCloudPayload(lastRemote, 'users', '[{"id":"a"}]'), false);
});
