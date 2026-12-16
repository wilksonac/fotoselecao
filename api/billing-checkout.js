/**
 * Checkout SaaS (Mercado Pago) + Descongelamento com Créditos — FOTOSELECAO
 * Permite ao fotógrafo autenticado:
 *  - Assinar / fazer upgrade de plano mensal (pro, studio, master)
 *  - Comprar pacote de créditos de fotos (credits_1000..credits_15000)
 *  - Comprar pacote de créditos faciais (face_1000..face_15000)
 *  - Descongelar uma galeria de créditos expirada após 12 meses pagando valor menor (30% em créditos, mín. 50)
 *    -> seja descontando do saldo de créditos já existente (`action: 'unfreeze_with_credits'`)
 *    -> ou gerando Pix/Checkout no Mercado Pago (`action: 'checkout'`)
 */
const { verifyFirebaseAdmin } = require('./_verifyAdmin');
const { fsGetDoc, fsPatchDoc } = require('./_firestoreRest');

const GB = 1024 * 1024 * 1024;
const CATALOG = {
  plan: {
    pro: { title: 'FOTOSELECAO — Plano Pro 5 GB (Mensal)', price: 19.5, storageLimitBytes: 5 * GB },
    studio: { title: 'FOTOSELECAO — Plano Studio 20 GB (Mensal)', price: 39.5, storageLimitBytes: 20 * GB },
    master: { title: 'FOTOSELECAO — Plano Master 70 GB (Mensal)', price: 79.5, storageLimitBytes: 70 * GB },
  },
  credits: {
    credits_1000: { title: 'FOTOSELECAO — Pack 1.000 Créditos', price: 11.9, credits: 1000 },
    credits_3000: { title: 'FOTOSELECAO — Pack 3.000 Créditos', price: 15.9, credits: 3000 },
    credits_8000: { title: 'FOTOSELECAO — Pack 8.000 Créditos', price: 35.9, credits: 8000 },
    credits_15000: { title: 'FOTOSELECAO — Pack 15.000 Créditos', price: 59.9, credits: 15000 },
  },
  face_credits: {
    face_1000: { title: 'FOTOSELECAO — Facial 1.000 Créditos', price: 19.9, credits: 1000 },
    face_3000: { title: 'FOTOSELECAO — Facial 3.000 Créditos', price: 49.9, credits: 3000 },
    face_5000: { title: 'FOTOSELECAO — Facial 5.000 Créditos', price: 79.9, credits: 5000 },
    face_15000: { title: 'FOTOSELECAO — Facial 15.000 Créditos', price: 199.9, credits: 15000 },
  },
};

