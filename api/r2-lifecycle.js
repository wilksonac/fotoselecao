/**
 * Motor Automático de Retenção, Congelamento e Limpeza no Cloudflare R2 (FOTOSELECAO)
 * Roda 1x por dia via Vercel Cron (06:00 UTC / 03:00 BRT) ou sob demanda (POST com dryRun=true|false).
 *
 * Regras oficiais:
 *  1) Assinante Mensal ('storage' / 'hybrid'):
 *     - Em dia e dentro do espaço pago: NÃO expira e NÃO limpa nada.
 *     - Parou de pagar (paid_until vencido > 5 dias): congela conta por 6 meses (180 dias).
 *     - Após 6 meses congelado: expira e limpa todos os objetos de `photographers/{uid}/eventos/` no R2.
 *  2) Créditos Avulsos ('credits'):
 *     - Material fica disponível por 12 meses (365 dias).
 *     - Após 12 meses: galeria congela (`frozen_at`), podendo ser descongelada pagando valor menor (30% em créditos).
 *     - Após 6 meses congelada (180 dias): expira e limpa `photographers/{uid}/eventos/{eventId}/` no R2.
 */
const crypto = require('crypto');
const { verifyFirebaseAdmin } = require('./_verifyAdmin');
const { fsListCollection, fsPatchDoc } = require('./_firestoreRest');

const EMPTY_PAYLOAD_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const DAY_MS = 86400000;
const MONTHLY_GRACE_DAYS = 5;
const FREEZE_DAYS = 180;        // 6 meses congelado
const CREDITS_ACTIVE_DAYS = 365; // 12 meses disponível no modo créditos

