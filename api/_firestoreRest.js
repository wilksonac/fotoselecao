/**
 * Cliente Firestore REST leve (zero dependências externas) para Webhooks e Crons na Vercel.
 * Usa `FIREBASE_SERVICE_ACCOUNT_JSON` (Service Account do Firebase) para assinar JWT RS256
 * e obter OAuth2 Access Token do Google sem precisar instalar `firebase-admin`.
 */
const crypto = require('crypto');

let cachedToken = null;
let cachedExp = 0;

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function getProjectId(sa) {
  return (
    (sa && sa.project_id) ||
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
}

async function getServerAccessToken() {
  if (cachedToken && Date.now() < cachedExp) {
    return cachedToken;
  }
  const rawSa = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawSa) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON não configurada nas variáveis de ambiente da Vercel.');
  }
  const sa = JSON.parse(rawSa);
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const sig = signer.sign(sa.private_key, 'base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const jwt = `${unsigned}.${sig}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Falha ao autenticar Service Account no Google OAuth2 (${res.status})`);
  }
  cachedToken = { token: data.access_token, projectId: getProjectId(sa) };
  cachedExp = Date.now() + (Number(data.expires_in || 3600) - 120) * 1000;
  return cachedToken;
}

function decodeFsValue(val) {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(decodeFsValue);
  if ('mapValue' in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = decodeFsValue(v);
    }
    return out;
  }
  return null;
}

function encodeFsValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(encodeFsValue) } };
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      fields[k] = encodeFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function fsGetDoc(path) {
  const { token, projectId } = await getServerAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore GET ${path} falhou (${res.status})`);
  const raw = await res.json();
  const parsed = {};
  for (const [k, v] of Object.entries(raw.fields || {})) {
    parsed[k] = decodeFsValue(v);
  }
  parsed._id = (raw.name || '').split('/').pop();
  return parsed;
}

async function fsListCollection(colPath) {
  const { token, projectId } = await getServerAccessToken();
  const docs = [];
  let pageToken = '';
  do {
    const qs = new URLSearchParams({ pageSize: '100' });
    if (pageToken) qs.set('pageToken', pageToken);
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${colPath}?${qs}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Firestore LIST ${colPath} falhou (${res.status})`);
    const payload = await res.json();
    for (const raw of payload.documents || []) {
      const parsed = {};
      for (const [k, v] of Object.entries(raw.fields || {})) {
        parsed[k] = decodeFsValue(v);
      }
      parsed._id = (raw.name || '').split('/').pop();
      docs.push(parsed);
    }
    pageToken = payload.nextPageToken || '';
  } while (pageToken);
  return docs;
}

async function fsPatchDoc(path, dataObj) {
  const { token, projectId } = await getServerAccessToken();
  const fieldPaths = Object.keys(dataObj);
  const qs = fieldPaths.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}?${qs}`;
  const fields = {};
  for (const [k, v] of Object.entries(dataObj)) {
    fields[k] = encodeFsValue(v);
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Firestore PATCH ${path} falhou (${res.status}): ${txt.slice(0, 200)}`);
  }
  return true;
}

module.exports = { fsGetDoc, fsListCollection, fsPatchDoc };
