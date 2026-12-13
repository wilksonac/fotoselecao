/**
 * Vercel Serverless Function - Proxy Seguro para Mercado Pago (PIX)
 * O token MERCADO_PAGO_ACCESS_TOKEN fica exclusivamente nas variáveis privadas do servidor (Vercel).
 */
import { verifyFirebaseAdmin, isAllowedOrigin } from "./_verifyAdmin.js";
import { fsGetDoc, isFirestoreAdminConfigured } from "./_firestoreAdmin.js";

async function resolvePhotographerMpToken(photographerId) {
  const cleanUid = String(photographerId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleanUid || !isFirestoreAdminConfigured()) return "";
  try {
    const privDoc = await fsGetDoc(`photographers/${cleanUid}/private/integrations`);
    const privToken = String(privDoc?.mercado_pago_token || "").trim();
    if (privToken) return privToken;
    // Fallback transitório caso um fotógrafo legado ainda não tenha logado para auto-migrar
    const pubDoc = await fsGetDoc(`photographers/${cleanUid}`);
    return String(pubDoc?.mercado_pago_token || "").trim();
  } catch (err) {
    console.warn("[API/MERCADOPAGO] Erro ao ler token privado do fotógrafo:", err?.message);
    return "";
  }
}

function pickPublicPaymentStatus(data) {
  return {
    id: data.id,
    status: data.status,
    status_detail: data.status_detail,
    date_approved: data.date_approved || null,
    date_of_expiration: data.date_of_expiration || null,
    transaction_amount: data.transaction_amount
  };
}

function pickPublicPixCreate(data) {
  const tx = (data.point_of_interaction && data.point_of_interaction.transaction_data) || {};
  return {
    id: data.id,
    status: data.status,
    status_detail: data.status_detail,
    date_of_expiration: data.date_of_expiration || null,
    transaction_amount: data.transaction_amount,
    point_of_interaction: {
      transaction_data: {
        qr_code_base64: tx.qr_code_base64 || null,
        qr_code: tx.qr_code || "",
        ticket_url: tx.ticket_url || null
      }
    }
  };
}

