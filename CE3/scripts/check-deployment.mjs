// Read-only post-deployment checks. No production accounts or data are changed.
const frontend = (process.env.FRONTEND_URL || 'https://stud-nt.netlify.app').replace(/\/$/, '');
const backend = (process.env.BACKEND_URL || 'https://studn-t.onrender.com').replace(/\/$/, '');
const checks = [
  [backend + '/api/health', 'health'],
  [frontend + '/api/health', 'health'],
  [frontend + '/', 'html'],
  [frontend + '/login.html', 'html'],
  [frontend + '/dashboard.html', 'html'],
  [frontend + '/room.html', 'html']
];
let failed = 0;
for (const [url, kind] of checks) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    if (kind === 'health') {
      const data = await response.json();
      if (data.status !== 'ok' || data.db !== 'up') throw new Error('Unhealthy API or database');
    } else {
      const body = await response.text();
      if (!response.headers.get('content-type')?.includes('text/html') || !body.includes('id="root"')) throw new Error('SPA entry document missing');
    }
    console.log('PASS', url);
  } catch (error) {
    failed++;
    console.error('FAIL', url, error.message);
  }
}
if (failed) process.exitCode = 1;