function rfc3986Encode(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodeS3Key(key) {
  return String(key || '').split('/').filter(Boolean).map(rfc3986Encode).join('/');
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function hmacHex(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest('hex');
}

function getAmzDates(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function getSigningKey(secretAccessKey, dateStamp, region = 'auto', service = 's3') {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

function getR2Config() {
  return {
    accountId: String(process.env.R2_ACCOUNT_ID || '').trim(),
    accessKeyId: String(process.env.R2_ACCESS_KEY_ID || '').trim(),
    secretAccessKey: String(process.env.R2_SECRET_ACCESS_KEY || '').trim(),
    bucketName: String(process.env.R2_BUCKET_NAME || '').trim(),
  };
}

async function signedR2Request({ cfg, method, canonicalUri, queryPairs = [] }) {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const { amzDate, dateStamp } = getAmzDates();
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const sortedQuery = [...queryPairs].sort((a, b) => a[0].localeCompare(b[0]));
  const canonicalQueryString = sortedQuery.map(([k, v]) => `${rfc3986Encode(k)}=${rfc3986Encode(v)}`).join('&');

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${EMPTY_PAYLOAD_HASH}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    EMPTY_PAYLOAD_HASH,
  ].join('\n');

  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = getSigningKey(cfg.secretAccessKey, dateStamp);
  const signature = hmacHex(signingKey, stringToSign);
  const auth = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${canonicalUri}${canonicalQueryString ? `?${canonicalQueryString}` : ''}`;
  return fetch(url, {
    method,
    headers: {
      Authorization: auth,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': EMPTY_PAYLOAD_HASH,
    },
  });
}

async function listR2KeysByPrefix(cfg, prefix) {
  const keys = [];
  let continuationToken = '';
  const canonicalUri = `/${rfc3986Encode(cfg.bucketName)}`;

  do {
    const qp = [
      ['list-type', '2'],
      ['prefix', prefix],
    ];
    if (continuationToken) qp.push(['continuation-token', continuationToken]);
    const res = await signedR2Request({ cfg, method: 'GET', canonicalUri, queryPairs: qp });
    if (!res.ok) throw new Error(`R2 ListObjectsV2 falhou (${res.status}) para ${prefix}`);
    const xml = await res.text();
    const keyMatches = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)];
    for (const m of keyMatches) keys.push(m[1]);
    const nextMatch = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
    continuationToken = nextMatch ? nextMatch[1] : '';
  } while (continuationToken);

  return keys;
}

async function purgeR2Prefix(cfg, prefix, dryRun = false) {
  if (!cfg.accountId || !cfg.accessKeyId || !cfg.secretAccessKey || !cfg.bucketName) {
    return { deleted: 0, skipped: true, reason: 'R2 não configurado' };
  }
  const keys = await listR2KeysByPrefix(cfg, prefix);
  if (dryRun || keys.length === 0) {
    return { deleted: keys.length, dryRun };
  }
  let deleted = 0;
  for (const key of keys) {
    const canonicalUri = `/${rfc3986Encode(cfg.bucketName)}/${encodeS3Key(key)}`;
    const res = await signedR2Request({ cfg, method: 'DELETE', canonicalUri });
    if (res.ok || res.status === 404) deleted += 1;
  }
  return { deleted };
}

function parseDateSafe(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  let dryRun = false;
  if (req.method === 'POST') {
    const auth = await verifyFirebaseAdmin(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    dryRun = Boolean(body.dryRun);
  } else {
    const cronSecret = String(process.env.CRON_SECRET || '').trim();
    if (cronSecret && String(req.headers.authorization || '') !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: 'Unauthorized cron invocation' });
    }
  }

  try {
    const cfg = getR2Config();
    const now = new Date();
    const nowIso = now.toISOString();

    const [photographers, eventos] = await Promise.all([
      fsListCollection('photographers'),
      fsListCollection('eventos'),
    ]);

    const photographersByUid = {};
    for (const p of photographers) photographersByUid[p.uid || p._id] = p;

    const report = {
      dryRun,
      checkedPhotographers: photographers.length,
      checkedEvents: eventos.length,
      frozenAccounts: [],
      purgedAccounts: [],
      frozenGalleries: [],
      purgedGalleries: [],
    };

    // 1. CONTAS MENSAIS ('storage' / 'hybrid'): só congela se parou de pagar; limpa R2 após 6 meses congelado
    for (const p of photographers) {
      const uid = p.uid || p._id;
      const mode = p.billing_mode || 'storage';
      if (mode === 'credits') continue;
      if (p.subscription_status === 'purged') continue;
      if (!p.plan || p.plan === 'starter') continue; // Starter grátis não tem mensalidade vencida

      const paidUntil = parseDateSafe(p.paid_until);
      if (p.subscription_status === 'frozen' || p.frozen_at) {
        const frozenAt = parseDateSafe(p.frozen_at) || now;
        const frozenDays = Math.floor((now.getTime() - frozenAt.getTime()) / DAY_MS);
        if (frozenDays >= FREEZE_DAYS) {
          const purgeRes = await purgeR2Prefix(cfg, `photographers/${uid}/eventos/`, dryRun);
          if (!dryRun) {
            await fsPatchDoc(`photographers/${uid}`, {
              subscription_status: 'purged',
              purged_at: nowIso,
              storage_used_bytes: 0,
              updated_at: nowIso,
            });
            for (const ev of eventos.filter((e) => e.owner_uid === uid && !e.storage_removido)) {
              await fsPatchDoc(`eventos/${ev._id}`, {
                lifecycle_status: 'purged',
                storage_removido: true,
                purged_at: nowIso,
              });
            }
          }
          report.purgedAccounts.push({ uid, email: p.email, frozenDays, r2Deleted: purgeRes.deleted });
        }
      } else if (paidUntil) {
        const overdueDays = Math.floor((now.getTime() - paidUntil.getTime()) / DAY_MS);
        if (overdueDays > MONTHLY_GRACE_DAYS) {
          if (!dryRun) {
            await fsPatchDoc(`photographers/${uid}`, {
              subscription_status: 'frozen',
              frozen_at: nowIso,
              updated_at: nowIso,
            });
          }
          report.frozenAccounts.push({ uid, email: p.email, overdueDays });
        }
      }
    }

    // 2. GALERIAS EM MODO CRÉDITOS: 12 meses ativas -> congelam por 6 meses (descongelamento com valor menor) -> limpam R2
    for (const ev of eventos) {
      if (ev.lifecycle_status === 'purged' || ev.storage_removido) continue;
      const uid = ev.owner_uid;
      if (!uid) continue;
      const owner = photographersByUid[uid];
      const mode = ev.billing_mode || owner?.billing_mode || 'storage';
      if (mode !== 'credits') continue;

      if (ev.lifecycle_status === 'frozen' || ev.frozen_at) {
        const frozenAt = parseDateSafe(ev.frozen_at) || now;
        const frozenDays = Math.floor((now.getTime() - frozenAt.getTime()) / DAY_MS);
        if (frozenDays >= FREEZE_DAYS) {
          const purgeRes = await purgeR2Prefix(cfg, `photographers/${uid}/eventos/${ev._id}/`, dryRun);
          if (!dryRun) {
            await fsPatchDoc(`eventos/${ev._id}`, {
              lifecycle_status: 'purged',
              storage_removido: true,
              purged_at: nowIso,
            });
          }
          report.purgedGalleries.push({ eventId: ev._id, uid, title: ev.titulo, frozenDays, r2Deleted: purgeRes.deleted });
        }
      } else {
        const baseDt = parseDateSafe(ev.renewed_at || ev.data_criacao || ev.created_at);
        if (!baseDt) continue;
        const expiresAt = parseDateSafe(ev.expires_at) || new Date(baseDt.getTime() + CREDITS_ACTIVE_DAYS * DAY_MS);
        if (now >= expiresAt) {
          const photoCount = Number(ev.total_fotos || (Array.isArray(ev.fotos) ? ev.fotos.length : 0));
          const unfreezeCredits = Math.max(50, Math.ceil(photoCount * 0.3));
          if (!dryRun) {
            await fsPatchDoc(`eventos/${ev._id}`, {
              lifecycle_status: 'frozen',
              frozen_at: nowIso,
              unfreeze_credits_cost: unfreezeCredits,
            });
          }
          report.frozenGalleries.push({ eventId: ev._id, uid, title: ev.titulo, unfreezeCredits });
        }
      }
    }

    return res.status(200).json({ ok: true, ...report });
  } catch (err) {
    console.error('[R2-LIFECYCLE] Erro:', err);
    return res.status(500).json({ error: err.message || 'Erro no ciclo de vida R2.' });
  }
};
