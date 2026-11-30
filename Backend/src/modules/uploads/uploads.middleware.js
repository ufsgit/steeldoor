export {
  getFileLimitsMb,
  getBackendFileCategory,
  validateUploadMetadata
} from '../../utils/fileValidation.util.js';

/**
 * Guard middleware ensuring files are never uploaded directly to or stored on backend disk.
 */
export const rejectMultipartUploads = (req, res, next) => {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('multipart/form-data')) {
    return res.status(400).json({
      error: 'Direct file uploads to backend are disabled. Upload directly to Cloudflare R2 via POST /api/uploads/presign and submit file paths.'
    });
  }
  next();
};
