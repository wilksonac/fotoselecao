/**
 * Vercel Serverless Function — Cobrança Automática via PIX Mercado Pago para o SaaS FOTOSELECAO.
 * O token SAAS_MERCADO_PAGO_TOKEN fica exclusivamente nas variáveis privadas do servidor (Vercel),
 * nunca exposto no navegador dos fotógrafos.
 */
import { verifyFirebaseAdmin, isAllowedOrigin } from './_verifyAdmin.js';
import { fsGetDoc, fsPatchDoc, isFirestoreAdminConfigured } from './_firestoreAdmin.js';

const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;
const PLAN_STORAGE_BYTES = {
  pro: 5 * GB,
  studio: 20 * GB,
  master: 70 * GB
};

const SAAS_CATALOG = {
  plan: {
    pro: { label: 'Plano Pro 5 GB (30 dias)', amount: 19.5, planId: 'pro', credits: 0, storageBytes: 5 * GB },
    studio: { label: 'Plano Studio 20 GB (30 dias)', amount: 39.5, planId: 'studio', credits: 0, storageBytes: 20 * GB },
    master: { label: 'Plano Master 70 GB (30 dias)', amount: 59.5, planId: 'master', credits: 0, storageBytes: 70 * GB }
  },
  credits: {
    credits_1000: { label: 'Pack 1.000 créditos de fotos', amount: 11.9, planId: null, credits: 1000 },
    credits_3000: { label: 'Pack 3.000 créditos de fotos', amount: 15.9, planId: null, credits: 3000 },
    credits_8000: { label: 'Pack 8.000 créditos de fotos', amount: 35.9, planId: null, credits: 8000 },
    credits_15000: { label: 'Pack 15.000 créditos de fotos', amount: 59.9, planId: null, credits: 15000 }
  },
  face_credits: {
    face_1000: { label: 'Pack Facial 1.000 fotos (IA)', amount: 19.9, planId: null, credits: 1000 },
    face_3000: { label: 'Pack Facial 3.000 fotos (IA)', amount: 49.9, planId: null, credits: 3000 },
    face_5000: { label: 'Pack Facial 5.000 fotos (IA)', amount: 79.9, planId: null, credits: 5000 },
    face_15000: { label: 'Pack Facial 15.000 fotos (IA)', amount: 199.9, planId: null, credits: 15000 }
  }
};

/**
 * Carrega catálogo atualizado de `saas_settings/platform` (configurado no Super Admin),
 * fazendo fallback automático para `SAAS_CATALOG`.
 */
async function loadDynamicSaasCatalog() {
  const catalog = {
    plan: { ...SAAS_CATALOG.plan },
    credits: { ...SAAS_CATALOG.credits },
    face_credits: { ...SAAS_CATALOG.face_credits }
  };

  if (!isFirestoreAdminConfigured()) return catalog;
  try {
    const remote = await fsGetDoc('saas_settings/platform');
    if (!remote || typeof remote !== 'object') return catalog;

    if (remote.plans && typeof remote.plans === 'object') {
      ['pro', 'studio', 'master'].forEach((id) => {
        const rp = remote.plans[id];
        if (!rp || typeof rp !== 'object') return;
        const amount = Number(rp.priceMonthly);
        const storageMb = Number(rp.storageMb);
        catalog.plan[id] = {
          ...catalog.plan[id],
          label: `${rp.name || catalog.plan[id].label} (30 dias)`,
          amount: Number.isFinite(amount) && amount > 0 ? amount : catalog.plan[id].amount,
          storageBytes: Number.isFinite(storageMb) && storageMb > 0 ? Math.round(storageMb * MB) : catalog.plan[id].storageBytes
        };
      });
    }

    if (Array.isArray(remote.creditPacks)) {
      remote.creditPacks.forEach((pack) => {
        if (!pack?.id) return;
        const amount = Number(pack.price);
        const credits = Math.floor(Number(pack.credits) || 0);
        if (amount > 0 && credits > 0) {
          catalog.credits[String(pack.id)] = {
            label: `${pack.name || `Pack ${credits}`} créditos de fotos`,
            amount,
            planId: null,
            credits
          };
        }
      });
    }

    if (Array.isArray(remote.faceCreditPacks)) {
      remote.faceCreditPacks.forEach((pack) => {
        if (!pack?.id) return;
        const amount = Number(pack.price);
        const credits = Math.floor(Number(pack.credits) || 0);
        if (amount > 0 && credits > 0) {
          catalog.face_credits[String(pack.id)] = {
            label: `${pack.name || `Pack Facial ${credits}`} fotos (IA)`,
            amount,
            planId: null,
            credits
          };
        }
      });
    }
  } catch (err) {
    console.warn('[SAAS PIX] Falha ao ler catálogo dinâmico, usando padrão:', err?.message);
  }
  return catalog;
}

