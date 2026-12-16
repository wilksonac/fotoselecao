/**
 * Catálogo central de planos híbridos do FOTOSELECAO (SaaS Multi-Fotógrafo).
 * - Planos Mensais (Nuvem por GB): referência 50% do Alboom Proof Gallery.
 * - Pacotes de Créditos (1 foto = 1 crédito consumível, sem validade): referência 60% da Selpics.
 * - Modos de cobrança (`billing_mode`):
 *   - "storage": Assinatura mensal por espaço na nuvem (apagar galeria libera espaço).
 *   - "credits": Pré-pago por créditos de fotos (1 foto enviada = 1 crédito consumido, sem mensalidade).
 *   - "hybrid": Assinatura mensal por espaço + créditos extras quando ultrapassar o limite de GB.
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

export const BILLING_MODES = {
  storage: {
    id: 'storage',
    label: 'Mensal (Nuvem)',
    shortLabel: 'Mensal',
    description: 'Armazenamento mensal por GB na nuvem. Excluir galerias antigas libera espaço.'
  },
  credits: {
    id: 'credits',
    label: 'Créditos (Selpics)',
    shortLabel: 'Créditos',
    description: 'Sem mensalidade. Cada foto enviada consome 1 crédito definitivo (créditos não expiram).'
  },
  hybrid: {
    id: 'hybrid',
    label: 'Híbrido (Mensal + Créditos)',
    shortLabel: 'Híbrido',
    description: 'Usa o espaço do plano mensal e, se precisar subir mais fotos, consome do saldo de créditos.'
  }
};

export const BILLING_MODE_LIST = [
  BILLING_MODES.storage,
  BILLING_MODES.credits,
  BILLING_MODES.hybrid
];

export const WELCOME_BONUS_CREDITS = 300;

/**
 * Pacotes de Créditos de Fotos (padrão Selpics — 60% do valor de referência).
 * 1 foto enviada = 1 crédito consumível (não expira, não retorna ao excluir galeria).
 */
export const CREDIT_PACKS = [
  {
    id: 'credits_1000',
    name: 'Pack 1.000',
    credits: 1000,
    price: 11.9,
    priceLabel: 'R$ 11,90',
    unitCostLabel: 'R$ 0,012 / foto',
    badge: 'Inicial',
    tagline: 'Ideal para ensaios e eventos pontuais'
  },
  {
    id: 'credits_3000',
    name: 'Pack 3.000',
    credits: 3000,
    price: 15.9,
    priceLabel: 'R$ 15,90',
    unitCostLabel: 'R$ 0,005 / foto',
    badge: 'Mais Vendido',
    tagline: 'Melhor custo-benefício para casamentos e festas'
  },
  {
    id: 'credits_8000',
    name: 'Pack 8.000',
    credits: 8000,
    price: 35.9,
    priceLabel: 'R$ 35,90',
    unitCostLabel: 'R$ 0,004 / foto',
    badge: 'Volume',
    tagline: 'Para quem fotografa vários eventos por mês'
  },
  {
    id: 'credits_15000',
    name: 'Pack 15.000',
    credits: 15000,
    price: 59.9,
    priceLabel: 'R$ 59,90',
    unitCostLabel: 'R$ 0,004 / foto',
    badge: 'Estúdio',
    tagline: 'Alto volume para formaturas e equipes'
  }
];

/**
 * Pacotes de Créditos de Reconhecimento Facial (AWS Rekognition — 1 foto indexada = 1 crédito facial).
 * Pode ser agregado a qualquer plano (Starter, Pro, Studio, Master ou Créditos). Não expira.
 */
