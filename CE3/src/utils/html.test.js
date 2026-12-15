import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHtml } from './html.js';

test('escapes markup and both attribute quote types', () => {
  assert.equal(escapeHtml('<tag a="x" b=\'y\'>&'), '&lt;tag a=&quot;x&quot; b=&#39;y&#39;&gt;&amp;');
  assert.equal(escapeHtml('normal name'), 'normal name');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(0), '0');
});
