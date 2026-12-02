const express = require('express');
const requireAuth = require('../middleware/auth');
const controller = require('../controllers/authController');
const router = express.Router();
router.post('/register', controller.register);
router.post('/login', controller.login);
router.get('/me', requireAuth, controller.me);
// The confirmation link someone clicks in their inbox (signed, expiring token;
// no login required — owning the link is the proof).
router.get('/verify-email', controller.verifyEmail);
router.post('/verify-email/resend', requireAuth, controller.resendVerification);
module.exports = router;
