import path from 'path';
import crypto from 'crypto';
import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { normalizeRelativeUploadPath } from './fileUrl.util.js';

let cachedClient = null;
let cachedSignature = '';

export function getR2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const bucket = (process.env.R2_BUCKET || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const endpoint = (
    process.env.R2_ENDPOINT ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')
  ).trim().replace(/\/+$/, '');
  const expiresRaw = Number(process.env.R2_PRESIGN_EXPIRES_SECONDS);
  const expiresIn = Number.isInteger(expiresRaw) && expiresRaw >= 30 && expiresRaw <= 3600 ? expiresRaw : 300;

  return { accountId, bucket, accessKeyId, secretAccessKey, endpoint, expiresIn };
}

export function assertR2Configured() {
  const cfg = getR2Config();
  const missing = [];
  if (!cfg.bucket) missing.push('R2_BUCKET');
  if (!cfg.endpoint) missing.push('R2_ENDPOINT');
  if (!cfg.accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!cfg.secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');

  if (missing.length > 0) {
    const err = new Error(`Cloudflare R2 configuration missing: ${missing.join(', ')}. Please configure Backend/.env.`);
    err.status = 500;
    throw err;
  }
  return cfg;
}

export function getR2Client() {
  const cfg = assertR2Configured();
  const sig = `${cfg.endpoint}|${cfg.accessKeyId}|${cfg.secretAccessKey}`;
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: cfg.endpoint,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey
      }
    });
    cachedSignature = sig;
  }
  return { client: cachedClient, config: cfg };
}

export function buildR2ObjectKey(folder = 'uploads', originalFileName = 'file') {
  const cleanFolder = String(folder || 'uploads').trim().replace(/^\/+|\/+$/g, '');
  const base = path.basename(String(originalFileName || 'file')).replace(/[^a-zA-Z0-9.-]/g, '_');
  const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storedFileName = `${uniqueSuffix}-${base}`;
  const objectKey = `${cleanFolder}/${storedFileName}`;
  return {
    objectKey,
    storedFileName,
    relativePath: `/${objectKey}`
  };
}

export function extractR2ObjectKey(rawPathOrUrl) {
  if (!rawPathOrUrl || typeof rawPathOrUrl !== 'string') return null;
  const rel = normalizeRelativeUploadPath(rawPathOrUrl);
  if (!rel || typeof rel !== 'string') return null;
  const clean = rel.replace(/^\/+/, '');
  return clean.startsWith('uploads/') ? clean : null;
}

export async function createPresignedPutUrl({ objectKey, contentType = 'application/octet-stream', expiresIn }) {
  const { client, config } = getR2Client();
  const cleanType = String(contentType || 'application/octet-stream').trim() || 'application/octet-stream';

  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: objectKey,
    ContentType: cleanType
  });

  const resolvedExpires = expiresIn || config.expiresIn;
  const uploadUrl = await getSignedUrl(client, command, { expiresIn: resolvedExpires });

  return {
    uploadUrl,
    contentType: cleanType,
    expiresIn: resolvedExpires,
    bucket: config.bucket
  };
}

export async function deleteR2Object(rawPathOrUrl) {
  const key = extractR2ObjectKey(rawPathOrUrl);
  if (!key) return false;
  try {
    const { client, config } = getR2Client();
    await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
    return true;
  } catch (err) {
    console.warn(`[R2] DeleteObject warning for "${key}":`, err.message);
    return false;
  }
}

export async function verifyR2ObjectExists(rawPathOrUrl) {
  const key = extractR2ObjectKey(rawPathOrUrl);
  if (!key) return false;
  try {
    const { client, config } = getR2Client();
    await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}
