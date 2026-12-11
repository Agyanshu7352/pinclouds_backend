import crypto from 'crypto';
import {
  S3Client as R2Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3'; // Cloudflare R2 uses S3-protocol client pointed at r2.cloudflarestorage.com

export interface StorageUploadResult {
  storagePath: string;
  fileHashSha256: string;
  fileSizeBytes: number;
  provider: 'r2';
}

export interface StorageDownloadResult {
  buffer: Buffer;
  contentType: string;
  contentLength?: number;
}

const DEFAULT_BUCKET = 'pinclouds-cvs';

function getSigningSecret(): string {
  const secret = process.env.SIGNED_URL_SECRET;
  if (!secret || secret.length < 32) throw new Error('Download signing key is missing');
  return secret;
}

/**
 * Normalizes R2_ENDPOINT whether the user copied the root endpoint
 * (https://<account_id>.r2.cloudflarestorage.com) or the bucket endpoint URL
 * (https://<account_id>.r2.cloudflarestorage.com/<bucket>).
 */
function normalizeR2Endpoint(rawEndpoint?: string, bucketName?: string): string | null {
  const trimmed = (rawEndpoint || '').trim();
  if (!trimmed) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (bucketName && pathname === `/${bucketName}`) {
      pathname = '';
    }
    return `${parsed.origin}${pathname}`;
  } catch {
    return withProtocol.replace(/\/+$/, '');
  }
}

export function getR2Config() {
  const bucket = (process.env.R2_BUCKET_NAME || DEFAULT_BUCKET).trim();
  const endpoint = normalizeR2Endpoint(process.env.R2_ENDPOINT, bucket);
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const publicDomain = (process.env.R2_PUBLIC_DOMAIN || '').trim().replace(/\/+$/, '');

  return {
    bucket,
    endpoint,
    accessKeyId,
    secretAccessKey,
    publicDomain,
  };
}

export function isR2Configured(): boolean {
  const cfg = getR2Config();
  return Boolean(cfg.endpoint && cfg.accessKeyId && cfg.secretAccessKey && cfg.bucket);
}

export function getR2ConfigSummary() {
  const cfg = getR2Config();
  let endpointHost: string | null = null;
  if (cfg.endpoint) {
    try {
      endpointHost = new URL(cfg.endpoint).host;
    } catch {
      endpointHost = cfg.endpoint;
    }
  }
  return {
    configured: isR2Configured(),
    bucket: cfg.bucket,
    endpointHost,
    hasPublicDomain: Boolean(cfg.publicDomain),
  };
}

function createR2Client(): R2Client {
  const cfg = getR2Config();
  if (!cfg.endpoint || !cfg.accessKeyId || !cfg.secretAccessKey) {
    throw new Error(
      'Cloudflare R2 is not configured. Please set R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME in frontend/.env.local.'
    );
  }

  return new R2Client({
    region: 'auto',
    endpoint: cfg.endpoint,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
}

/**
 * Computes deterministic SHA-256 content hash for deduplication prior to upload.
 */
export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Uploads CV binary object directly to Cloudflare R2 bucket.
 */
export async function uploadToStorage(
  buffer: Buffer,
  fileName: string,
  mimeType: string = 'application/pdf',
  keyPrefix: string = 'cvs'
): Promise<StorageUploadResult> {
  getSigningSecret();
  const cfg = getR2Config();
  const r2Client = createR2Client();

  const fileHashSha256 = computeSha256(buffer);
  const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const cleanPrefix = keyPrefix.replace(/^\/+|\/+$/g, '');
  const storagePath = `${cleanPrefix}/${crypto.randomUUID()}_${fileHashSha256.slice(0, 8)}_${sanitizedName}`;

  try {
    await r2Client.send(
      new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: storagePath,
        Body: buffer,
        ContentType: mimeType || 'application/pdf',
        Metadata: {
          sha256: fileHashSha256,
          originalfilename: sanitizedName,
        },
      })
    );
  } catch (err: any) {
    throw new Error(
      `Cloudflare R2 upload failed (${err?.name || 'Error'}): ${err?.message || 'Unable to put object'}`
    );
  }

  return {
    storagePath,
    fileHashSha256,
    fileSizeBytes: buffer.length,
    provider: 'r2',
  };
}

