import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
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

// ============================================================================
// SUPABASE STORAGE NATIVO (Ativado automaticamente na Vercel + Supabase)
// ============================================================================
const supabaseBaseUrl = env.SUPABASE_URL ? env.SUPABASE_URL.replace(/\/+$/, '') : '';
const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabaseBucket = env.SUPABASE_STORAGE_BUCKET || 'fyalign-cases-vault';

export const isSupabaseStorageConfigured = Boolean(
  !s3Client && supabaseBaseUrl && supabaseServiceKey
);

let supabaseBucketVerified = false;

function encodeStoragePath(storageKey: string): string {
  return storageKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function supabaseAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${supabaseServiceKey}`,
    apikey: supabaseServiceKey,
    ...(extra || {}),
  };
}

function resolveSupabaseFullStorageUrl(relativeOrFull: string): string {
  if (relativeOrFull.startsWith('http://') || relativeOrFull.startsWith('https://')) {
    return relativeOrFull;
  }
  if (relativeOrFull.startsWith('/storage/v1')) {
    return `${supabaseBaseUrl}${relativeOrFull}`;
  }
  return `${supabaseBaseUrl}/storage/v1${
    relativeOrFull.startsWith('/') ? '' : '/'
  }${relativeOrFull}`;
}

async function ensureSupabaseBucket(): Promise<void> {
  if (!isSupabaseStorageConfigured || supabaseBucketVerified) return;

  const checkRes = await fetch(
    `${supabaseBaseUrl}/storage/v1/bucket/${encodeURIComponent(supabaseBucket)}`,
    {
      method: 'GET',
      headers: supabaseAuthHeaders(),
    }
  );

  if (checkRes.ok) {
    supabaseBucketVerified = true;
    return;
  }

  // Cria o bucket privado automaticamente sem impor file_size_limit acima do teto do plano (ex: 50 MB no plano Free)
  const createRes = await fetch(`${supabaseBaseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: supabaseAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      id: supabaseBucket,
      name: supabaseBucket,
      public: false,
    }),
  });

  if (createRes.ok || createRes.status === 409) {
    supabaseBucketVerified = true;
    return;
  }

  const errBody = await createRes.text().catch(() => '');
  if (errBody.toLowerCase().includes('already exists') || errBody.toLowerCase().includes('duplicate')) {
    supabaseBucketVerified = true;
    return;
  }

  throw new Error(
    `Falha ao preparar bucket privado "${supabaseBucket}" no Supabase Storage (HTTP ${createRes.status}): ${errBody}`
  );
}

/**
 * Gera URL pré-assinada para upload direto via HTTP PUT (F2.03)
 * Prioridade: 1. AWS S3 / R2 -> 2. Supabase Storage -> 3. Fallback Local HMAC
 */
export async function generateUploadUrl(
  storageKey: string,
  contentType: string,
  expiresInSeconds = 900, // 15 minutos
  maxBytes?: number
): Promise<{ uploadUrl: string; storageKey: string; isCloud: boolean }> {
  // 1. AWS S3 / Cloudflare R2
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

  // 2. Supabase Storage (upload direto assinado — evita limite de 4,5 MB da Vercel)
  if (isSupabaseStorageConfigured) {
    await ensureSupabaseBucket();
    const encodedKey = encodeStoragePath(storageKey);
    const signRes = await fetch(
      `${supabaseBaseUrl}/storage/v1/object/upload/sign/${encodeURIComponent(
        supabaseBucket
      )}/${encodedKey}`,
      {
        method: 'POST',
        headers: supabaseAuthHeaders({
          'Content-Type': 'application/json',
          'x-upsert': 'true',
        }),
        body: JSON.stringify({}),
      }
    );

    if (!signRes.ok) {
      const errBody = await signRes.text().catch(() => '');
      throw new Error(
        `Falha ao gerar Signed Upload URL no Supabase Storage (HTTP ${signRes.status}): ${errBody}`
      );
    }

    const signJson = (await signRes.json()) as { url?: string };
    if (!signJson?.url) {
      throw new Error('Supabase Storage não retornou URL assinada de upload.');
    }

    return {
      uploadUrl: resolveSupabaseFullStorageUrl(signJson.url),
      storageKey,
      isCloud: true,
    };
  }

  // 3. Fallback Local Seguro (HMAC vinculando key + timestamp + maxBytes)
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
 * Gera URL assinada de download privado (S3 ou Supabase Storage).
 * Retorna `null` quando o ambiente está usando armazenamento local.
 */
export async function generateDownloadUrl(
  storageKey: string,
  expiresInSeconds = 300
): Promise<string | null> {
  if (s3Client) {
    const command = new GetObjectCommand({
      Bucket: env.AWS_S3_BUCKET_NAME,
      Key: storageKey,
      ResponseCacheControl: 'private, no-store, max-age=0',
    });
    return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
  }

  if (isSupabaseStorageConfigured) {
    const encodedKey = encodeStoragePath(storageKey);
    const signRes = await fetch(
      `${supabaseBaseUrl}/storage/v1/object/sign/${encodeURIComponent(
        supabaseBucket
      )}/${encodedKey}`,
      {
        method: 'POST',
        headers: supabaseAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ expiresIn: expiresInSeconds }),
      }
    );

    if (!signRes.ok) {
      return null;
    }

    const signJson = (await signRes.json()) as { signedURL?: string; signedUrl?: string };
    const signedPath = signJson?.signedURL || signJson?.signedUrl;
    return signedPath ? resolveSupabaseFullStorageUrl(signedPath) : null;
  }

  return null;
}