export const FACE_CREDIT_PACKS = [
  {
    id: 'face_1000',
    name: 'Facial 1.000',
    credits: 1000,
    price: 19.9,
    priceLabel: 'R$ 19,90',
    unitCostLabel: 'R$ 0,020 / foto',
    badge: 'Inicial',
    tagline: 'Ideal para 1 evento ou ensaio com busca por selfie'
  },
  {
    id: 'face_3000',
    name: 'Facial 3.000',
    credits: 3000,
    price: 49.9,
    priceLabel: 'R$ 49,90',
    unitCostLabel: 'R$ 0,017 / foto',
    badge: 'Mais Vendido',
    tagline: 'Perfeito para casamentos e festas grandes'
  },
  {
    id: 'face_5000',
    name: 'Facial 5.000',
    credits: 5000,
    price: 79.9,
    priceLabel: 'R$ 79,90',
    unitCostLabel: 'R$ 0,016 / foto',
    badge: 'Eventos',
    tagline: 'Ótimo custo-benefício para formaturas'
  },
  {
    id: 'face_15000',
    name: 'Facial 15.000',
    credits: 15000,
    price: 199.9,
    priceLabel: 'R$ 199,90',
    unitCostLabel: 'R$ 0,013 / foto',
    badge: 'Estúdio',
    tagline: 'Alto volume para produtoras e grandes turmas'
  }
];

/**
 * Planos Mensais por Espaço na Nuvem (referência 50% do Alboom Proof Gallery).
 */
export const PLANS = {
  starter: {
    id: 'starter',
    name: 'Starter',
    badge: 'Gratuito',
    tagline: 'Ideal para começar e testar a plataforma',
    priceMonthly: 0,
    priceLabel: 'Grátis',
    storageLimitBytes: 200 * MB, // 200 MB
    storageLabel: '200 MB',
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
      '200 MB de armazenamento rápido (R2)',
      'Marca d’água personalizável em texto',
      'Link mágico e envio pelo WhatsApp Web',
      'Seleção com limite de fotos e extras'
    ]
  },
  pro: {
    id: 'pro',
    name: 'Pro 5 GB',
    badge: 'Mais Popular',
    tagline: 'Para fotógrafos de casamentos, ensaios e eventos',
    priceMonthly: 19.5,
    priceLabel: 'R$ 19,50/mês',
    storageLimitBytes: 5 * GB, // 5 GB
    storageLabel: '5 GB',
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
      '5 GB de armazenamento rápido (R2)',
      'Sua logo e cores na galeria do cliente',
      'Cobrança automática de fotos extras (Pix/Mercado Pago)',
      'Seleção de Álbum + E-mails automáticos'
    ]
  },
  studio: {
    id: 'studio',
    name: 'Studio 20 GB',
    badge: 'Completo',
    tagline: 'Para formaturas, grandes eventos e equipes',
    priceMonthly: 39.5,
    priceLabel: 'R$ 39,50/mês',
    storageLimitBytes: 20 * GB, // 20 GB
    storageLabel: '20 GB',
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
      '20 GB de armazenamento rápido (R2)',
      'Modo Turma / Formatura + Importação de alunos',
      'Reconhecimento Facial (busca por selfie)',
      'Integração WhatsApp Oficial (Meta Cloud API)'
    ]
  },
  master: {
    id: 'master',
    name: 'Master 70 GB',
    badge: 'Alto Volume',
    tagline: 'Para grandes estúdios e produtoras de eventos',
    priceMonthly: 59.5,
    priceLabel: 'R$ 59,50/mês',
    storageLimitBytes: 70 * GB, // 70 GB
    storageLabel: '70 GB',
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
      'Tudo do plano Studio incluso',
      '70 GB de armazenamento rápido (R2)',
      'Prioridade máxima para equipes e formaturas',
      'Suporte direto com a administração'
    ]
  }
};

export const PLAN_LIST = [PLANS.starter, PLANS.pro, PLANS.studio, PLANS.master];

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

export function getPhotographerBillingMode(profile) {
  const mode = String(profile?.billing_mode || 'storage').trim().toLowerCase();
  if (BILLING_MODES[mode]) return mode;
  return 'storage';
}

export function getPhotographerCreditsBalance(profile) {
  return Math.max(0, Math.floor(Number(profile?.photo_credits_balance) || 0));
}

export function getPhotographerFaceCreditsBalance(profile) {
  return Math.max(0, Math.floor(Number(profile?.face_credits_balance) || 0));
}

