#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
function read(name) {
  return fs.readFileSync(path.join(root, name), 'utf8');
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function syntax(source, filename) {
  new vm.Script(source, { filename });
}

const html = read('index.html');
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]))
  .map(match => match[2]);
assert(inlineScripts.length >= 1, 'No inline application script found.');
inlineScripts.forEach((source, index) => syntax(source, 'index-inline-' + index + '.js'));
console.log('✓ Inline JavaScript syntax (' + inlineScripts.length + ' blocks)');

for (const src of [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m => m[1])) {
  if (src.startsWith('./')) {
    assert(fs.existsSync(path.join(root, src.slice(2))), 'Missing local script: ' + src);
  }
}
syntax(read('support-chat.js'), 'support-chat.js');
console.log('✓ Support conversation script syntax and local script references');

const worker = read('worker-openai-jai-oon.js');
syntax(worker.replace('export default {', 'const worker = {'), 'worker-openai-jai-oon.js');
assert(worker.includes('verifyFirebaseIdToken'), 'Worker must verify Firebase ID tokens.');
assert(worker.includes('AI_USER_RATE_LIMITER'), 'Worker must enforce the configured rate-limit binding.');
assert(!worker.includes('body.systemInstruction'), 'Worker must not accept client-supplied system instructions.');
assert(worker.includes('store: false'), 'OpenAI Responses must use store:false.');
assert(worker.includes('claims.aiConsentVerified !== true'), 'AI chat must require a server-verified consent claim.');
assert(worker.includes('env.AI_ENABLED !== "true"'), 'AI chat must be disabled by default.');
const wrangler = JSON.parse(read('wrangler.jsonc'));
assert(wrangler.vars && wrangler.vars.AI_ENABLED === 'false', 'Wrangler config must keep AI disabled by default.');
assert(wrangler.ratelimits && wrangler.ratelimits.some(binding => binding.name === 'AI_USER_RATE_LIMITER'), 'Missing per-user rate-limit binding.');
console.log('✓ AI Worker syntax and security guards');

const rules = read('firestore.rules');
assert(rules.includes('match /siteConfig/{configId}'), 'Missing public config rules.');
assert(rules.includes('match /messages/{messageId}'), 'Missing support conversation rules.');
assert(rules.includes('allow update, delete: if false;'), 'Support messages must be append-only.');
assert(rules.includes('resource.data.shareWithCareTeam == true'), 'Admin access must be limited to cases explicitly shared with the care team.');
assert(rules.includes('request.resource.data.updatedAt == request.time'), 'Case updates must use server timestamps.');
assert(rules.includes('function isAdmin()'), 'Missing admin claim check.');
console.log('✓ Firestore rules contain required access boundaries');

const firebaseConfig = read('firebase-config.js');
assert(firebaseConfig.includes('JAIOON_PRIVACY_NOTICE_PUBLISHED = false'), 'Privacy notice must remain unpublished until reviewed.');
assert(read('privacy-notice.html').includes('ฉบับร่าง'), 'Privacy notice must remain clearly marked as a draft.');
console.log('✓ Privacy publication gate remains closed');

console.log('All source checks passed. This is a static check, not a live Firebase/Cloudflare test.');
