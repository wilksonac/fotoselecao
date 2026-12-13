/**
 * Catálogo central de planos do FOTOSELECAO (SaaS Multi-Fotógrafo).
 * Cada fotógrafo possui `plan` ("starter" | "pro" | "studio") e opcionalmente
 * `plan_overrides` no documento `photographers/{uid}` para liberações manuais.
 */

export const MB = 1024 * 1024;
export const GB = 1024 * 1024 * 1024;

export const DEFAULT_SUPER_ADMIN_EMAILS = ['wilkson@gmail.com'];

export function getSuperAdminEmails() {
  const fromEnv = String(import.meta.env?.VITE_SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_SUPER_ADMIN_EMAILS, ...fromEnv]));
}

export function isSuperAdminEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return getSuperAdminEmails().includes(normalized);
}

export const PLANS = {
  starter: {
    id: 'starter',
    name: 'Starter',
    badge: 'Gratuito',
    tagline: 'Ideal para começar e testar a plataforma',
    priceMonthly: 0,
    priceLabel: 'Grátis',
    storageLimitBytes: 500 * MB, // 500 MB
    storageLabel: '500 MB',
    maxActiveGalleries: 3,
    features: {
      customBranding: false,      // Logo e cores personalizadas
      onlinePayment: false,       // Mercado Pago (Pix / Cartão) para fotos extras e álbum
      emailNotifications: false,  // E-mails automáticos (Brevo)
      officialWhatsApp: false,    // WhatsApp API Oficial (Meta)
      turmaMode: false,           // Modo Turma / Formatura + importação em lote
      faceRecognition: false,     // Reconhecimento Facial (Selfie)
      albumSelection: false       // Seleção de Álbum separada
    },
    highlights: [
      'Até 3 galerias ativas simultâneas',
      '500 MB de armazenamento rápido (R2)',
      'Marca d’água personalizável em texto',
      'Link mágico e envio pelo WhatsApp Web',
      'Seleção com limite de fotos e extras'
    ]
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    badge: 'Mais Popular',
    tagline: 'Para fotógrafos de casamentos, ensaios e eventos',
    priceMonthly: 49.9,
    priceLabel: 'R$ 49,90/mês',
    storageLimitBytes: 3 * GB, // 3 GB
    storageLabel: '3 GB',
    maxActiveGalleries: 999,
    features: {
      customBranding: true,
      onlinePayment: true,
      emailNotifications: true,
      officialWhatsApp: false,
      turmaMode: false,
      faceRecognition: false,
      albumSelection: true
    },
    highlights: [
      'Galerias ativas ilimitadas',
      '3 GB de armazenamento rápido (R2)',
      'Sua logo e cores na galeria do cliente',
      'Cobrança automática de fotos extras (Pix/Mercado Pago)',
      'Seleção de Álbum + E-mails automáticos'
    ]
  },
  studio: {
    id: 'studio',
    name: 'Studio',
    badge: 'Completo',
    tagline: 'Para formaturas, grandes eventos e equipes',
    priceMonthly: 99.9,
    priceLabel: 'R$ 99,90/mês',
    storageLimitBytes: 10 * GB, // 10 GB
    storageLabel: '10 GB',
    maxActiveGalleries: 999,
    features: {
      customBranding: true,
      onlinePayment: true,
      emailNotifications: true,
      officialWhatsApp: true,
      turmaMode: true,
      faceRecognition: true,
      albumSelection: true
    },
    highlights: [
      'Tudo do plano Pro incluso',
      '10 GB de armazenamento rápido (R2)',
      'Modo Turma / Formatura + Importação de alunos',
      'Reconhecimento Facial (busca por selfie)',
      'Integração WhatsApp Oficial (Meta Cloud API)'
    ]
  }
};

export const PLAN_LIST = [PLANS.starter, PLANS.pro, PLANS.studio];

export const FEATURE_LABELS = {
  customBranding: {
    label: 'Marca Personalizada (Logo e Cores)',
    minPlan: 'Pro'
  },
  onlinePayment: {
    label: 'Pagamento Online (Mercado Pago / Pix)',
    minPlan: 'Pro'
  },
  emailNotifications: {
    label: 'Envio Automático de E-mails',
    minPlan: 'Pro'
  },
  albumSelection: {
    label: 'Seleção de Álbum Separada',
    minPlan: 'Pro'
  },
  turmaMode: {
    label: 'Modo Turma / Formatura',
    minPlan: 'Studio'
  },
  faceRecognition: {
    label: 'Reconhecimento Facial (Selfie)',
    minPlan: 'Studio'
  },
  officialWhatsApp: {
    label: 'WhatsApp Oficial (API Meta)',
    minPlan: 'Studio'
  }
};

