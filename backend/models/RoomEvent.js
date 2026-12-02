const mongoose = require('mongoose');

/*
 * One realtime event inside a co-code room.
 *
 * Chat, shared editor state, whiteboard strokes and WebRTC signalling all use
 * this single append-only log, so the room needs one transport (a short poll on
 * GET /api/sessions/:id/events) instead of a socket server, a signalling server
 * and a canvas sync service. Events are ephemeral by design and expire after a
 * day; anything that must survive belongs on the Doubt/Reply/Session records.
 */
const roomEventSchema = new mongoose.Schema({
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'Session', required: true, index: true },
  seq: { type: Number, required: true },
  type: {
    type: String,
    enum: ['chat', 'code', 'stroke', 'clear', 'signal', 'presence'],
    required: true
  },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });

roomEventSchema.index({ session: 1, seq: 1 }, { unique: true });
roomEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 });

roomEventSchema.set('toJSON', {
  transform: (_doc, ret) => { ret.id = ret._id.toString(); delete ret._id; return ret; }
});

module.exports = mongoose.model('RoomEvent', roomEventSchema);
