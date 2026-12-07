import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '@/lib/env';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export function getLocalStorageVaultRoot(): string {
  if (process.env.VERCEL) {
    return '/tmp/storage-vault';
  }
  return path.join(process.cwd(), 'storage-vault');
}

export function resolveLocalStorageFilePath(storageKey: string): string {
  if (process.env.VERCEL) {
    const tmpCandidate = path.join('/tmp/storage-vault', storageKey);
    if (fs.existsSync(tmpCandidate)) {
      return tmpCandidate;
    }
  }
  return path.join(process.cwd(), 'storage-vault', storageKey);
}

const isRealAwsConfigured =
  env.AWS_ACCESS_KEY_ID &&
  env.AWS_ACCESS_KEY_ID !== 'mock-key' &&
  env.AWS_ACCESS_KEY_ID !== 'mock-aws-access-key-id';

export const s3Client = isRealAwsConfigured
  ? new S3Client({
      region: env.AWS_REGION,
      ...(env.AWS_S3_ENDPOINT
        ? { endpoint: env.AWS_S3_ENDPOINT, forcePathStyle: true }
        : {}),
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      },
    })
  : null;

/**
 * Gera URL pré-assinada para upload direto via HTTP PUT (F2.03)
 * Vincula `maxBytes` na assinatura HMAC local para impedir upload acima do limite do slot.
 */
export async function generateUploadUrl(
  storageKey: string,
  contentType: string,
  expiresInSeconds = 900, // 15 minutos
  maxBytes?: number
): Promise<{ uploadUrl: string; storageKey: string; isCloud: boolean }> {
  if (s3Client) {
    const command = new PutObjectCommand({
      Bucket: env.AWS_S3_BUCKET_NAME,
      Key: storageKey,
      ContentType: contentType,
      CacheControl: 'private, no-store, max-age=0',
    });

    const uploadUrl = await getSignedUrl(s3Client, command, {
      expiresIn: expiresInSeconds,
    });

    return { uploadUrl, storageKey, isCloud: true };
  }

  // Fallback Local Seguro (HMAC vinculando key + timestamp + maxBytes)
  const timestamp = Date.now();
  const maxBytesSegment = typeof maxBytes === 'number' && maxBytes > 0 ? `:${maxBytes}` : '';
  const signature = crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${storageKey}:${timestamp}${maxBytesSegment}`)
    .digest('hex');

  const maxQuery =
    typeof maxBytes === 'number' && maxBytes > 0 ? `&maxBytes=${maxBytes}` : '';
  const uploadUrl = `/api/storage/upload?key=${encodeURIComponent(
    storageKey
  )}&expires=${timestamp}${maxQuery}&sig=${signature}`;

  return { uploadUrl, storageKey, isCloud: false };
}

/**
 * Valida a assinatura de upload local (HMAC com timingSafeEqual + expiração 15min)
 */
export function verifyLocalUploadSignature(
  storageKey: string,
  timestampStr: string,
  sig: string,
  maxBytesStr?: string | null
): boolean {
  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp) || Date.now() - timestamp > 15 * 60 * 1000) {
    return false; // Expirado após 15 minutos
  }

  const maxBytesSegment =
    maxBytesStr && /^\d+$/.test(maxBytesStr) ? `:${maxBytesStr}` : '';

  const expectedSig = crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${storageKey}:${timestamp}${maxBytesSegment}`)
    .digest('hex');

  const sigBuffer = Buffer.from(sig);
  const expectedBuffer = Buffer.from(expectedSig);
  if (sigBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
}

export interface StoredObjectIntegrity {
  exists: boolean;
  actualSizeBytes: number;
  sha256: string | null;
  exceedsLimit: boolean;
}

/**
 * Verifica no armazenamento real (S3 HeadObject ou Storage Vault local)
 * se o arquivo existe, seu tamanho real em bytes e o hash calculado pelo servidor.
 */
export async function verifyStoredObjectIntegrity(
  storageKey: string,
  maxAllowedBytes: number
): Promise<StoredObjectIntegrity> {
  if (s3Client) {
    try {
      const head = await s3Client.send(
        new HeadObjectCommand({
          Bucket: env.AWS_S3_BUCKET_NAME,
          Key: storageKey,
        })
      );
      const actualSizeBytes = Number(head.ContentLength || 0);
      const etag = head.ETag ? head.ETag.replace(/"/g, '') : null;
      return {
        exists: actualSizeBytes > 0,
        actualSizeBytes,
        sha256: head.ChecksumSHA256 || etag,
        exceedsLimit: actualSizeBytes > maxAllowedBytes,
      };
    } catch {
      return {
        exists: false,
        actualSizeBytes: 0,
        sha256: null,
        exceedsLimit: false,
      };
    }
  }

  const localPath = resolveLocalStorageFilePath(storageKey);
  if (!fs.existsSync(localPath)) {
    return {
      exists: false,
      actualSizeBytes: 0,
      sha256: null,
      exceedsLimit: false,
    };
  }

  const stat = fs.statSync(localPath);
  if (!stat.isFile() || stat.size <= 0) {
    return {
      exists: false,
      actualSizeBytes: 0,
      sha256: null,
      exceedsLimit: false,
    };
  }

  if (stat.size > maxAllowedBytes) {
    return {
      exists: true,
      actualSizeBytes: stat.size,
      sha256: null,
      exceedsLimit: true,
    };
  }

  // Calcula hash SHA-256 autoritativo no servidor (stream para arquivos grandes)
  const sha256 = await new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(localPath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });

  return {
    exists: true,
    actualSizeBytes: stat.size,
    sha256,
    exceedsLimit: false,
  };
}

/**
 * Gera caminho anonimizado seguro no storage no padrão LGPD (F2.04)
 * Padrão: clinics/{clinicId}/cases/{caseId}/slot_{slotNumber}_{uuid}.{ext}
 */
export function generateAnonymizedStorageKey(
  clinicId: string,
  caseId: string,
  slotNumber: number,
  originalFilename: string
): string {
  const fileExt = originalFilename.split('.').pop()?.toLowerCase() || 'bin';
  const fileUuid = crypto.randomUUID();
  return `clinics/${clinicId}/cases/${caseId}/slot_${slotNumber}_${fileUuid}.${fileExt}`;
}
