import { Router } from 'express';
import { brochuresController } from './brochures.controller.js';
import { optionalAuth } from '../auth/jwt.util.js';
import { rejectMultipartUploads } from '../uploads/uploads.middleware.js';

const router = Router();

// GET /api/brochures - List all brochures
router.get('/', optionalAuth, (req, res, next) => brochuresController.getAll(req, res, next));

// POST /api/brochures - Save brochure metadata & R2 path (JSON only, no file stored on backend)
router.post('/', optionalAuth, rejectMultipartUploads, (req, res, next) => brochuresController.upload(req, res, next));

// DELETE /api/brochures/:id - Soft-delete brochure
router.delete('/:id', optionalAuth, (req, res, next) => brochuresController.delete(req, res, next));

// GET /api/brochures/:id/download - Redirect to Cloudflare R2 file URL
router.get('/:id/download', (req, res, next) => brochuresController.download(req, res, next));

export default router;
