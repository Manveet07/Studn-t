const assert = require('node:assert/strict');
const { test } = require('node:test');
const { matchesFileSignature } = require('../config/uploads');

test('upload signatures accept expected headers and reject mismatched content', () => {
  const text = Buffer.from('plain notes');
  for (const [mime, valid] of [
    ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
    ['image/jpeg', Buffer.from('ffd8ff', 'hex')],
    ['image/gif', Buffer.from('GIF89a')],
    ['image/webp', Buffer.from('RIFF0000WEBP')],
    ['application/pdf', Buffer.from('%PDF-1.7')],
    ['application/zip', Buffer.from('504b0304', 'hex')]
  ]) {
    assert.equal(matchesFileSignature(valid, mime), true, mime);
    assert.equal(matchesFileSignature(text, mime), false, mime);
  }
  assert.equal(matchesFileSignature(text, 'text/plain'), true);
  assert.equal(matchesFileSignature(Buffer.from([0, 1, 2]), 'text/plain'), false);
  assert.equal(matchesFileSignature(text, 'text/html'), false);
  assert.equal(matchesFileSignature(Buffer.alloc(0), 'text/plain'), false);
});