export function getCourtesyStatus(profile) {
  const rawUntil = profile?.courtesy_until;
  if (!rawUntil) {
    return { active: false, expired: false, daysLeft: 0, untilDate: null, planId: null, note: '' };
  }
  const untilMs = new Date(rawUntil).getTime();
  if (Number.isNaN(untilMs)) {
    return { active: false, expired: false, daysLeft: 0, untilDate: null, planId: null, note: '' };
  }
  const diffMs = untilMs - Date.now();
  const active = diffMs > 0;
  const daysLeft = active ? Math.ceil(diffMs / (1000 * 60 * 60 * 24)) : 0;
  const planId = profile?.courtesy_plan && PLANS[profile.courtesy_plan] ? profile.courtesy_plan : 'pro';
  return {
    active,
    expired: !active,
    daysLeft,
    untilDate: new Date(untilMs),
    planId,
    note: String(profile?.courtesy_note || '').trim()
  };
}

/**
 * Resolve o plano efetivo de um fotógrafo considerando cortesia ativa, `billing_mode` e overrides manuais no Firestore.
 * - Se houver cortesia ativa (`courtesy_until > agora`), eleva automaticamente para o `courtesy_plan`.
 * - No modo `credits` (padrão Selpics), recursos do plano Pro e galerias ilimitadas ficam liberados automaticamente.
 */
