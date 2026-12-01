'use client';

/**
 * Helper central de upload no navegador para exames clínicos e malhas 3D (.STL/.PLY/.OBJ).
 *
 * - Quando `isCloud` é `true` (AWS S3 / Cloudflare R2 via Presigned URL), envia o arquivo
 *   diretamente em um único PUT de alta velocidade (sem passar pela Serverless Function).
 * - Quando `isCloud` é `false` (fallback `/api/storage/upload`, ex: dev local ou Vercel sem S3),
 *   fatia automaticamente arquivos > 3 MB em blocos de 3 MB para respeitar o limite de 4,5 MB
 *   das Serverless Functions da Vercel.
 */

const LOCAL_CHUNK_SIZE_BYTES = 3 * 1024 * 1024; // 3 MiB (margem segura abaixo dos 4,5 MB da Vercel)
const MAX_CHUNK_RETRIES = 2;

export interface UploadProgressInfo {
  loaded: number;
  total: number;
  percent: number;
}

export interface UploadToPresignedParams {
  uploadUrl: string;
  file: File;
  contentType: string;
  isCloud?: boolean;
  onProgress?: (info: UploadProgressInfo) => void;
}

interface SinglePutResult {
  status: number;
  etag?: string;
  responseText: string;
}

function sendPutWithProgress(
  url: string,
  payload: Blob,
  contentType: string,
  onChunkProgress?: (loaded: number) => void
): Promise<SinglePutResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    if (contentType) {
      xhr.setRequestHeader('Content-Type', contentType);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onChunkProgress) {
        onChunkProgress(event.loaded);
      }
    };

    xhr.onload = () => {
      resolve({
        status: xhr.status,
        etag: xhr.getResponseHeader('ETag') || undefined,
        responseText: xhr.responseText || '',
      });
    };

    xhr.onerror = () => {
      reject(new Error('Erro de conexão de rede durante a transmissão do arquivo.'));
    };

    xhr.onabort = () => {
      reject(new Error('Transmissão do arquivo interrompida.'));
    };

    xhr.send(payload);
  });
}

function formatUploadFailure(status: number, responseText: string): string {
  let serverMsg: string | null = null;
  try {
    const parsed = JSON.parse(responseText);
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      serverMsg = parsed.error.trim();
    }
  } catch {
    // Corpo não-JSON (ex: página de erro da Vercel/S3)
  }

  if (status === 413) {
    return 'Arquivo excedeu o limite de payload da requisição (HTTP 413). Tente novamente ou configure o bucket S3/R2.';
  }
  if (status === 403) {
    return serverMsg || 'Acesso recusado pelo servidor de armazenamento (HTTP 403 — assinatura expirada ou CORS).';
  }
  if (serverMsg) {
    return `${serverMsg} (HTTP ${status})`;
  }
  return `Falha na transmissão do arquivo para o servidor de armazenamento (HTTP ${status}).`;
}

function appendQueryParams(baseUrl: string, params: Record<string, string | number>): string {
  const sep = baseUrl.includes('?') ? '&' : '?';
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${baseUrl}${sep}${qs}`;
}

export async function uploadFileToPresignedUrl({
  uploadUrl,
  file,
  contentType,
  isCloud = false,
  onProgress,
}: UploadToPresignedParams): Promise<{ etag?: string }> {
  const totalBytes = file.size || 1;
  const shouldChunk =
    !isCloud &&
    uploadUrl.includes('/api/storage/upload') &&
    file.size > LOCAL_CHUNK_SIZE_BYTES;

  if (!shouldChunk) {
    const res = await sendPutWithProgress(uploadUrl, file, contentType, (loaded) => {
      onProgress?.({
        loaded,
        total: totalBytes,
        percent: Math.min(99, Math.round((loaded / totalBytes) * 100)),
      });
    });

    if (res.status < 200 || res.status >= 300) {
      throw new Error(formatUploadFailure(res.status, res.responseText));
    }

    onProgress?.({ loaded: totalBytes, total: totalBytes, percent: 100 });
    return { etag: res.etag };
  }

  // Upload fatiado em blocos de 3 MiB para o fallback /api/storage/upload
  const totalChunks = Math.ceil(file.size / LOCAL_CHUNK_SIZE_BYTES);
  let finalEtag: string | undefined;
  let uploadedBeforeChunk = 0;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * LOCAL_CHUNK_SIZE_BYTES;
    const end = Math.min(file.size, start + LOCAL_CHUNK_SIZE_BYTES);
    const slice = file.slice(start, end);
    const chunkUrl = appendQueryParams(uploadUrl, { chunkIndex, totalChunks });

    let attempt = 0;
    let chunkSucceeded = false;

    while (attempt <= MAX_CHUNK_RETRIES && !chunkSucceeded) {
      attempt++;
      const res = await sendPutWithProgress(
        chunkUrl,
        slice,
        'application/octet-stream',
        (chunkLoaded) => {
          const overallLoaded = Math.min(totalBytes, uploadedBeforeChunk + chunkLoaded);
          onProgress?.({
            loaded: overallLoaded,
            total: totalBytes,
            percent: Math.min(99, Math.round((overallLoaded / totalBytes) * 100)),
          });
        }
      );

      if (res.status >= 200 && res.status < 300) {
        chunkSucceeded = true;
        if (chunkIndex === totalChunks - 1) {
          finalEtag = res.etag;
        }
        break;
      }

      // Se uma instância serverless diferente perdeu um bloco anterior, reenvia o bloco faltante
      if (res.status === 409) {
        try {
          const parsed = JSON.parse(res.responseText);
          if (parsed?.code === 'MISSING_CHUNK' && typeof parsed.missingChunk === 'number') {
            const mStart = parsed.missingChunk * LOCAL_CHUNK_SIZE_BYTES;
            const mEnd = Math.min(file.size, mStart + LOCAL_CHUNK_SIZE_BYTES);
            const mSlice = file.slice(mStart, mEnd);
            const mUrl = appendQueryParams(uploadUrl, {
              chunkIndex: parsed.missingChunk,
              totalChunks,
            });
            await sendPutWithProgress(mUrl, mSlice, 'application/octet-stream');
            continue;
          }
        } catch {
          // Segue para erro normal
        }
      }

      if (attempt > MAX_CHUNK_RETRIES) {
        throw new Error(formatUploadFailure(res.status, res.responseText));
      }
    }

    uploadedBeforeChunk = end;
    onProgress?.({
      loaded: uploadedBeforeChunk,
      total: totalBytes,
      percent:
        chunkIndex === totalChunks - 1
          ? 100
          : Math.min(99, Math.round((uploadedBeforeChunk / totalBytes) * 100)),
    });
  }

  return { etag: finalEtag };
}
