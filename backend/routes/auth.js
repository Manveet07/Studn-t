const express = require('express');
const requireAuth = require('../middleware/auth');
const rateLimits = require('../middleware/rateLimits');
const controller = require('../controllers/authController');
const router = express.Router();
router.post('/register', rateLimits.register, controller.register);
router.post('/login', rateLimits.login, controller.login);
router.get('/me', requireAuth, controller.me);
module.exports = router;
