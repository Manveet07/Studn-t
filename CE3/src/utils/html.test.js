import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHtml, safeNotificationUrl } from './html.js';

test('escapes markup and both attribute quote types', () => {
  assert.equal(escapeHtml('<tag a="x" b=\'y\'>&'), '&lt;tag a=&quot;x&quot; b=&#39;y&#39;&gt;&amp;');
  assert.equal(escapeHtml('normal name'), 'normal name');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(0), '0');
});

test('notification navigation is restricted to same-origin app routes', () => {
  const base = 'https://example.com/dashboard.html';
  assert.equal(safeNotificationUrl('/room.html?session=abc', base).href, 'https://example.com/room.html?session=abc');
  assert.equal(safeNotificationUrl('dashboard.html?doubt=abc', base).searchParams.get('doubt'), 'abc');
  for (const url of ['https://other.example/room.html', '//other.example/room.html', 'javascript:void(0)', '/other/room.html', 'https://[bad', '']) {
    assert.equal(safeNotificationUrl(url, base), null);
  }
});
