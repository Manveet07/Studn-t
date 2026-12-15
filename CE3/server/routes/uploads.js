const express = require('express');
const requireAuth = require('../middleware/auth');
const controller = require('../controllers/uploadController');

const router = express.Router();

router.post('/', requireAuth, controller.middleware, controller.create);

module.exports = router;
