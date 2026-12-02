const mongoose = require('mongoose');

const replySchema = new mongoose.Schema({
  doubt: { type: mongoose.Schema.Types.ObjectId, ref: 'Doubt', required: true, index: true },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // A code answer carries its solution in `code` and has no prose requirement.
  kind: { type: String, enum: ['text', 'code'], default: 'text' },
  text: {
    type: String,
    trim: true,
    maxlength: 5000,
    default: '',
    required: function isTextRequired() { return this.kind !== 'code'; }
  },
  code: { type: String, default: '', maxlength: 20000 },
  language: { type: String, default: '', maxlength: 30 },
  attachments: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Attachment' }],
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  dislikes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  isBestAnswer: { type: Boolean, default: false }
}, { timestamps: true });

replySchema.set('toJSON', {
  transform: (_doc, ret) => { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret; }
});

module.exports = mongoose.model('Reply', replySchema);
