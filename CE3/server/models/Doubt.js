const mongoose = require('mongoose');

const doubtSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, minlength: 5, maxlength: 180 },
  description: { type: String, default: '', maxlength: 5000 },
  course: { type: String, default: '', trim: true },
  category: { type: String, enum: ['academic', 'nonacademic'], default: 'academic' },
  tags: [{ type: String, trim: true }],
  urgency: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
  // open → claimed → resolved, or closed (answer found elsewhere) / expired
  // (very old and never answered). Both of the last two can be reopened.
  status: { type: String, enum: ['open', 'claimed', 'resolved', 'closed', 'expired'], default: 'open', index: true },
  claimedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  claimedAt: { type: Date, default: null },
  resolvedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  closedReason: { type: String, default: '', maxlength: 300 },
  expiredAt: { type: Date, default: null },
  reopenedAt: { type: Date, default: null },
  reopenCount: { type: Number, default: 0, min: 0 },
  // Co-code doubts are flagged so helpers can spot them in the bubble pool.
  coCode: { type: Boolean, default: false, index: true },
  attachments: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Attachment' }],
  views: { type: Number, default: 0 },
  ratingGiven: { type: Number, min: 1, max: 5, default: null },
  ratingBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

doubtSchema.index({ status: 1, createdAt: -1 });
doubtSchema.index({ author: 1, createdAt: -1 });

doubtSchema.set('toJSON', {
  transform: (_doc, ret) => { ret.id = ret._id.toString(); delete ret._id; delete ret.__v; return ret; }
});

module.exports = mongoose.model('Doubt', doubtSchema);
