import { PLANS, CREDIT_PACKS, FACE_CREDIT_PACKS, WELCOME_BONUS_CREDITS, MB, GB } from './plans';

/**
 * Configuração dinâmica global da plataforma (salva em Firestore: `saas_settings/platform`).
 * Permite ao Super Admin editar preços, limites, recursos dos planos, pacotes de créditos,
 * textos da página inicial, contatos e opções de cadastro sem mexer em código.
 */

export function formatBrlPrice(value) {
  const num = Number(value) || 0;
  if (num <= 0) return 'Grátis';
  return `R$ ${num.toFixed(2).replace('.', ',')}`;
}

export function formatStorageShortLabel(bytes) {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe >= GB) {
    const gbVal = safe / GB;
    return `${Number.isInteger(gbVal) ? gbVal : gbVal.toFixed(1).replace('.', ',')} GB`;
  }
  const mbVal = Math.round(safe / MB);
  return `${mbVal} MB`;
}

export function buildDefaultPlatformConfig() {
  const plansObj = {};
  Object.values(PLANS).forEach((p) => {
    plansObj[p.id] = {
      id: p.id,
      name: p.name,
      badge: p.badge,
      tagline: p.tagline,
      priceMonthly: p.priceMonthly,
      storageMb: Math.round((p.storageLimitBytes || 0) / MB),
      maxActiveGalleries: p.maxActiveGalleries,
      features: { ...p.features },
      highlights: [...p.highlights]
    };
  });

  return {
    site: {
      brandName: 'FOTO SELEÇÃO',
      brandSubtitle: 'Prova & Seleção',
      heroTitle: 'A vitrine que suas fotos merecem e vende extras no piloto automático.',
      heroSubtitle:
        'Entregue galerias de seleção com a sua marca, envio em 1 clique pelo WhatsApp, cobrança automática via Pix e recursos profissionais como Modo Turma e Busca por Selfie.',
      announcementBanner: '',
      supportEmail: 'wilkson@gmail.com',
      supportPhoneDisplay: '(99) 99111-1456',
      supportWhatsappDigits: '5599991111456',
      welcomeBonusCredits: WELCOME_BONUS_CREDITS,
      requireEmailVerification: true,
      allowRegistration: true,
      showDemoSection: true,
      showMonthlyPlans: true,
      showCreditPacks: true
    },
    plans: plansObj,
    creditPacks: CREDIT_PACKS.map((pack) => ({
      id: pack.id,
      name: pack.name,
      badge: pack.badge,
      credits: pack.credits,
      price: pack.price,
      tagline: pack.tagline
    })),
    faceCreditPacks: FACE_CREDIT_PACKS.map((pack) => ({
      id: pack.id,
      name: pack.name,
      badge: pack.badge,
      credits: pack.credits,
      price: pack.price,
      tagline: pack.tagline
    }))
  };
}

export const DEFAULT_PLATFORM_CONFIG = buildDefaultPlatformConfig();

/**
 * Faz merge seguro da configuração salva no Firestore com os padrões locais,
 * garantindo que nenhum campo novo quebre se o documento remoto estiver parcial.
 */
