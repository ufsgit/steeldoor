import { pool } from '../../../db.js';
import {
  getPublicFileBaseUrl,
  normalizeRelativeUploadPath,
  toPublicFileUrl
} from '../../utils/fileUrl.util.js';
import { validateUploadMetadata } from '../../utils/fileValidation.util.js';
import {
  buildR2ObjectKey,
  createPresignedPutUrl
} from '../../utils/r2Storage.util.js';
import { brochuresService } from '../brochures/brochures.service.js';

export class UploadsController {
  /**
   * Appends newly confirmed relative R2 paths to bookings.documents in DB and
   * returns full public URLs for the response.
   */
  async _appendBookingDocuments(req, relativeUrls) {
    const rawBookingId = req.body?.bookingId
      || req.body?.booking_id
      || req.body?.clientId
      || req.body?.client_id
      || req.body?.id
      || req.query?.bookingId
      || req.query?.booking_id
      || req.query?.clientId
      || req.query?.id;

    const bookingId = rawBookingId ? parseInt(rawBookingId, 10) : null;
    if (!bookingId || isNaN(bookingId)) {
      return null;
    }

    const [rows] = await pool.query(
      'SELECT documents FROM bookings WHERE id = ? AND is_deleted = 0 LIMIT 1',
      [bookingId]
    );
    if (rows.length === 0) {
      return null;
    }

    let docs = [];
    if (rows[0].documents) {
      try {
        docs = typeof rows[0].documents === 'string' ? JSON.parse(rows[0].documents) : rows[0].documents;
      } catch {
        docs = [rows[0].documents];
      }
    }
    if (!Array.isArray(docs)) {
      docs = docs ? [docs] : [];
    }

    docs = docs.map(d => normalizeRelativeUploadPath(d)).filter(Boolean);
    for (const rel of relativeUrls) {
      if (!docs.includes(rel)) {
        docs.push(rel);
      }
    }

    await pool.query(
      'UPDATE bookings SET documents = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [JSON.stringify(docs), bookingId]
    );

    return docs.map(d => toPublicFileUrl(d, req));
  }

  /**
   * POST /api/uploads/presign
   * Issues short-lived Cloudflare R2 presigned PUT URL(s) from metadata only.
   * Zero file bytes are uploaded to or stored on the backend.
   */
  async presign(req, res, next) {
    try {
      const defaultFolder = req.body?.folder || req.query?.folder || 'uploads';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

      const rawList = Array.isArray(req.body?.files)
        ? req.body.files
        : [
            {
              fileName: req.body?.fileName ?? req.body?.filename ?? req.body?.originalname ?? req.body?.name,
              contentType: req.body?.contentType ?? req.body?.mimetype ?? req.body?.mimeType,
              fileSize: req.body?.fileSize ?? req.body?.size,
              folder: defaultFolder
            }
          ];

      if (!rawList.length || rawList.length > 10) {
        return res.status(400).json({ error: 'Provide between 1 and 10 file metadata items to presign.' });
      }

      const validatedItems = rawList.map(item =>
        validateUploadMetadata({
          fileName: item?.fileName ?? item?.filename ?? item?.originalname ?? item?.name,
          contentType: item?.contentType ?? item?.mimetype ?? item?.mimeType,
          fileSize: item?.fileSize ?? item?.size,
          folder: item?.folder || defaultFolder
        })
      );

      // Fail early on duplicate brochure title before client uploads anything to Cloudflare R2
      if (title && validatedItems.some(v => v.folder === 'uploads/brochures')) {
        const taken = await brochuresService.isTitleTaken(title);
        if (taken) {
          return res.status(409).json({
            error: `A brochure with the name "${title}" already exists. Please choose a unique name.`
          });
        }
      }

      const items = await Promise.all(
        validatedItems.map(async (meta, idx) => {
          const { objectKey, storedFileName, relativePath } = buildR2ObjectKey(meta.folder, meta.cleanName);
          const signed = await createPresignedPutUrl({
            objectKey,
            contentType: meta.contentType
          });
          const rawItem = rawList[idx] || {};
          const rawSize = rawItem.fileSize ?? rawItem.size;
          return {
            uploadUrl: signed.uploadUrl,
            key: objectKey,
            filePath: relativePath,
            publicUrl: toPublicFileUrl(relativePath, req),
            fileName: storedFileName,
            originalName: meta.cleanName,
            contentType: signed.contentType,
            fileSize: rawSize !== undefined && rawSize !== null ? Number(rawSize) : null,
            expiresIn: signed.expiresIn
          };
        })
      );

      const first = items[0];
      return res.status(200).json({
        success: true,
        ...first,
        items
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/uploads/attach (also serves /multiple and /single with path payloads)
   * Stores only R2 paths in DB (never files).
   */
  async attachPaths(req, res, next) {
    try {
      const rawPaths =
        req.body?.paths ??
        req.body?.urls ??
        req.body?.documents ??
        (req.body?.filePath ? [req.body.filePath] : null) ??
        (req.body?.path ? [req.body.path] : null) ??
        (req.body?.url ? [req.body.url] : null);

      const list = Array.isArray(rawPaths) ? rawPaths : [];
      if (list.length === 0) {
        return res.status(400).json({ error: 'Provide one or more uploaded Cloudflare R2 file paths.' });
      }

      const relativePaths = [];
      for (const raw of list) {
        if (typeof raw !== 'string' || !raw.trim()) continue;
        const trimmed = raw.trim();
        if (trimmed.startsWith('data:')) {
          return res.status(400).json({
            error: 'Base64 uploads to backend are disabled. Upload directly to Cloudflare R2 and submit file paths.'
          });
        }
        const normalized = normalizeRelativeUploadPath(trimmed);
        const isHttpUrl = /^https?:\/\/[^/\s]+/i.test(normalized);
        const isSafeUploadPath = /^\/uploads\/.+$/i.test(normalized) && !normalized.includes('..');
        if (!normalized || (!isHttpUrl && !isSafeUploadPath)) {
          return res.status(400).json({ error: `Invalid R2 upload path: ${trimmed}` });
        }
        if (!relativePaths.includes(normalized)) {
          relativePaths.push(normalized);
        }
      }

      if (relativePaths.length === 0) {
        return res.status(400).json({ error: 'No valid R2 file paths provided.' });
      }

      const uploadedList = relativePaths.map(rel => ({
        url: toPublicFileUrl(rel, req),
        filePath: rel,
        filename: rel.split('/').pop()
      }));
      const urls = uploadedList.map(item => item.url);
      const updatedDocuments = await this._appendBookingDocuments(req, relativePaths);

      return res.status(200).json({
        success: true,
        message: `${relativePaths.length} file path(s) recorded successfully.`,
        count: relativePaths.length,
        url: urls[0],
        filename: uploadedList[0].filename,
        files: uploadedList,
        urls,
        ...(updatedDocuments ? { documents: updatedDocuments } : {})
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/uploads/share-config
   * Returns current active share base URL (and resolved shareUrl if ?path= or ?file= is passed)
   */
  getShareConfig(req, res) {
    const shareBaseUrl = getPublicFileBaseUrl(req);
    const targetPath = req.query?.path || req.query?.file || null;

    return res.json({
      success: true,
      shareBaseUrl,
      ...(targetPath ? { shareUrl: toPublicFileUrl(String(targetPath), req) } : {})
    });
  }
}

export const uploadsController = new UploadsController();