export default async function handler(req, res) {
  const isSearchApproved = req.method === "GET" && req.query?.action === "searchApproved";

  let adminCheck = { ok: false };
  if (isSearchApproved) {
    adminCheck = await verifyFirebaseAdmin(req);
    if (!adminCheck.ok) {
      return res.status(adminCheck.status).json({ message: adminCheck.error });
    }
  } else {
    if (!isAllowedOrigin(req)) {
      return res.status(403).json({ message: "Origem não autorizada." });
    }
    if (req.headers && (req.headers.authorization || req.headers.Authorization)) {
      adminCheck = await verifyFirebaseAdmin(req);
    }
  }

  const parsedBody =
    req.method === "POST"
      ? (typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {}))
      : {};
  const targetPhotographerId = String(
    (isSearchApproved ? adminCheck.uid : null) ||
    parsedBody.photographerId ||
    req.query?.photographerId ||
    (adminCheck.ok ? adminCheck.uid : "") ||
    ""
  ).trim();

  const privateToken = targetPhotographerId
    ? await resolvePhotographerMpToken(targetPhotographerId)
    : "";

  const headerToken = (adminCheck.ok || isAllowedOrigin(req)) ? String(req.headers["x-mp-token"] || "").trim() : "";
  const envToken = (
    process.env.MERCADO_PAGO_ACCESS_TOKEN ||
    process.env.VITE_MERCADO_PAGO_ACCESS_TOKEN ||
    ""
  ).trim();
  const accessToken = privateToken || headerToken || envToken;

  if (!accessToken) {
    return res.status(500).json({
      message:
        "Token do Mercado Pago do fotógrafo não encontrado no servidor. Verifique FIREBASE_SERVICE_ACCOUNT_JSON na Vercel e o token salvo no painel do fotógrafo."
    });
  }

  // GET /api/mercadopago?action=searchApproved&limit=100 -> Listar PIX aprovados recentes (SOMENTE ADMIN)
  if (isSearchApproved) {
    const limit = Math.min(100, Math.max(10, parseInt(req.query?.limit || "100", 10) || 100));
    try {
      const mpRes = await fetch(
        `https://api.mercadopago.com/v1/payments/search?sort=date_approved&criteria=desc&status=approved&limit=${limit}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json"
          }
        }
      );
      const data = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok) {
        return res.status(mpRes.status).json({ message: data.message || "Erro ao buscar pagamentos PIX." });
      }
      const results = (Array.isArray(data.results) ? data.results : []).map((p) => ({
        paymentId: p.id,
        status: p.status,
        paymentMethodId: p.payment_method_id,
        externalReference: p.external_reference || "",
        amount: p.transaction_amount,
        dateApproved: p.date_approved || p.date_last_updated || p.date_created || null,
        payerEmail: p.payer?.email || ""
      }));
      return res.status(200).json({ results });
    } catch (err) {
      console.error("[API/MERCADOPAGO] Erro ao buscar PIX aprovados:", err);
      return res.status(500).json({ message: "Erro interno ao sincronizar pagamentos PIX." });
    }
  }

  // GET /api/mercadopago?paymentId=123456 -> Consultar status de uma cobrança PIX
  if (req.method === "GET") {
    const paymentId = String(req.query?.paymentId || "").trim();
    if (!paymentId || !/^\d+$/.test(paymentId)) {
      return res.status(400).json({ message: "paymentId inválido ou não informado." });
    }

    try {
      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        }
      });

      const data = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok) {
        return res.status(mpRes.status).json({ message: data.message || "Erro ao consultar pagamento." });
      }
      return res.status(200).json(pickPublicPaymentStatus(data));
    } catch (err) {
      console.error("[API/MERCADOPAGO] Erro ao consultar status:", err);
      return res.status(500).json({ message: "Erro interno ao consultar status do PIX." });
    }
  }

  // POST /api/mercadopago -> Criar nova cobrança PIX
  if (req.method === "POST") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const numericAmount = parseFloat(body.transaction_amount);

      if (isNaN(numericAmount) || numericAmount <= 0 || numericAmount > 50000) {
        return res.status(400).json({ message: "Valor da cobrança PIX inválido." });
      }

      const payer = body.payer || {};
      const identification = payer.identification || {};

      const payload = {
        transaction_amount: Number(numericAmount.toFixed(2)),
        description: String(body.description || "Fotos Extras").slice(0, 100),
        payment_method_id: "pix",
        payer: {
          email: String(payer.email || "cliente.pagador@gmail.com").trim().toLowerCase(),
          first_name: String(payer.first_name || "Cliente").slice(0, 60),
          last_name: String(payer.last_name || "Fotos").slice(0, 60),
          identification: {
            type: "CPF",
            number: String(identification.number || "19119119100").replace(/\D/g, "") || "19119119100"
          }
        },
        external_reference: String(body.external_reference || `extra_${Date.now()}`).slice(0, 120)
      };

      const idempotencyKey =
        req.headers["x-idempotency-key"] ||
        `pix_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      const mpRes = await fetch("https://api.mercadopago.com/v1/payments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          "X-Idempotency-Key": String(idempotencyKey)
        },
        body: JSON.stringify(payload)
      });

      const data = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok) {
        return res.status(mpRes.status).json({
          message: data.message || "Erro ao criar cobrança PIX.",
          cause: Array.isArray(data.cause) ? data.cause.slice(0, 2) : undefined
        });
      }
      return res.status(200).json(pickPublicPixCreate(data));
    } catch (err) {
      console.error("[API/MERCADOPAGO] Erro ao criar cobrança PIX:", err);
      return res.status(500).json({ message: "Erro interno ao criar cobrança PIX." });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ message: "Method not allowed" });
}