export function mergePlatformConfig(remote = null) {
  const defaults = buildDefaultPlatformConfig();
  if (!remote || typeof remote !== 'object') return defaults;

  const mergedSite = {
    ...defaults.site,
    ...(remote.site && typeof remote.site === 'object' ? remote.site : {})
  };
  mergedSite.welcomeBonusCredits = Math.max(0, Math.floor(Number(mergedSite.welcomeBonusCredits ?? defaults.site.welcomeBonusCredits) || 0));

  const mergedPlans = {};
  Object.keys(defaults.plans).forEach((planId) => {
    const def = defaults.plans[planId];
    const rem = remote.plans?.[planId] && typeof remote.plans[planId] === 'object' ? remote.plans[planId] : {};
    mergedPlans[planId] = {
      ...def,
      ...rem,
      id: planId,
      priceMonthly: Math.max(0, Number(rem.priceMonthly ?? def.priceMonthly) || 0),
      storageMb: Math.max(0, Math.round(Number(rem.storageMb ?? def.storageMb) || 0)),
      maxActiveGalleries: Math.max(1, Math.floor(Number(rem.maxActiveGalleries ?? def.maxActiveGalleries) || 1)),
      features: {
        ...def.features,
        ...(rem.features && typeof rem.features === 'object' ? rem.features : {})
      },
      highlights: Array.isArray(rem.highlights) && rem.highlights.length > 0 ? rem.highlights : def.highlights
    };
  });

  const remotePacks = Array.isArray(remote.creditPacks) && remote.creditPacks.length > 0
    ? remote.creditPacks
    : defaults.creditPacks;

  const mergedPacks = remotePacks.map((pack, idx) => {
    const fallback = defaults.creditPacks[idx] || defaults.creditPacks[0];
    const credits = Math.max(1, Math.floor(Number(pack?.credits ?? fallback.credits) || 1000));
    const price = Math.max(0, Number(pack?.price ?? fallback.price) || 0);
    return {
      id: String(pack?.id || fallback.id || `credits_${idx + 1}`),
      name: String(pack?.name || fallback.name),
      badge: String(pack?.badge || ''),
      credits,
      price,
      tagline: String(pack?.tagline || '')
    };
  });

  const remoteFacePacks = Array.isArray(remote.faceCreditPacks) && remote.faceCreditPacks.length > 0
    ? remote.faceCreditPacks
    : defaults.faceCreditPacks;

  const mergedFacePacks = remoteFacePacks.map((pack, idx) => {
    const fallback = defaults.faceCreditPacks[idx] || defaults.faceCreditPacks[0];
    const credits = Math.max(1, Math.floor(Number(pack?.credits ?? fallback.credits) || 1000));
    const price = Math.max(0, Number(pack?.price ?? fallback.price) || 0);
    return {
      id: String(pack?.id || fallback.id || `face_${idx + 1}`),
      name: String(pack?.name || fallback.name),
      badge: String(pack?.badge || ''),
      credits,
      price,
      tagline: String(pack?.tagline || '')
    };
  });

  return {
    site: mergedSite,
    plans: mergedPlans,
    creditPacks: mergedPacks,
    faceCreditPacks: mergedFacePacks
  };
}

/**
 * Converte a configuração dinâmica para o formato completo usado pela UI e pelas regras de plano.
 */
export function resolveDynamicCatalog(config) {
  const safe = mergePlatformConfig(config);
  const plansMap = {};

  ['starter', 'pro', 'studio', 'master'].forEach((id) => {
    const p = safe.plans[id];
    const storageLimitBytes = Math.max(0, Number(p.storageMb) || 0) * MB;
    const priceMonthly = Math.max(0, Number(p.priceMonthly) || 0);
    plansMap[id] = {
      ...p,
      storageLimitBytes,
      storageLabel: formatStorageShortLabel(storageLimitBytes),
      priceLabel: priceMonthly <= 0 ? 'Grátis' : `${formatBrlPrice(priceMonthly)}/mês`
    };
  });

  const planList = ['starter', 'pro', 'studio', 'master'].map((id) => plansMap[id]);

  const creditPacks = safe.creditPacks.map((pack) => {
    const unitCost = pack.credits > 0 ? pack.price / pack.credits : 0;
    return {
      ...pack,
      priceLabel: formatBrlPrice(pack.price),
      unitCostLabel: `R$ ${unitCost.toFixed(3).replace('.', ',')} / foto`
    };
  });

  const faceCreditPacks = safe.faceCreditPacks.map((pack) => {
    const unitCost = pack.credits > 0 ? pack.price / pack.credits : 0;
    return {
      ...pack,
      priceLabel: formatBrlPrice(pack.price),
      unitCostLabel: `R$ ${unitCost.toFixed(3).replace('.', ',')} / foto`
    };
  });

  return {
    site: safe.site,
    plansMap,
    planList,
    creditPacks,
    faceCreditPacks,
    welcomeBonusCredits: safe.site.welcomeBonusCredits
  };
}