function calcUnfreezeCredits(photoCount) {
  const n = Math.max(0, Math.floor(Number(photoCount) || 0));
  return Math.max(50, Math.ceil(n * 0.3));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const auth = await verifyFirebaseAdmin(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { action = 'checkout', kind, itemId, eventId } = body;
  const uid = auth.uid;

  try {
    // Ação direta: descongelar galeria usando saldo de créditos já existente (valor menor: 30%)
    if (action === 'unfreeze_with_credits') {
      if (!eventId) return res.status(400).json({ error: 'eventId é obrigatório.' });
      const [profile, evento] = await Promise.all([
        fsGetDoc(`photographers/${uid}`),
        fsGetDoc(`eventos/${eventId}`),
      ]);
      if (!profile) return res.status(404).json({ error: 'Perfil do fotógrafo não encontrado.' });
      if (!evento || evento.owner_uid !== uid) {
        return res.status(403).json({ error: 'Galeria não encontrada ou não pertence à sua conta.' });
      }
      if (evento.lifecycle_status === 'purged' || evento.storage_removido) {
        return res.status(400).json({ error: 'Esta galeria já expirou definitivamente após 6 meses congelada.' });
      }
      const photoCount = Number(evento.total_fotos || (Array.isArray(evento.fotos) ? evento.fotos.length : 0));
      const costCredits = calcUnfreezeCredits(photoCount);
      const balance = Number(profile.photo_credits_balance || 0);
      if (balance < costCredits) {
        return res.status(400).json({
          error: `Saldo insuficiente. Necessário ${costCredits} créditos para descongelar (saldo atual: ${balance}).`,
          neededCredits: costCredits,
          currentBalance: balance,
        });
      }

      const now = new Date();
      const nextExpire = new Date(now.getTime() + 365 * 86400000).toISOString();
      await Promise.all([
        fsPatchDoc(`photographers/${uid}`, {
          photo_credits_balance: balance - costCredits,
          photo_credits_used: Number(profile.photo_credits_used || 0) + costCredits,
          updated_at: now.toISOString(),
        }),
        fsPatchDoc(`eventos/${eventId}`, {
          lifecycle_status: 'active',
          frozen_at: null,
          renewed_at: now.toISOString(),
          expires_at: nextExpire,
          unfreeze_credits_paid: costCredits,
        }),
      ]);

      return res.status(200).json({
        ok: true,
        eventId,
        creditsSpent: costCredits,
        newBalance: balance - costCredits,
        expiresAt: nextExpire,
      });
    }

    // Checkout Mercado Pago (plano, créditos ou descongelamento avulso)
    const mpToken = String(process.env.MP_PLATFORM_ACCESS_TOKEN || '').trim();
    if (!mpToken) {
      return res.status(500).json({ error: 'MP_PLATFORM_ACCESS_TOKEN não configurada no servidor.' });
    }

    let title = '';
    let price = 0;
    let extRef = '';

    if (kind === 'unfreeze_gallery') {
      if (!eventId) return res.status(400).json({ error: 'eventId é obrigatório.' });
      const evento = await fsGetDoc(`eventos/${eventId}`);
      if (!evento || evento.owner_uid !== uid) {
        return res.status(403).json({ error: 'Galeria não encontrada.' });
      }
      const photoCount = Number(evento.total_fotos || (Array.isArray(evento.fotos) ? evento.fotos.length : 0));
      const costCredits = calcUnfreezeCredits(photoCount);
      // Valor menor para descongelar (+12 meses): R$ 0,006 por crédito de descongelamento, mínimo R$ 5,90
      price = Math.max(5.9, Number((costCredits * 0.006).toFixed(2)));
      title = `FOTOSELECAO — Descongelar Galeria (+12 meses): ${evento.titulo || eventId}`;
      extRef = `fs:unfreeze_gallery:${uid}:${eventId}`;
    } else {
      const item = CATALOG[kind] && CATALOG[kind][itemId];
      if (!item) return res.status(400).json({ error: 'Plano ou pacote inválido.' });
      title = item.title;
      price = item.price;
      extRef = `fs:${kind}:${uid}:${itemId}`;
    }

    const appBaseUrl = String(process.env.APP_PUBLIC_URL || 'https://fotoselecao.com.br').replace(/\/+$/, '');
    const prefRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        items: [{ title, quantity: 1, currency_id: 'BRL', unit_price: price }],
        payer: { email: auth.email || undefined },
        external_reference: extRef,
        notification_url: `${appBaseUrl}/api/mercadopago-webhook`,
        back_urls: {
          success: `${appBaseUrl}/?billing=success`,
          pending: `${appBaseUrl}/?billing=pending`,
          failure: `${appBaseUrl}/?billing=failure`,
        },
        auto_return: 'approved',
      }),
    });

    const pref = await prefRes.json();
    if (!prefRes.ok || !pref.init_point) {
      return res.status(502).json({ error: pref.message || 'Erro ao criar checkout no Mercado Pago.' });
    }

    return res.status(200).json({
      ok: true,
      checkoutUrl: pref.init_point,
      preferenceId: pref.id,
      amount: price,
      externalReference: extRef,
    });
  } catch (err) {
    console.error('[BILLING-CHECKOUT] Erro:', err);
    return res.status(500).json({ error: err.message || 'Erro interno no checkout.' });
  }
};
