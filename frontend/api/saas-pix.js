/**
 * Vercel Serverless Function — Cobrança Automática via PIX Mercado Pago para o SaaS FOTOSELECAO.
 * O token SAAS_MERCADO_PAGO_TOKEN fica exclusivamente nas variáveis privadas do servidor (Vercel),
 * nunca exposto no navegador dos fotógrafos.
 */
import { verifyFirebaseAdmin, isAllowedOrigin } from './_verifyAdmin.js';

const SAAS_CATALOG = {
  plan: {
    pro: { label: 'Plano Pro 5 GB (30 dias)', amount: 19.5, planId: 'pro', credits: 0 },
    studio: { label: 'Plano Studio 20 GB (30 dias)', amount: 39.5, planId: 'studio', credits: 0 },
    master: { label: 'Plano Master 70 GB (30 dias)', amount: 59.5, planId: 'master', credits: 0 }
  },
  credits: {
    credits_1000: { label: 'Pack 1.000 créditos de fotos', amount: 11.9, planId: null, credits: 1000 },
    credits_3000: { label: 'Pack 3.000 créditos de fotos', amount: 15.9, planId: null, credits: 3000 },
    credits_8000: { label: 'Pack 8.000 créditos de fotos', amount: 35.9, planId: null, credits: 8000 },
    credits_15000: { label: 'Pack 15.000 créditos de fotos', amount: 59.9, planId: null, credits: 15000 }
  }
};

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
    const catalogItem = SAAS_CATALOG[type]?.[itemId];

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
          description: `FOTOSELECAO - ${catalogItem.label}`,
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

      const catalogItem = SAAS_CATALOG[refType]?.[refItemId] || null;
      const isApproved = data.status === 'approved';

      return res.status(200).json({
        success: true,
        paymentId: String(data.id),
        status: data.status || 'pending',
        isApproved,
        dateApproved: data.date_approved || null,
        amount: Number(data.transaction_amount || catalogItem?.amount || 0),
        type: refType,
        itemId: refItemId,
        label: catalogItem?.label || data.description || 'Assinatura FOTOSELECAO',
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
