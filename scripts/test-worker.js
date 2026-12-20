#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodeCrypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'worker-openai-jai-oon.js'), 'utf8');
const moduleSource = source.replace('export default {', 'const worker = {') + '\nworker;';
assert.notEqual(moduleSource, source, 'Could not load the Worker default export.');

const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'jwk' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
const jwk = { ...publicKey, kid: 'unit-test-key', alg: 'RS256', use: 'sig' };

let firebaseJwksFetches = 0;
let openAiFetches = 0;
const fakeFetch = async (url) => {
  if (String(url).includes('securetoken@system.gserviceaccount.com')) {
    firebaseJwksFetches += 1;
    return new Response(JSON.stringify({ keys: [jwk] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' }
    });
  }
  openAiFetches += 1;
  throw new Error('Unexpected OpenAI network call in offline Worker tests.');
};

const context = {
  atob: globalThis.atob,
  crypto: nodeCrypto.webcrypto,
  TextDecoder,
  TextEncoder,
  Request,
  Response,
  URL,
  Date,
  Promise,
  Uint8Array,
  JSON,
  Object,
  String,
  Number,
  Array,
  RegExp,
  Error,
  fetch: fakeFetch,
  console
};
const worker = vm.runInNewContext(moduleSource, context, { filename: 'worker-openai-jai-oon.js' });
const env = {
  FIREBASE_PROJECT_ID: 'tp-4-5',
  ALLOWED_ORIGIN: 'https://chok-2010.github.io',
  OPENAI_MODEL: 'gpt-6-luna',
  AI_ENABLED: 'false',
  AI_USER_RATE_LIMITER: { limit: async () => ({ success: true }) }
};

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}
function makeToken(claimOverrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'unit-test-key' }));
  const claims = {
    aud: 'tp-4-5',
    iss: 'https://securetoken.google.com/tp-4-5',
    sub: 'unit-test-user',
    iat: now - 5,
    exp: now + 3600,
    auth_time: now - 5,
    ...claimOverrides
  };
  const payload = b64url(JSON.stringify(claims));
  const signed = header + '.' + payload;
  const signature = nodeCrypto.sign('RSA-SHA256', Buffer.from(signed), privateKey).toString('base64url');
  return signed + '.' + signature;
}
async function call(body, options = {}) {
  const headers = { Origin: options.origin || 'https://chok-2010.github.io' };
  if (options.token) headers.Authorization = 'Bearer ' + options.token;
  return worker.fetch(new Request('https://worker.example.test/', {
    method: options.method || 'POST',
    headers: options.method === 'GET' ? headers : { ...headers, 'Content-Type': 'application/json' },
    body: options.method === 'GET' || body === undefined ? undefined : JSON.stringify(body)
  }), { ...env, ...(options.env || {}) });
}
async function parse(response) {
  return { status: response.status, body: await response.json() };
}

(async () => {
  let result = await parse(await call({ action: 'chat', messages: [{ role: 'user', text: 'hello' }] }, { origin: 'https://evil.example' }));
  assert.equal(result.status, 403, 'Reject unapproved web origins.');

  result = await parse(await call({ action: 'chat', messages: [{ role: 'user', text: 'hello' }] }));
  assert.equal(result.status, 401, 'Reject requests without a Firebase ID token.');

  const regularToken = makeToken({ admin: false, aiConsentVerified: false });
  result = await parse(await call({ action: 'health' }, { token: regularToken }));
  assert.equal(result.status, 403, 'Only admins can run the health check.');

  const adminToken = makeToken({ admin: true });
  result = await parse(await call({ action: 'health' }, { token: adminToken }));
  assert.equal(result.status, 200, 'Admin health check should work while chat is disabled.');
  assert.equal(result.body.enabled, false, 'Health check must report disabled AI state.');
  assert.equal(result.body.configured, false, 'Disabled health check must not require an OpenAI API key.');

  result = await parse(await call({
    action: 'chat',
    messages: [{ role: 'user', text: 'hello' }]
  }, { token: regularToken }));
  assert.equal(result.status, 503, 'Chat must remain disabled when AI_ENABLED=false.');
  assert.equal(result.body.error, 'ai_temporarily_disabled');

  result = await parse(await call({
    action: 'chat',
    messages: [{ role: 'user', text: 'hello' }]
  }, { token: makeToken({ aiConsentVerified: false }), env: { AI_ENABLED: 'true', OPENAI_API_KEY: 'unit-test-not-a-real-key' } }));
  assert.equal(result.status, 403, 'AI chat requires a server-verified consent claim.');
  assert.equal(result.body.error, 'ai_consent_required');

  result = await parse(await call({
    action: 'chat',
    messages: [{ role: 'user', text: 'hello' }]
  }, {
    token: makeToken({ aiConsentVerified: true }),
    env: { AI_ENABLED: 'true', OPENAI_API_KEY: 'unit-test-not-a-real-key', AI_USER_RATE_LIMITER: { limit: async () => ({ success: false }) } }
  }));
  assert.equal(result.status, 429, 'AI chat must stop when the user rate limit is exceeded.');

  assert.equal(openAiFetches, 0, 'No OpenAI API request should occur in these disabled/blocked cases.');
  assert.ok(firebaseJwksFetches >= 1, 'Firebase token verification should retrieve the signing keys.');
  console.log('✓ Worker smoke tests passed: CORS, authentication, admin health, disabled state, consent claim, and rate limiting.');
  console.log('✓ No OpenAI API calls were made during tests.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
