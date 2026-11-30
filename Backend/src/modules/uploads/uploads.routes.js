import { Router } from 'express';
import { optionalAuth } from '../auth/jwt.util.js';
import { rejectMultipartUploads } from './uploads.middleware.js';
import { uploadsController } from './uploads.controller.js';

const router = Router();

// GET /api/uploads/share-config
router.get('/share-config', (req, res) => uploadsController.getShareConfig(req, res));

// POST /api/uploads/presign - Generate short-lived Cloudflare R2 presigned PUT URL(s)
router.post('/presign', optionalAuth, rejectMultipartUploads, (req, res, next) =>
  uploadsController.presign(req, res, next)
);

// POST /api/uploads/attach - Record R2 uploaded path(s) (optionally append to booking documents)
router.post('/attach', optionalAuth, rejectMultipartUploads, (req, res, next) =>
  uploadsController.attachPaths(req, res, next)
);

// Path-only JSON aliases (rejects direct file uploads to backend disk)
router.post('/multiple', optionalAuth, rejectMultipartUploads, (req, res, next) =>
  uploadsController.attachPaths(req, res, next)
);
router.post('/single', optionalAuth, rejectMultipartUploads, (req, res, next) =>
  uploadsController.attachPaths(req, res, next)
);

export default router;
