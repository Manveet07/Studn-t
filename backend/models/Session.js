const crypto = require('node:crypto');
const mongoose = require('mongoose');

/*
 * A live co-code session between exactly two people:
 *   requester — the helper who asked for the call
 *   asker     — the student who posted the doubt and accepts or declines it
 *
 * roomId is generated up front so the room URL can be put in an email before
 * the session is even accepted. `mode` records the most involved media the
 * room is using; text chat is always available regardless of mode.
 */
const sessionSchema = new mongoose.Schema({
  doubt: { type: mongoose.Schema.Types.ObjectId, ref: 'Doubt', required: true, index: true },
  asker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  roomId: { type: String, required: true, unique: true, default: () => crypto.randomUUID() },
  status: {
    type: String,
    enum: ['requested', 'accepted', 'declined', 'cancelled', 'ended'],
    default: 'requested',
    index: true
  },
  mode: { type: String, enum: ['chat', 'audio', 'video'], default: 'chat' },
  note: { type: String, default: '', maxlength: 300 },
  acceptedAt: { type: Date, default: null },
  endedAt: { type: Date, default: null },
  endedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  // Sequence counter for the room event log (see models/RoomEvent.js).
  eventSeq: { type: Number, default: 0 },
  lastActivityAt: { type: Date, default: Date.now }
}, { timestamps: true });

sessionSchema.index({ doubt: 1, requester: 1, status: 1 });

sessionSchema.methods.hasMember = function hasMember(userId) {
  return String(this.asker) === String(userId) || String(this.requester) === String(userId);
};

sessionSchema.statics.ACTIVE_STATUSES = ['requested', 'accepted'];

sessionSchema.set('toJSON', {
  transform: (_doc, ret) => { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret; }
});

module.exports = mongoose.model('Session', sessionSchema);
