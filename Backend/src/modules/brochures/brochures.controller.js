import path from 'path';
import { brochuresService } from './brochures.service.js';
import { toPublicFileUrl } from '../../utils/fileUrl.util.js';
import { validateUploadMetadata } from '../../utils/fileValidation.util.js';
import { deleteR2Object, extractR2ObjectKey } from '../../utils/r2Storage.util.js';

export class BrochuresController {
  /**
   * GET /api/brochures
   * List all active brochure documents with optional search & pagination
   */
  async getAll(req, res, next) {
    try {
      const search = req.query.search || '';
      const page = req.query.page || 1;
      const limit = req.query.limit || 9;

      const { rows, pagination } = await brochuresService.getAll({ search, page, limit });

      const formatted = rows.map(item => ({
        ...item,
        file_url: toPublicFileUrl(item.file_path || `/uploads/brochures/${item.file_name}`, req)
      }));

      return res.json({
        success: true,
        count: formatted.length,
        pagination,
        data: formatted
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/brochures
   * Save brochure metadata & Cloudflare R2 path in MySQL (no file stored on backend)
   */
  async upload(req, res, next) {
    const rawFilePath = req.body?.filePath ?? req.body?.file_path ?? req.body?.url ?? '';
    const objectKey = extractR2ObjectKey(String(rawFilePath));

    try {
      if (!objectKey) {
        return res.status(400).json({
          error: 'Valid Cloudflare R2 filePath is required. Upload directly to Cloudflare R2 first.'
        });
      }

      const originalName = (req.body?.originalName ?? req.body?.original_name ?? path.basename(objectKey)).trim();
      const storedFileName = (req.body?.fileName ?? req.body?.file_name ?? path.basename(objectKey)).trim();
      const fileSize = req.body?.fileSize ?? req.body?.file_size ?? null;
      const mimeType = (req.body?.mimeType ?? req.body?.mime_type ?? req.body?.contentType ?? 'application/pdf').trim();

      validateUploadMetadata({
        fileName: originalName || storedFileName,
        contentType: mimeType,
        fileSize,
        folder: 'uploads/brochures'
      });

      const title = (req.body?.title || '').trim() || path.parse(originalName).name;
      const description = (req.body?.description || '').trim();
      const uploadedBy = req.user?.id || null;

      const created = await brochuresService.create({
        title,
        description,
        fileName: storedFileName,
        originalName,
        filePath: objectKey,
        fileSize: fileSize ? Number(fileSize) : null,
        mimeType,
        uploadedBy
      });

      return res.status(201).json({
        success: true,
        message: 'Brochure document saved successfully',
        data: {
          ...created,
          file_url: toPublicFileUrl(`/${objectKey}`, req)
        }
      });
    } catch (err) {
      if (objectKey) {
        await deleteR2Object(objectKey);
      }
      return res.status(err.statusCode || err.status || 400).json({
        error: err.message || 'Failed to save brochure document.'
      });
    }
  }

  /**
   * DELETE /api/brochures/:id
   * Soft-delete a brochure
   */
  async delete(req, res, next) {
    try {
      const id = req.params.id;
      if (!id) {
        return res.status(400).json({ error: 'Brochure ID is required' });
      }

      await brochuresService.delete(id);

      return res.json({
        success: true,
        message: 'Brochure deleted successfully'
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/brochures/:id/download
   * Redirect directly to Cloudflare R2 public URL
   */
  async download(req, res, next) {
    try {
      const id = req.params.id;
      const brochure = await brochuresService.getById(id);

      if (!brochure) {
        return res.status(404).json({ error: 'Brochure not found' });
      }

      const targetPath = brochure.file_path || `/uploads/brochures/${brochure.file_name}`;
      const publicUrl = toPublicFileUrl(targetPath, req);
      return res.redirect(302, publicUrl);
    } catch (err) {
      next(err);
    }
  }
}

export const brochuresController = new BrochuresController();
