/**
 * Webhook Oficial do Mercado Pago — Upgrade Automático de Planos, Créditos e Descongelamento (FOTOSELECAO)
 * - Valida o pagamento consultando diretamente `GET https://api.mercadopago.com/v1/payments/{id}`
 * - Garante idempotência via `platform_payments/{paymentId}` no Firestore
 * - Atualiza automaticamente `photographers/{uid}` (plano, storage_limit_bytes, paid_until, frozen_at=null)
 *   ou descongela a galeria (`eventos/{eventId}`) por mais 12 meses!
 */
const { fsGetDoc, fsPatchDoc } = require('./_firestoreRest');

const GB = 1024 * 1024 * 1024;
const PLAN_LIMITS = {
  pro: { storageLimitBytes: 5 * GB, days: 30 },
  studio: { storageLimitBytes: 20 * GB, days: 30 },
  master: { storageLimitBytes: 70 * GB, days: 30 },
};
const CREDIT_PACK_AMOUNTS = {
  credits_1000: 1000,
  credits_3000: 3000,
  credits_8000: 8000,
  credits_15000: 15000,
};
const FACE_PACK_AMOUNTS = {
  face_1000: 1000,
  face_3000: 3000,
  face_5000: 5000,
  face_15000: 15000,
};

module.exports = async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const mpToken = String(process.env.MP_PLATFORM_ACCESS_TOKEN || '').trim();
  if (!mpToken) {
    return res.status(500).json({ error: 'MP_PLATFORM_ACCESS_TOKEN não configurada.' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const topic = body.type || body.topic || req.query?.type || req.query?.topic || '';
  const paymentId = String(body?.data?.id || req.query?.['data.id'] || req.query?.id || '').trim();

  if (!paymentId || (topic && !String(topic).includes('payment'))) {
    return res.status(200).json({ ok: true, ignored: true });
  }

  try {
    // 1. Consulta o pagamento real na API do Mercado Pago (nunca confia só no payload)
    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${mpToken}`, Accept: 'application/json' },
    });
    if (!mpRes.ok) {
      return res.status(200).json({ ok: false, error: `Mercado Pago retornou ${mpRes.status}` });
    }
    const payment = await mpRes.json();
    if (payment.status !== 'approved') {
      return res.status(200).json({ ok: true, status: payment.status, ignored: true });
    }

    const extRef = String(payment.external_reference || '').trim();
    const parts = extRef.split(':');
    if (parts.length < 4 || parts[0] !== 'fs') {
      return res.status(200).json({ ok: true, ignored: true, reason: 'external_reference não é da plataforma' });
    }

    // 2. Idempotência: evita creditar 2x se o Mercado Pago reenviar o webhook
    const already = await fsGetDoc(`platform_payments/${paymentId}`);
    if (already && already.processed) {
      return res.status(200).json({ ok: true, duplicate: true });
    }

    const [, kind, uid, itemId] = parts;
    const now = new Date();
    const nowIso = now.toISOString();

    if (kind === 'plan' && PLAN_LIMITS[itemId]) {
      const cfg = PLAN_LIMITS[itemId];
      const profile = (await fsGetDoc(`photographers/${uid}`)) || {};
      const currentPaidUntil = profile.paid_until ? new Date(profile.paid_until) : null;
      const base = currentPaidUntil && currentPaidUntil > now ? currentPaidUntil : now;
      const nextPaidUntil = new Date(base.getTime() + cfg.days * 86400000).toISOString();

      await fsPatchDoc(`photographers/${uid}`, {
        plan: itemId,
        storage_limit_bytes: cfg.storageLimitBytes,
        billing_mode: profile.billing_mode === 'credits' ? 'hybrid' : (profile.billing_mode || 'storage'),
        subscription_status: 'active',
        paid_until: nextPaidUntil,
        frozen_at: null,
        updated_at: nowIso,
      });
    } else if (kind === 'credits' && CREDIT_PACK_AMOUNTS[itemId]) {
      const profile = (await fsGetDoc(`photographers/${uid}`)) || {};
      const nextBalance = Number(profile.photo_credits_balance || 0) + CREDIT_PACK_AMOUNTS[itemId];
      await fsPatchDoc(`photographers/${uid}`, {
        photo_credits_balance: nextBalance,
        updated_at: nowIso,
      });
    } else if (kind === 'face_credits' && FACE_PACK_AMOUNTS[itemId]) {
      const profile = (await fsGetDoc(`photographers/${uid}`)) || {};
      const nextFace = Number(profile.face_credits_balance || 0) + FACE_PACK_AMOUNTS[itemId];
      await fsPatchDoc(`photographers/${uid}`, {
        face_credits_balance: nextFace,
        updated_at: nowIso,
      });
    } else if (kind === 'unfreeze_gallery' && itemId) {
      const nextExpire = new Date(now.getTime() + 365 * 86400000).toISOString();
      await fsPatchDoc(`eventos/${itemId}`, {
        lifecycle_status: 'active',
        frozen_at: null,
        renewed_at: nowIso,
        expires_at: nextExpire,
        last_unfreeze_payment_id: paymentId,
      });
    } else {
      return res.status(200).json({ ok: true, ignored: true, reason: 'kind/itemId desconhecido' });
    }

    await fsPatchDoc(`platform_payments/${paymentId}`, {
      processed: true,
      kind,
      uid,
      itemId,
      amount: Number(payment.transaction_amount || 0),
      processed_at: nowIso,
    });

    return res.status(200).json({ ok: true, applied: { kind, uid, itemId, paymentId } });
  } catch (err) {
    console.error('[MP-WEBHOOK] Erro:', err);
    return res.status(500).json({ error: err.message || 'Erro ao processar webhook' });
  }
};
