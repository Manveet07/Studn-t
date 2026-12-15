const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

test('local uploads choose safe extensions rather than client filenames', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studnt-upload-'));
  process.env.UPLOAD_DIR = dir;
  const { saveBuffer } = require('../storage/local');
  try {
    for (const [mime, filename, extension] of [
      ['audio/mpeg', 'misleading.html', '.mp3'],
      ['video/webm', 'misleading.svg', '.webm'],
      ['audio/unknown', 'untrusted.html', '.bin'],
      ['image/png', 'untrusted.js', '.png'],
      ['constructor', 'untrusted.html', '.bin']
    ]) {
      const bytes = Buffer.from('test fixture');
      const saved = await saveBuffer(bytes, { mime, originalName: filename });
      assert.equal(path.extname(saved.key), extension);
      assert.deepEqual(await fs.readFile(path.join(dir, saved.key)), bytes);
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
