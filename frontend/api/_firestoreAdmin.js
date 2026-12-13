/**
 * Helper leve e zero-dependência para Firestore REST API usando Firebase Service Account.
 * Requer a variável privada `FIREBASE_SERVICE_ACCOUNT_JSON` configurada na Vercel
 * (JSON da conta de serviço gerado em Firebase Console > Configurações > Contas de serviço).
 */
import crypto from 'crypto';

let cachedToken = null;
let cachedTokenExpMs = 0;

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function getServiceAccountConfig() {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed?.project_id || !parsed?.client_email || !parsed?.private_key) {
      return null;
    }
    return {
      projectId: parsed.project_id,
      clientEmail: parsed.client_email,
      privateKey: String(parsed.private_key).replace(/\\n/g, '\n')
    };
  } catch (err) {
    console.error('[FIRESTORE ADMIN] FIREBASE_SERVICE_ACCOUNT_JSON inválido:', err?.message);
    return null;
  }
}

export function isFirestoreAdminConfigured() {
  return Boolean(getServiceAccountConfig());
}

async function getGoogleAccessToken() {
  if (cachedToken && Date.now() < cachedTokenExpMs - 60_000) {
    return cachedToken;
  }

  const sa = getServiceAccountConfig();
  if (!sa) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON não configurada no servidor.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600
    })
  );

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(sa.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(tokenData?.error_description || tokenData?.error || 'Falha ao autenticar Service Account do Firebase.');
  }

  cachedToken = tokenData.access_token;
  cachedTokenExpMs = Date.now() + (Number(tokenData.expires_in) || 3600) * 1000;
  return cachedToken;
}

function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out = {};
    const fields = val.mapValue?.fields || {};
    Object.keys(fields).forEach((k) => {
      out[k] = fromFirestoreValue(fields[k]);
    });
    return out;
  }
  return null;
}

export function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    Object.keys(val).forEach((k) => {
      if (val[k] !== undefined) {
        fields[k] = toFirestoreValue(val[k]);
      }
    });
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(obj) {
  const fields = {};
  Object.keys(obj || {}).forEach((k) => {
    if (obj[k] !== undefined) {
      fields[k] = toFirestoreValue(obj[k]);
    }
  });
  return fields;
}

export async function fsGetDoc(docPath) {
  const sa = getServiceAccountConfig();
  if (!sa) return null;
  const token = await getGoogleAccessToken();
  const cleanPath = String(docPath || '').replace(/^\/+|\/+$/g, '');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents/${cleanPath}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });

  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Firestore GET ${res.status}`);
  }

  const out = {};
  const fields = data.fields || {};
  Object.keys(fields).forEach((k) => {
    out[k] = fromFirestoreValue(fields[k]);
  });
  return out;
}

export async function fsPatchDoc(docPath, dataObj) {
  const sa = getServiceAccountConfig();
  if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON não configurada.');
  const token = await getGoogleAccessToken();
  const cleanPath = String(docPath || '').replace(/^\/+|\/+$/g, '');
  const keys = Object.keys(dataObj || {}).filter((k) => dataObj[k] !== undefined);
  const maskParams = keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents/${cleanPath}?${maskParams}`;

  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields: toFirestoreFields(dataObj) })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Firestore PATCH ${res.status}`);
  }
  return data;
}

export async function fsCommit(writes) {
  const sa = getServiceAccountConfig();
  if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON não configurada.');
  const token = await getGoogleAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents:commit`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ writes })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Firestore commit ${res.status}`);
  }
  return data;
}

export function getDocResourceName(docPath) {
  const sa = getServiceAccountConfig();
  if (!sa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON não configurada.');
  const cleanPath = String(docPath || '').replace(/^\/+|\/+$/g, '');
  return `projects/${sa.projectId}/databases/(default)/documents/${cleanPath}`;
}
