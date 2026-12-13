/**
 * Verificação de Firebase ID Token (Admin) sem dependências externas (ESM - frontend/api).
 * Valida assinatura e expiração diretamente no Google Identity Toolkit.
 */
export async function verifyFirebaseAdmin(req) {
  const authHeader = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "").trim();
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Autenticação de administrador obrigatória." };
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length < 20) {
    return { ok: false, status: 401, error: "Token de administrador inválido." };
  }

  const firebaseApiKey = (
    process.env.FIREBASE_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ""
  ).trim();

  if (!firebaseApiKey) {
    return { ok: false, status: 500, error: "FIREBASE_API_KEY não configurada no servidor." };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      }
    );

    if (!res.ok) {
      return { ok: false, status: 401, error: "Sessão de administrador inválida ou expirada." };
    }

    const data = await res.json().catch(() => ({}));
    const user = Array.isArray(data.users) ? data.users[0] : null;
    if (!user || !user.localId) {
      return { ok: false, status: 401, error: "Usuário administrador não encontrado." };
    }

    // Se ADMIN_EMAILS estiver definida na Vercel, restringe aos e-mails listados
    const allowedEmailsRaw = (process.env.ADMIN_EMAILS || "").trim();
    if (allowedEmailsRaw) {
      const allowedSet = new Set(
        allowedEmailsRaw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)
      );
      if (!allowedSet.has(String(user.email || "").toLowerCase())) {
        return { ok: false, status: 403, error: "Acesso negado para este usuário." };
      }
    }

    return { ok: true, uid: user.localId, email: user.email || "" };
  } catch (err) {
    console.error("[AUTH] Erro ao validar token Firebase:", err);
    return { ok: false, status: 500, error: "Erro ao validar autenticação." };
  }
}

function extractHostname(rawUrl) {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isAllowedOrigin(req) {
  const origin = String((req.headers && req.headers.origin) || "").trim();
  const referer = String((req.headers && req.headers.referer) || "").trim();
  const secFetchSite = String((req.headers && req.headers["sec-fetch-site"]) || "").trim().toLowerCase();
  const hasAuthHeader = Boolean(req.headers && (req.headers.authorization || req.headers.Authorization));
  const check = origin || referer;

  if (!check) {
    // Permite requisições same-origin sem Origin ou chamadas autenticadas com Bearer token
    return secFetchSite === "same-origin" || hasAuthHeader;
  }

  const hostname = extractHostname(check);
  if (!hostname) return false;

  const customHosts = String(process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((entry) => {
      const trimmed = entry.trim().toLowerCase();
      if (!trimmed) return "";
      return trimmed.includes("://") ? extractHostname(trimmed) : trimmed.replace(/^www\./, "");
    })
    .filter(Boolean);

  if (customHosts.some((allowed) => hostname === allowed || hostname === `www.${allowed}`)) {
    return true;
  }

  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "fotoselecao.com.br" ||
    hostname === "www.fotoselecao.com.br" ||
    /^fotoselecao(-[a-z0-9-]+)?\.vercel\.app$/.test(hostname)
  );
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
