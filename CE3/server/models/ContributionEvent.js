const mongoose = require('mongoose');

const contributionEventSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  action: { type: String, enum: ['claim', 'claim_cancelled', 'resolve', 'best_answer', 'reply_liked', 'reply_disliked'], required: true },
  points: { type: Number, required: true },
  doubt: { type: mongoose.Schema.Types.ObjectId, ref: 'Doubt', default: null },
  reply: { type: mongoose.Schema.Types.ObjectId, ref: 'Reply', default: null },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

contributionEventSchema.index({ createdAt: 1, user: 1 });
contributionEventSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('ContributionEvent', contributionEventSchema);