export function getPhotographerPlan(profile, dynamicPlansMap = null) {
  const catalog = dynamicPlansMap && typeof dynamicPlansMap === 'object' ? dynamicPlansMap : PLANS;
  const courtesy = getCourtesyStatus(profile);
  const billingMode = getPhotographerBillingMode(profile);
  const storedPlanId = profile?.plan && catalog[profile.plan] ? profile.plan : 'starter';
  const planId = courtesy.active && courtesy.planId && catalog[courtesy.planId] ? courtesy.planId : storedPlanId;
  const base = catalog[planId] || PLANS[planId] || PLANS.starter;
  const overrides = profile?.plan_overrides || {};
  const featureOverrides = overrides.features || {};

  const isCreditsOnly = billingMode === 'credits' && !courtesy.active;
  const proCatalog = catalog.pro || PLANS.pro;
  const baseFeatures = isCreditsOnly && planId === 'starter'
    ? proCatalog.features
    : base.features;

  const storageLimitBytes = courtesy.active
    ? Math.max(base.storageLimitBytes, Number(profile?.storage_limit_bytes) || 0)
    : typeof profile?.storage_limit_bytes === 'number' && profile.storage_limit_bytes > 0
    ? profile.storage_limit_bytes
    : typeof overrides.storageLimitBytes === 'number' && overrides.storageLimitBytes > 0
    ? overrides.storageLimitBytes
    : base.storageLimitBytes;

  const maxActiveGalleries =
    typeof overrides.maxActiveGalleries === 'number' && overrides.maxActiveGalleries > 0
      ? overrides.maxActiveGalleries
      : isCreditsOnly || courtesy.active
      ? 999
      : base.maxActiveGalleries;

  const faceCreditsBalance = getPhotographerFaceCreditsBalance(profile);
  const faceCreditsUsed = Math.max(0, Math.floor(Number(profile?.face_credits_used) || 0));
  const courtesyFaceLimit =
    courtesy.active && Number(profile?.courtesy_face_limit) > 0
      ? Math.floor(Number(profile.courtesy_face_limit))
      : null;
  const courtesyFaceUsed = Math.max(0, Math.floor(Number(profile?.courtesy_face_used) || 0));
  const courtesyFaceRemaining =
    courtesyFaceLimit !== null ? Math.max(0, courtesyFaceLimit - courtesyFaceUsed) : null;

  const resolvedFeatures = {
    ...baseFeatures,
    ...featureOverrides
  };
  // Qualquer fotógrafo com saldo de Créditos Faciais pode usar o Reconhecimento Facial
  if (faceCreditsBalance > 0) {
    resolvedFeatures.faceRecognition = true;
  }

  // Cota efetiva de fotos que ainda podem ser indexadas na AWS Rekognition:
  // - Se tiver créditos faciais (> 0), usa faceCreditsBalance (ou soma com cota de cortesia)
  // - Se estiver em cortesia com limite facial definido, respeita courtesyFaceRemaining
  // - Caso contrário, exige créditos faciais (0 se não tiver)
  const effectiveFaceQuotaLimit =
    faceCreditsBalance > 0
      ? faceCreditsBalance + (courtesyFaceRemaining || 0)
      : courtesyFaceLimit !== null
      ? courtesyFaceLimit
      : 0;
  const effectiveFaceQuotaRemaining =
    faceCreditsBalance > 0
      ? faceCreditsBalance + (courtesyFaceRemaining || 0)
      : courtesyFaceRemaining !== null
      ? courtesyFaceRemaining
      : 0;

  return {
    ...base,
    storedPlanId,
    courtesy,
    courtesyFaceLimit,
    courtesyFaceUsed,
    courtesyFaceRemaining,
    faceCreditsBalance,
    faceCreditsUsed,
    effectiveFaceQuotaLimit,
    effectiveFaceQuotaRemaining,
    billingMode,
    creditsBalance: getPhotographerCreditsBalance(profile),
    creditsUsed: Math.max(0, Math.floor(Number(profile?.photo_credits_used) || 0)),
    storageLimitBytes,
    maxActiveGalleries,
    features: resolvedFeatures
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

export function createDefaultPhotographerProfile({
  uid,
  email,
  displayName = '',
  studioName = '',
  whatsapp = '',
  plan = 'starter',
  billingMode = 'storage',
  requiresEmailVerification = false,
  welcomeBonusCredits = WELCOME_BONUS_CREDITS,
  starterStorageLimitBytes = null
}) {
  const resolvedStudio = (studioName || displayName || 'Meu Estúdio Fotográfico').trim();
  const resolvedPlan = PLANS[plan] ? plan : 'starter';
  const resolvedMode = billingMode === 'credits' ? 'credits' : 'storage';
  const safeWelcomeCredits = Math.max(0, Math.floor(Number(welcomeBonusCredits) || 0));
  const resolvedStorageLimit =
    typeof starterStorageLimitBytes === 'number' && starterStorageLimitBytes >= 0
      ? starterStorageLimitBytes
      : PLANS[resolvedPlan].storageLimitBytes;
  const initialCredits = resolvedMode === 'credits' ? safeWelcomeCredits : 0;
  const initialStorageLimit = resolvedMode === 'storage' ? resolvedStorageLimit : 0;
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
    billing_mode: resolvedMode,
    photo_credits_balance: initialCredits,
    photo_credits_used: 0,
    face_credits_balance: 0,
    face_credits_used: 0,
    storage_used_bytes: 0,
    storage_limit_bytes: initialStorageLimit,
    subscription_status: 'active', // 'active' | 'frozen' | 'purged'
    paid_until: null,
    frozen_at: null,
    purged_at: null,
    requires_email_verification: Boolean(requiresEmailVerification),
    mercado_pago_configured: false,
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

/**
 * Política de Retenção, Congelamento e Limpeza no Cloudflare R2:
 * - Mensal ('storage' / 'hybrid'):
 *     • Em dia e dentro do espaço pago: NÃO expira e NÃO apaga nada.
 *     • Parou de pagar (após 5 dias de carência): congela por 6 meses (180 dias).
 *     • Após 6 meses congelado: expira definitivamente e limpa o R2.
 * - Créditos ('credits'):
 *     • Galeria disponível por 12 meses (365 dias).
 *     • Após 12 meses: congela por 6 meses (180 dias), podendo descongelar por valor menor (30% em créditos, mín. 50) para renovar por +12 meses.
 *     • Após 6 meses congelada: expira definitivamente e limpa a galeria no R2.
 */
export const RETENTION_POLICY = {
  MONTHLY_GRACE_DAYS: 5,
  MONTHLY_FREEZE_DAYS: 180,     // 6 meses congelado após parar de pagar
  CREDITS_ACTIVE_DAYS: 365,     // 12 meses disponível no modo créditos
  CREDITS_FREEZE_DAYS: 180,     // 6 meses congelado após os 12 meses
  UNFREEZE_CREDIT_RATIO: 0.3,   // 30% dos créditos originais para descongelar (+12 meses)
  UNFREEZE_MIN_CREDITS: 50,     // Mínimo de 50 créditos para descongelar uma galeria
};

export function calculateUnfreezeCredits(photoCount = 0) {
  const n = Math.max(0, Math.floor(Number(photoCount) || 0));
  return Math.max(RETENTION_POLICY.UNFREEZE_MIN_CREDITS, Math.ceil(n * RETENTION_POLICY.UNFREEZE_CREDIT_RATIO));
}

export function getPhotographerRetentionStatus(profile, now = new Date()) {
  if (!profile) return { state: 'active', daysLeftInFreeze: null };
  const mode = profile.billing_mode || 'storage';
  if (mode === 'credits') return { state: 'active', daysLeftInFreeze: null };
  if (profile.subscription_status === 'purged') return { state: 'purged', daysLeftInFreeze: 0 };

  if (profile.subscription_status === 'frozen' || profile.frozen_at) {
    const frozenDt = profile.frozen_at ? new Date(profile.frozen_at) : now;
    const elapsedDays = Math.floor((now.getTime() - frozenDt.getTime()) / 86400000);
    const left = Math.max(0, RETENTION_POLICY.MONTHLY_FREEZE_DAYS - elapsedDays);
    return { state: 'frozen', daysLeftInFreeze: left, frozenAt: profile.frozen_at };
  }

  if (profile.plan && profile.plan !== 'starter' && profile.paid_until) {
    const paidDt = new Date(profile.paid_until);
    const overdueDays = Math.floor((now.getTime() - paidDt.getTime()) / 86400000);
    if (overdueDays > RETENTION_POLICY.MONTHLY_GRACE_DAYS) {
      return { state: 'frozen', daysLeftInFreeze: RETENTION_POLICY.MONTHLY_FREEZE_DAYS, overdueDays };
    }
  }
  return { state: 'active', daysLeftInFreeze: null };
}

export function getGalleryRetentionStatus(evento, photographerProfile, now = new Date()) {
  if (!evento) return { state: 'active' };
  if (evento.lifecycle_status === 'purged' || evento.storage_removido) {
    return { state: 'purged', daysLeftInFreeze: 0 };
  }
  const acct = getPhotographerRetentionStatus(photographerProfile, now);
  if (acct.state === 'frozen' || acct.state === 'purged') {
    return { state: acct.state, reason: 'subscription_overdue', daysLeftInFreeze: acct.daysLeftInFreeze };
  }
  const mode = evento.billing_mode || photographerProfile?.billing_mode || 'storage';
  if (mode !== 'credits') {
    return { state: 'active', neverExpiresWhilePaid: true };
  }

  const baseDate = new Date(evento.renewed_at || evento.data_criacao || evento.created_at || now);
  const expiresAt = evento.expires_at
    ? new Date(evento.expires_at)
    : new Date(baseDate.getTime() + RETENTION_POLICY.CREDITS_ACTIVE_DAYS * 86400000);

  if (evento.lifecycle_status === 'frozen' || evento.frozen_at || now >= expiresAt) {
    const frozenDt = evento.frozen_at ? new Date(evento.frozen_at) : expiresAt;
    const elapsedFreeze = Math.floor((now.getTime() - frozenDt.getTime()) / 86400000);
    const left = Math.max(0, RETENTION_POLICY.CREDITS_FREEZE_DAYS - elapsedFreeze);
    const photoCount = Number(evento.total_fotos || (Array.isArray(evento.fotos) ? evento.fotos.length : 0));
    return {
      state: 'frozen',
      reason: 'credits_12m_expired',
      daysLeftInFreeze: left,
      unfreezeCredits: calculateUnfreezeCredits(photoCount),
    };
  }
  const daysUntilFreeze = Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / 86400000));
  return { state: 'active', daysUntilFreeze, expiresAt: expiresAt.toISOString() };
}