/**
 * Resolve o plano efetivo de um fotógrafo considerando overrides manuais no Firestore.
 */
export function getPhotographerPlan(profile) {
  const planId = profile?.plan && PLANS[profile.plan] ? profile.plan : 'starter';
  const base = PLANS[planId];
  const overrides = profile?.plan_overrides || {};
  const featureOverrides = overrides.features || {};

  const storageLimitBytes =
    typeof profile?.storage_limit_bytes === 'number' && profile.storage_limit_bytes > 0
      ? profile.storage_limit_bytes
      : typeof overrides.storageLimitBytes === 'number' && overrides.storageLimitBytes > 0
      ? overrides.storageLimitBytes
      : base.storageLimitBytes;

  const maxActiveGalleries =
    typeof overrides.maxActiveGalleries === 'number' && overrides.maxActiveGalleries > 0
      ? overrides.maxActiveGalleries
      : base.maxActiveGalleries;

  return {
    ...base,
    storageLimitBytes,
    maxActiveGalleries,
    features: {
      ...base.features,
      ...featureOverrides
    }
  };
}

export function hasPlanFeature(profile, featureKey) {
  const effective = getPhotographerPlan(profile);
  return Boolean(effective.features?.[featureKey]);
}

export function formatBytes(bytes = 0) {
  const safe = Number(bytes) || 0;
  if (safe < 1024) return `${safe} B`;
  if (safe < MB) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < GB) return `${(safe / MB).toFixed(1)} MB`;
  return `${(safe / GB).toFixed(2)} GB`;
}

export function getStorageUsagePercent(usedBytes = 0, limitBytes = 1) {
  const safeLimit = Math.max(Number(limitBytes) || 1, 1);
  return Math.min(100, Math.round(((Number(usedBytes) || 0) / safeLimit) * 100));
}

export function slugifyStudioName(name = '') {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function createDefaultPhotographerProfile({ uid, email, displayName = '', studioName = '', whatsapp = '', plan = 'starter' }) {
  const resolvedStudio = (studioName || displayName || 'Meu Estúdio Fotográfico').trim();
  const resolvedPlan = PLANS[plan] ? plan : 'starter';
  return {
    uid,
    email: String(email || '').trim().toLowerCase(),
    nome: (displayName || resolvedStudio).trim(),
    studio_name: resolvedStudio,
    slug: slugifyStudioName(resolvedStudio) || `estudio-${String(uid || '').slice(0, 6)}`,
    logo_url: '',
    logo_storage_path: '',
    brand_color: '#1c1917',
    accent_color: '#d97706',
    watermark_text: resolvedStudio.toUpperCase(),
    telefone: whatsapp || '',
    whatsapp: String(whatsapp || '').replace(/\D/g, ''),
    instagram: '',
    endereco: '',
    plan: resolvedPlan,
    storage_used_bytes: 0,
    storage_limit_bytes: PLANS[resolvedPlan].storageLimitBytes,
    mercado_pago_token: '',
    mercado_pago_ativo: false,
    template_mensagem:
      'Oi, {nome}. Tudo bem?\n\nA galeria {titulo} já está disponível.\nO prazo para a seleção das fotos é dia {prazo}.\n\n{observacoes}Para acessar a galeria use os dados abaixo:\n\nLink de acesso: {link}\nE-mail: {email}\nSenha: {senha}\n\nQualquer dúvida estou à disposição!',
    template_autocadastro:
      'Olá! 📸 As fotos da {titulo} já estão disponíveis!\n\n{link}\n\nComo acessar:\n* Já tem cadastro? É só inserir seu e-mail.\n* Primeiro acesso? Faça um cadastro rápido (nome, e-mail e telefone).\n\nQualquer dúvida, estou à disposição!',
    categorias_galeria: ['Casamentos', 'Ensaios', 'Formaturas', 'Infantil', 'Corporativo', 'Eventos'],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}
