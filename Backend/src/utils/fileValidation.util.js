import path from 'path';

export const GENERAL_ALLOWED_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg',
  '.pdf', '.doc', '.docx', '.txt',
  '.mp4', '.mov', '.webm', '.avi', '.mkv',
  '.xls', '.xlsx', '.csv'
];

export const BROCHURE_ALLOWED_EXTENSIONS = [
  '.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp'
];

export const BROCHURE_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp'
];

export function getFileLimitsMb() {
  const fallback = Number(process.env.MAX_FILE_SIZE_MB) || 10;
  return {
    IMAGE: Number(process.env.MAX_IMAGE_SIZE_MB) || fallback,
    PDF: Number(process.env.MAX_PDF_SIZE_MB) || fallback,
    VIDEO: Number(process.env.MAX_VIDEO_SIZE_MB) || fallback,
    OTHERS:
      Number(process.env.MAX_OTHERS_SIZE_MB) ||
      Number(process.env.MAX_OTHER_SIZE_MB) ||
      Number(process.env.MAX_DOCUMENT_SIZE_MB) ||
      fallback,
    BROCHURE: Number(process.env.MAX_BROCHURE_SIZE_MB) || 10
  };
}

export function getBackendFileCategory(filename = '', mimetype = '') {
  const limits = getFileLimitsMb();
  const ext = path.extname(filename).toLowerCase();
  const mime = (mimetype || '').toLowerCase();

  if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext) || mime.startsWith('image/')) {
    return { label: 'Image', limitMb: limits.IMAGE };
  }
  if (ext === '.pdf' || mime === 'application/pdf') {
    return { label: 'PDF', limitMb: limits.PDF };
  }
  if (['.mp4', '.mov', '.webm', '.avi', '.mkv'].includes(ext) || mime.startsWith('video/')) {
    return { label: 'Video', limitMb: limits.VIDEO };
  }
  return { label: 'Other file', limitMb: limits.OTHERS };
}

/**
 * Normalize upload folder to supported R2 prefixes ('uploads' or 'uploads/brochures').
 */
export function normalizeUploadFolder(folder = 'uploads') {
  const clean = String(folder || 'uploads').trim().replace(/^\/+|\/+$/g, '').toLowerCase();
  if (clean === 'brochures' || clean === 'uploads/brochures') {
    return 'uploads/brochures';
  }
  if (clean === '' || clean === 'uploads' || clean === 'bookings') {
    return 'uploads';
  }
  const err = new Error('Invalid upload folder. Allowed folders: "uploads" or "uploads/brochures".');
  err.status = 400;
  throw err;
}

/**
 * Validate metadata ({ fileName, contentType, fileSize, folder }) before generating an R2 presigned URL.
 */
export function validateUploadMetadata({ fileName, contentType = '', fileSize = null, folder = 'uploads' }) {
  const cleanName = path.basename(String(fileName || '').trim());
  if (!cleanName) {
    const err = new Error('fileName is required.');
    err.status = 400;
    throw err;
  }

  const targetFolder = normalizeUploadFolder(folder);
  const ext = path.extname(cleanName).toLowerCase();
  const mime = String(contentType || '').trim().toLowerCase();
  const sizeNum = fileSize !== undefined && fileSize !== null && fileSize !== '' ? Number(fileSize) : null;

  if (sizeNum !== null && (Number.isNaN(sizeNum) || sizeNum <= 0)) {
    const err = new Error('fileSize must be a positive number of bytes.');
    err.status = 400;
    throw err;
  }

  if (targetFolder === 'uploads/brochures') {
    if (
      mime.startsWith('video/') ||
      ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv', '.3gp', '.m4v'].includes(ext)
    ) {
      const err = new Error('Videos are strictly not allowed for brochures. Only PDF, DOC/DOCX, and images are permitted.');
      err.status = 400;
      throw err;
    }

    if (
      mime.startsWith('audio/') ||
      ['.zip', '.rar', '.7z', '.tar', '.gz', '.exe', '.bat', '.sh', '.apk'].includes(ext)
    ) {
      const err = new Error('Invalid file format. Only PDF, DOC/DOCX, and images are permitted.');
      err.status = 400;
      throw err;
    }

    const hasValidExt = BROCHURE_ALLOWED_EXTENSIONS.includes(ext);
    const hasValidMime =
      !mime ||
      mime === 'application/octet-stream' ||
      BROCHURE_ALLOWED_MIME_TYPES.includes(mime) ||
      (mime.startsWith('image/') && hasValidExt);

    if (!hasValidExt || !hasValidMime) {
      const err = new Error('File type not allowed. Supported formats: PDF, DOC, DOCX, JPG, PNG, WEBP.');
      err.status = 400;
      throw err;
    }

    const limitMb = getFileLimitsMb().BROCHURE;
    if (sizeNum !== null && sizeNum > limitMb * 1024 * 1024) {
      const err = new Error(`File size exceeds maximum allowed limit (${limitMb}MB).`);
      err.status = 400;
      throw err;
    }

    return { cleanName, folder: targetFolder, contentType: mime || inferContentTypeFromExt(ext) };
  }

  // General uploads validation
  const allowed =
    GENERAL_ALLOWED_EXTENSIONS.includes(ext) ||
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime === 'application/pdf';

  if (!allowed) {
    const err = new Error(`File type not allowed. Supported types: ${GENERAL_ALLOWED_EXTENSIONS.join(', ')}`);
    err.status = 400;
    throw err;
  }

  const category = getBackendFileCategory(cleanName, mime);
  if (sizeNum !== null && sizeNum > category.limitMb * 1024 * 1024) {
    const err = new Error(`${category.label} limit is ${category.limitMb} MB`);
    err.status = 400;
    throw err;
  }

  return { cleanName, folder: targetFolder, contentType: mime || inferContentTypeFromExt(ext) };
}

export function inferContentTypeFromExt(ext = '') {
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.avi': 'video/x-msvideo',
    '.mkv': 'video/x-matroska'
  };
  return map[String(ext).toLowerCase()] || 'application/octet-stream';
}