/**
 * Streams a CV binary object from Cloudflare R2 bucket.
 */
export async function getFromStorage(storagePath: string): Promise<StorageDownloadResult> {
  if (!storagePath || /^https?:\/\//i.test(storagePath)) {
    throw new Error('Invalid R2 object storage key');
  }

  const cfg = getR2Config();
  const r2Client = createR2Client();

  try {
    const res = await r2Client.send(
      new GetObjectCommand({
        Bucket: cfg.bucket,
        Key: storagePath,
      })
    );

    if (!res.Body) {
      throw new Error('Empty object body returned from Cloudflare R2');
    }

    const byteArray = await res.Body.transformToByteArray();
    const buffer = Buffer.from(byteArray);

    return {
      buffer,
      contentType: res.ContentType || 'application/pdf',
      contentLength: res.ContentLength ?? buffer.length,
    };
  } catch (err: any) {
    if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) {
      throw new Error(`CV object not found in Cloudflare R2 (${storagePath})`);
    }
    throw new Error(
      `Cloudflare R2 download failed (${err?.name || 'Error'}): ${err?.message || 'Unable to read object'}`
    );
  }
}

/**
 * Deletes a CV binary object from Cloudflare R2 bucket.
 */
export async function deleteFromStorage(storagePath: string): Promise<boolean> {
  if (!storagePath || /^https?:\/\//i.test(storagePath) || !isR2Configured()) {
    return false;
  }

  const cfg = getR2Config();
  const r2Client = createR2Client();

  await r2Client.send(
    new DeleteObjectCommand({
      Bucket: cfg.bucket,
      Key: storagePath,
    })
  );

  return true;
}

/**
 * Verifies Cloudflare R2 connectivity and bucket permissions.
 */
export async function checkR2Connection(): Promise<{
  ok: boolean;
  bucket: string;
  endpointHost: string | null;
  error?: string;
}> {
  const summary = getR2ConfigSummary();
  if (!summary.configured) {
    return {
      ok: false,
      bucket: summary.bucket,
      endpointHost: summary.endpointHost,
      error: 'R2 credentials are incomplete in frontend/.env.local',
    };
  }

  try {
    const r2Client = createR2Client();
    await r2Client.send(new HeadBucketCommand({ Bucket: summary.bucket }));
    return {
      ok: true,
      bucket: summary.bucket,
      endpointHost: summary.endpointHost,
    };
  } catch (err: any) {
    return {
      ok: false,
      bucket: summary.bucket,
      endpointHost: summary.endpointHost,
      error: err?.message || 'Failed to connect to Cloudflare R2 bucket',
    };
  }
}

/**
 * Generates an HMAC-signed short-lived download URL (60-second TTL by default).
 */
export function createSignedDownloadUrl(
  storagePath: string,
  fileName: string,
  ttlSeconds: number = 60
): { url: string; expiresAt: number } {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = JSON.stringify([storagePath, fileName, expiresAt]);
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex');

  const url = `/api/files/download?path=${encodeURIComponent(storagePath)}&name=${encodeURIComponent(fileName)}&exp=${expiresAt}&sig=${sig}`;
  return { url, expiresAt };
}

/**
 * Verifies an HMAC-signed download token and its expiration timestamp.
 */
export function verifySignedDownloadToken(
  storagePath: string,
  fileName: string,
  expRaw: string | null,
  sigRaw: string | null
): boolean {
  if (!expRaw || !sigRaw) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) {
    return false;
  }

  const payload = JSON.stringify([storagePath, fileName, exp]);
  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(sigRaw), Buffer.from(expected));
  } catch {
    return false;
  }
}
