const mongoose = require('mongoose');

/*
 * One uploaded file. The bytes live in the storage layer (see storage/), this
 * document is the reference: who owns it, what it is, and which doubt or reply
 * it is attached to. Attachments are created before they are linked, so doubt
 * and reply stay optional.
 */
const attachmentSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  doubt: { type: mongoose.Schema.Types.ObjectId, ref: 'Doubt', default: null, index: true },
  reply: { type: mongoose.Schema.Types.ObjectId, ref: 'Reply', default: null, index: true },
  kind: { type: String, enum: ['image', 'document', 'audio', 'video'], default: 'document' },
  mime: { type: String, required: true },
  size: { type: Number, required: true, min: 0 },
  originalName: { type: String, default: '', maxlength: 255 },
  url: { type: String, required: true },
  storageKey: { type: String, default: '' },
  publicId: { type: String, default: '' },
  width: { type: Number, default: null },
  height: { type: Number, default: null }
}, { timestamps: true });

attachmentSchema.set('toJSON', {
  transform: (_doc, ret) => { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret; }
});

module.exports = mongoose.model('Attachment', attachmentSchema);
