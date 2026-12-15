const multer = require('multer');
const Attachment = require('../models/Attachment');
const Doubt = require('../models/Doubt');
const Reply = require('../models/Reply');
const mediaClient = require('../grpc/clients');
const { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, isAllowedMime, kindForMime, matchesFileSignature } = require('../config/uploads');

/*
 * POST /api/uploads
 *
 * multipart/form-data with one file in "file", plus optional doubtId/replyId to
 * link it. The bytes are streamed to the media gRPC service, which stores them
 * and returns one reference; this controller owns the database side, because
 * the media service has no business knowing about Mongo models.
 */

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!isAllowedMime(file.mimetype)) {
      return callback(Object.assign(new Error(`Unsupported file type: ${file.mimetype}`), { status: 400 }));
    }
    callback(null, true);
  }
});

exports.middleware = (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: `File is larger than ${MAX_UPLOAD_MB} MB.` });
    }
    if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ message: 'Send exactly one file in the "file" field.' });
    }
    return res.status(error.status || 400).json({ message: error.message || 'Upload failed.' });
  });
};

exports.create = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded. Send one file in the "file" field.' });
    }

    if (!matchesFileSignature(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({ message: 'File content does not match its declared type.' });
    }

    const doubtId = String(req.body.doubtId || '').trim();
    const replyId = String(req.body.replyId || '').trim();

    let doubt = null;
    let reply = null;

    if (doubtId) {
      doubt = await Doubt.findById(doubtId);
      if (!doubt) return res.status(404).json({ message: 'Doubt not found.' });
      if (String(doubt.author) !== String(req.user._id)) {
        return res.status(403).json({ message: 'You can only attach files to your own doubt.' });
      }
    }

    if (replyId) {
      reply = await Reply.findById(replyId);
      if (!reply) return res.status(404).json({ message: 'Reply not found.' });
      if (String(reply.author) !== String(req.user._id)) {
        return res.status(403).json({ message: 'You can only attach files to your own reply.' });
      }
      if (doubt && String(reply.doubt) !== String(doubt._id)) {
        return res.status(400).json({ message: 'That reply belongs to a different doubt.' });
      }
    }

    const stored = await mediaClient.uploadFile({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      mime: req.file.mimetype,
      ownerId: String(req.user._id)
    });

    const attachment = await Attachment.create({
      owner: req.user._id,
      doubt: doubt ? doubt._id : null,
      reply: reply ? reply._id : null,
      kind: stored.kind || kindForMime(req.file.mimetype),
      mime: stored.mime || req.file.mimetype,
      size: Number(stored.size) || req.file.size,
      originalName: req.file.originalname,
      url: stored.url,
      storageKey: stored.storage_key || ''
    });

    if (doubt) {
      doubt.attachments.push(attachment._id);
      await doubt.save();
    }

    if (reply) {
      reply.attachments.push(attachment._id);
      await reply.save();
    }

    res.status(201).json({ attachment });
  } catch (error) {
    next(error);
  }
};