/**
 * Envia um Buffer diretamente do servidor para o storage ativo (usado em uploads multi-STL de setups).
 */
export async function uploadBufferToStorage(
  storageKey: string,
  buffer: Buffer,
  contentType: string
): Promise<void> {
  if (s3Client) {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: env.AWS_S3_BUCKET_NAME,
        Key: storageKey,
        Body: buffer,
        ContentType: contentType,
        CacheControl: 'private, no-store, max-age=0',
      })
    );
    return;
  }

  if (isSupabaseStorageConfigured) {
    await ensureSupabaseBucket();
    const encodedKey = encodeStoragePath(storageKey);
    const res = await fetch(
      `${supabaseBaseUrl}/storage/v1/object/${encodeURIComponent(supabaseBucket)}/${encodedKey}`,
      {
        method: 'POST',
        headers: supabaseAuthHeaders({
          'Content-Type': contentType,
          'x-upsert': 'true',
          'cache-control': '0',
        }),
        body: new Uint8Array(buffer),
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(
        `Falha ao enviar objeto ao Supabase Storage (HTTP ${res.status}): ${errBody}`
      );
    }
    return;
  }

  // Fallback local gravável (usa /tmp/storage-vault na Vercel ou ./storage-vault localmente)
  const localPath = path.join(getLocalStorageVaultRoot(), storageKey);
  const dir = path.dirname(localPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(localPath, buffer);
}

/**
 * Remove objeto do storage ativo (S3, Supabase Storage ou disco local).
 */
export async function deleteStoredObject(storageKey: string): Promise<void> {
  if (s3Client) {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: env.AWS_S3_BUCKET_NAME,
        Key: storageKey,
      })
    );
    return;
  }

  if (isSupabaseStorageConfigured) {
    const encodedKey = encodeStoragePath(storageKey);
    await fetch(
      `${supabaseBaseUrl}/storage/v1/object/${encodeURIComponent(supabaseBucket)}/${encodedKey}`,
      {
        method: 'DELETE',
        headers: supabaseAuthHeaders(),
      }
    );
    return;
  }

  const localPath = resolveLocalStorageFilePath(storageKey);
  if (fs.existsSync(localPath)) {
    fs.unlinkSync(localPath);
  }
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
    return false;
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
 * Verifica no armazenamento real (S3 HeadObject, Supabase Storage HEAD/info ou Storage Vault local)
 * se o arquivo existe, seu tamanho real em bytes e o hash/ETag autoritativo.
 */
export async function verifyStoredObjectIntegrity(
  storageKey: string,
  maxAllowedBytes: number
): Promise<StoredObjectIntegrity> {
  // 1. AWS S3 / Cloudflare R2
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
      return { exists: false, actualSizeBytes: 0, sha256: null, exceedsLimit: false };
    }
  }

  // 2. Supabase Storage
  if (isSupabaseStorageConfigured) {
    try {
      const encodedKey = encodeStoragePath(storageKey);
      const headRes = await fetch(
        `${supabaseBaseUrl}/storage/v1/object/authenticated/${encodeURIComponent(
          supabaseBucket
        )}/${encodedKey}`,
        {
          method: 'HEAD',
          headers: supabaseAuthHeaders(),
        }
      );

      if (!headRes.ok) {
        return { exists: false, actualSizeBytes: 0, sha256: null, exceedsLimit: false };
      }

      const contentLen = Number(headRes.headers.get('content-length') || 0);
      const etag = headRes.headers.get('etag')?.replace(/"/g, '') || null;

      return {
        exists: contentLen > 0,
        actualSizeBytes: contentLen,
        sha256: etag,
        exceedsLimit: contentLen > maxAllowedBytes,
      };
    } catch {
      return { exists: false, actualSizeBytes: 0, sha256: null, exceedsLimit: false };
    }
  }

  // 3. Storage Vault Local
  const localPath = resolveLocalStorageFilePath(storageKey);
  if (!fs.existsSync(localPath)) {
    return { exists: false, actualSizeBytes: 0, sha256: null, exceedsLimit: false };
  }

  const stat = fs.statSync(localPath);
  if (!stat.isFile() || stat.size <= 0) {
    return { exists: false, actualSizeBytes: 0, sha256: null, exceedsLimit: false };
  }

  if (stat.size > maxAllowedBytes) {
    return { exists: true, actualSizeBytes: stat.size, sha256: null, exceedsLimit: true };
  }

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
