const express = require('express');
const rateLimits = require('../middleware/rateLimits');

async function main() {
  const app = express();
  app.set('trust proxy', 1);
  app.post('/login', rateLimits.login, (_req, res) => res.sendStatus(204));
  app.post('/register', rateLimits.register, (_req, res) => res.sendStatus(204));

  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await fetch(`${base}/login`, { method: 'POST' });
      if (response.status !== 204) throw new Error(`Login attempt ${attempt} returned ${response.status}.`);
    }
    const loginBlocked = await fetch(`${base}/login`, { method: 'POST' });
    if (loginBlocked.status !== 429) throw new Error(`11th login returned ${loginBlocked.status}, expected 429.`);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await fetch(`${base}/register`, { method: 'POST' });
      if (response.status !== 204) throw new Error(`Registration attempt ${attempt} returned ${response.status}.`);
    }
    const registrationBlocked = await fetch(`${base}/register`, { method: 'POST' });
    if (registrationBlocked.status !== 429) {
      throw new Error(`6th registration returned ${registrationBlocked.status}, expected 429.`);
    }

    console.log('Login and registration rate limits verified.');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

main().catch((error) => {
  console.error('Rate-limit verification failed:', error.message);
  process.exitCode = 1;
});
