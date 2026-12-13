import { getAdminAuthHeaders } from './authHeader';

/**
 * Cliente para upload e exclusão de arquivos no Cloudflare R2 via /api/r2 (Presigned URLs).
 * Cada fotógrafo grava e exclui estritamente dentro do seu prefixo `photographers/{uid}/...`.
 */

async function requestPresignedPut(relativePath) {
  const authHeaders = await getAdminAuthHeaders();
  const res = await fetch('/api/r2', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders
    },
    body: JSON.stringify({
      action: 'presign',
      relativePath
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.uploadUrl) {
    throw new Error(data?.error || `Falha ao gerar URL de upload no R2 (HTTP ${res.status}).`);
  }
  return data; // { uploadUrl, publicUrl, key }
}

/**
 * Faz upload direto do navegador para o Cloudflare R2 usando XMLHttpRequest
 * para reportar progresso em tempo real (0..100).
 */
export async function uploadBlobToR2(blobOrFile, { relativePath, contentType = 'image/webp', onProgress = null } = {}) {
  const { uploadUrl, publicUrl, key } = await requestPresignedPut(relativePath);

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    if (contentType) {
      xhr.setRequestHeader('Content-Type', contentType);
    }

    if (typeof onProgress === 'function') {
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload para Cloudflare R2 falhou (HTTP ${xhr.status}). Verifique o CORS do bucket.`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Erro de rede/CORS ao enviar arquivo para o Cloudflare R2.'));
    };

    xhr.send(blobOrFile);
  });

  return {
    publicUrl,
    storagePath: key,
    size: blobOrFile?.size || 0
  };
}

/**
 * Exclui um ou mais arquivos do Cloudflare R2 do fotógrafo autenticado.
 */
export async function deleteKeysFromR2(keys = []) {
  const cleanKeys = Array.from(new Set((keys || []).filter((k) => typeof k === 'string' && k.trim().length > 0)));
  if (cleanKeys.length === 0) return { ok: true, deleted: 0, failed: 0 };

  const authHeaders = await getAdminAuthHeaders();
  const res = await fetch('/api/r2', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders
    },
    body: JSON.stringify({
      action: 'delete',
      keys: cleanKeys
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Falha ao excluir arquivos do R2 (HTTP ${res.status}).`);
  }
  return data;
}

/**
 * Extrai a key do R2 a partir de uma URL pública caso `storagePath` não esteja salvo no documento.
 */
export function extractR2KeyFromUrl(url = '') {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
    if (path.startsWith('photographers/')) {
      return path;
    }
    return null;
  } catch {
    return null;
  }
}