function getSaasMpToken() {
  return String(
    process.env.SAAS_MERCADO_PAGO_TOKEN ||
    process.env.MERCADO_PAGO_ACCESS_TOKEN ||
    ''
  ).trim();
}

export default async function handler(req, res) {
  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: 'Origem não autorizada.' });
  }

  const accessToken = getSaasMpToken();

  // GET /api/saas-pix?action=config -> informa se o PIX automático do SaaS está ativo (sem expor o token)
  if (req.method === 'GET' && req.query?.action === 'config') {
    return res.status(200).json({ autoPixEnabled: Boolean(accessToken) });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  if (!accessToken) {
    return res.status(503).json({
      error: 'PIX automático do SaaS não configurado (defina SAAS_MERCADO_PAGO_TOKEN na Vercel).',
      autoPixEnabled: false
    });
  }

  const authCheck = await verifyFirebaseAdmin(req);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error });
  }

  const body = req.body || {};
  const action = String(body.action || '').trim();

  // 1) Criar cobrança PIX automática no Mercado Pago do dono do SaaS
  if (action === 'create') {
    const type = String(body.type || '').trim();
    const itemId = String(body.itemId || '').trim();
    const dynamicCatalog = await loadDynamicSaasCatalog();
    const catalogItem = dynamicCatalog[type]?.[itemId];

    if (!catalogItem) {
      return res.status(400).json({ error: 'Plano ou pacote de créditos inválido.' });
    }

    const payerEmail = String(authCheck.email || body.payerEmail || 'fotografo@fotoselecao.com.br').trim();
    const payerName = String(body.payerName || 'Fotógrafo').trim();
    const nameParts = payerName.split(/\s+/);
    const firstName = nameParts[0] || 'Fotografo';
    const lastName = nameParts.slice(1).join(' ') || 'FOTOSELECAO';

    const expirationDate = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const externalReference = `saas|${authCheck.uid}|${type}|${itemId}`;
    const idempotencyKey = `saas-${authCheck.uid}-${type}-${itemId}-${Date.now()}`;

    try {
      const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          transaction_amount: Number(catalogItem.amount.toFixed(2)),
          description: `FOTO SELEÇÃO - ${catalogItem.label}`,
          payment_method_id: 'pix',
          date_of_expiration: expirationDate,
          external_reference: externalReference,
          payer: {
            email: payerEmail,
            first_name: firstName,
            last_name: lastName
          }
        })
      });

      const data = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok || !data?.id) {
        return res.status(mpRes.status || 500).json({
          error: data?.message || data?.cause?.[0]?.description || 'Não foi possível gerar o PIX no Mercado Pago.'
        });
      }

      const tx = data?.point_of_interaction?.transaction_data || {};
      return res.status(200).json({
        success: true,
        paymentId: String(data.id),
        status: data.status || 'pending',
        amount: Number(data.transaction_amount || catalogItem.amount),
        qrCode: tx.qr_code || '',
        qrCodeBase64: tx.qr_code_base64 || null,
        ticketUrl: tx.ticket_url || null,
        dateOfExpiration: data.date_of_expiration || expirationDate,
        type,
        itemId,
        label: catalogItem.label,
        planId: catalogItem.planId,
        creditsAmount: catalogItem.credits
      });
    } catch (err) {
      console.error('[SAAS PIX] Erro ao criar cobrança:', err);
      return res.status(500).json({ error: 'Erro de comunicação com o Mercado Pago.' });
    }
  }

  // 2) Consultar status do PIX no Mercado Pago e validar titularidade
  if (action === 'check') {
    const paymentId = String(body.paymentId || '').replace(/[^0-9]/g, '');
    if (!paymentId) {
      return res.status(400).json({ error: 'paymentId inválido.' });
    }

    try {
      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        }
      });

      const data = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok) {
        return res.status(mpRes.status || 500).json({ error: data?.message || 'Erro ao consultar status do PIX.' });
      }

      const extRef = String(data.external_reference || '');
      const [prefix, refUid, refType, refItemId] = extRef.split('|');
      if (prefix !== 'saas' || refUid !== authCheck.uid) {
        return res.status(403).json({ error: 'Este pagamento não pertence ao usuário autenticado.' });
      }

      const dynamicCatalog = await loadDynamicSaasCatalog();
      const catalogItem = dynamicCatalog[refType]?.[refItemId] || null;
      const isApproved = data.status === 'approved';
      let serverActivated = false;

      if (isApproved && catalogItem && isFirestoreAdminConfigured()) {
        const mpDocId = `mp_${data.id}`;
        const existingPay = await fsGetDoc(`saas_payments/${mpDocId}`);

        if (existingPay && existingPay.status === 'approved') {
          serverActivated = true;
        } else {
          const nowIso = new Date().toISOString();
          const currentProfile = (await fsGetDoc(`photographers/${authCheck.uid}`)) || {};
          const currentMode = String(currentProfile.billing_mode || 'storage');
          const currentPlan = String(currentProfile.plan || 'starter');
          const currentCredits = Math.max(0, Math.floor(Number(currentProfile.photo_credits_balance) || 0));
          const currentFaceCredits = Math.max(0, Math.floor(Number(currentProfile.face_credits_balance) || 0));

          // 1. Grava o recibo aprovado de forma idempotente (servidor autenticado via Service Account)
          await fsPatchDoc(`saas_payments/${mpDocId}`, {
            photographer_id: authCheck.uid,
            photographer_name: String(currentProfile.studio_name || currentProfile.nome || 'Fotógrafo'),
            photographer_email: String(currentProfile.email || authCheck.email || ''),
            type: refType,
            item_id: refItemId,
            item_label: catalogItem.label,
            plan_id: catalogItem.planId || '',
            credits_amount: Number(catalogItem.credits || 0),
            amount: Number(data.transaction_amount || catalogItem.amount || 0),
            status: 'approved',
            metodo: 'pix_auto',
            mp_payment_id: String(data.id),
            approved_at: data.date_approved || nowIso,
            created_at: nowIso
          });

          // 2. Libera o plano mensal, créditos de fotos ou créditos faciais diretamente no documento do fotógrafo
          if (refType === 'face_credits' && Number(catalogItem.credits) > 0) {
            await fsPatchDoc(`photographers/${authCheck.uid}`, {
              face_credits_balance: currentFaceCredits + Math.round(Number(catalogItem.credits)),
              last_auto_pix_id: mpDocId,
              updated_at: nowIso
            });
          } else if (refType === 'credits' && Number(catalogItem.credits) > 0) {
            const nextMode =
              currentMode === 'storage' && currentPlan === 'starter'
                ? 'credits'
                : currentMode === 'storage'
                ? 'hybrid'
                : currentMode;
            await fsPatchDoc(`photographers/${authCheck.uid}`, {
              photo_credits_balance: currentCredits + Math.round(Number(catalogItem.credits)),
              billing_mode: nextMode,
              last_auto_pix_id: mpDocId,
              updated_at: nowIso
            });
          } else if (refType === 'plan' && catalogItem.planId && (catalogItem.storageBytes || PLAN_STORAGE_BYTES[catalogItem.planId])) {
            const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
            const nextMode = currentMode === 'credits' ? 'hybrid' : currentMode;
            await fsPatchDoc(`photographers/${authCheck.uid}`, {
              plan: catalogItem.planId,
              storage_limit_bytes: catalogItem.storageBytes || PLAN_STORAGE_BYTES[catalogItem.planId],
              billing_mode: nextMode,
              plan_expires_at: expiresAt,
              last_auto_pix_id: mpDocId,
              updated_at: nowIso
            });
          }

          serverActivated = true;
        }
      }

      return res.status(200).json({
        success: true,
        paymentId: String(data.id),
        status: data.status || 'pending',
        isApproved,
        serverActivated,
        dateApproved: data.date_approved || null,
        amount: Number(data.transaction_amount || catalogItem?.amount || 0),
        type: refType,
        itemId: refItemId,
        label: catalogItem?.label || data.description || 'Assinatura FOTO SELEÇÃO',
        planId: catalogItem?.planId || null,
        creditsAmount: catalogItem?.credits || 0
      });
    } catch (err) {
      console.error('[SAAS PIX] Erro ao consultar status:', err);
      return res.status(500).json({ error: 'Erro ao consultar status do PIX.' });
    }
  }

  return res.status(400).json({ error: 'Ação inválida.' });
}
