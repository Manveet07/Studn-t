const { rateLimit } = require('express-rate-limit');

function createLimiter(windowMs, limit, message) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message }
  });
}

module.exports = {
  login: createLimiter(
    15 * 60 * 1000,
    10,
    'Too many login attempts. Please wait 15 minutes and try again.'
  ),
  register: createLimiter(
    60 * 60 * 1000,
    5,
    'Too many account creation attempts. Please wait an hour and try again.'
  )
};
