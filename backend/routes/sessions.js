const express = require('express');
const requireAuth = require('../middleware/auth');
const controller = require('../controllers/sessionController');
const room = require('../controllers/roomController');

const router = express.Router();

router.get('/', requireAuth, controller.list);
router.get('/:id', requireAuth, controller.getById);
router.patch('/:id', requireAuth, controller.update);

// Room transport: chat, shared editor, whiteboard and WebRTC signalling.
router.get('/:id/events', requireAuth, room.listEvents);
router.post('/:id/events', requireAuth, room.postEvent);

module.exports = router;
