const test = require('node:test'), assert = require('node:assert');
const { isApproved } = require('../dist/policy');
test('link policy', () => {
  const ok = u => isApproved(u, ['aon.com']);
  assert(ok('https://aon.com/t') && ok('https://x.aon.com/t'));
  for (const bad of ['http://aon.com', 'https://evilaon.com', 'https://aon.com.evil.io',
    'https://aon.com@evil.io', 'https://aon.com:8443', 'file:///c:/x', 'junk'])
    assert(!ok(bad), bad);
});
