import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, deleteField, increment } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { deleteKeysFromR2, extractR2KeyFromUrl } from '../lib/r2Storage';
import { loadEventChunkedPhotos, deleteEventChunkedPhotos } from '../lib/photoChunks';
import SuperAdminPlatformConfigTab from './SuperAdminPlatformConfigTab';
import SuperAdminSuggestionsTab from './SuperAdminSuggestionsTab';
import {
  PLANS,
  PLAN_LIST,
  BILLING_MODES,
  BILLING_MODE_LIST,
  CREDIT_PACKS,
  FACE_CREDIT_PACKS,
  FEATURE_LABELS,
  MB,
  GB,
  getPhotographerPlan,
  formatBytes,
  getStorageUsagePercent,
  isSuperAdminEmail
} from '../lib/plans';

const FREE_R2_QUOTA_BYTES = 10 * GB;

function formatCurrencyBRL(value = 0) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(Number(value) || 0);
}

function formatShortDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit'
    });
  } catch {
    return '—';
  }
}

function estimateEventBytes(evt) {
  if (typeof evt?.storage_bytes === 'number' && evt.storage_bytes > 0) {
    return evt.storage_bytes;
  }
  const photos = Array.isArray(evt?.fotos) ? evt.fotos : [];
  if (photos.length > 0) {
    return photos.reduce((acc, p) => acc + (Number(p?.size) || 260 * 1024), 0);
  }
  const totalCount = Number(evt?.total_fotos || evt?.fotos_count || 0);
  return totalCount > 0 ? totalCount * 260 * 1024 : 0;
}

export default function SuperAdminPanel({ currentUser, onBack }) {
  const [photographers, setPhotographers] = useState([]);
  const [eventsRaw, setEventsRaw] = useState([]);
  const [clientsRaw, setClientsRaw] = useState([]);
  const [payments, setPayments] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [activeAdminTab, setActiveAdminTab] = useState('photographers'); // 'photographers' | 'payments' | 'suggestions' | 'billing' | 'platform'
  const [billingForm, setBillingForm] = useState({
    pix_key: '',
    merchant_name: 'FOTOSELECAO',
    merchant_city: 'BRASIL',
    whatsapp: ''
  });
  const [savingBilling, setSavingBilling] = useState(false);
  const [autoPixServerActive, setAutoPixServerActive] = useState(false);
  const [processingPaymentId, setProcessingPaymentId] = useState(null);
  const [courtesyPlanByUid, setCourtesyPlanByUid] = useState({});
  const [courtesyNoteByUid, setCourtesyNoteByUid] = useState({});
  const [courtesyFaceLimitByUid, setCourtesyFaceLimitByUid] = useState({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedUid, setExpandedUid] = useState(null);
  const [savingUid, setSavingUid] = useState(null);
  const [customStorageGb, setCustomStorageGb] = useState({});
  const [customMaxGalleries, setCustomMaxGalleries] = useState({});
  const [customCreditsInput, setCustomCreditsInput] = useState({});
  const [customFaceCreditsInput, setCustomFaceCreditsInput] = useState({});
  const [toast, setToast] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const unsubPhotographers = onSnapshot(
      collection(db, 'photographers'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((p) => !isSuperAdminEmail(p.email))
          .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        setPhotographers(list);
        setLoading(false);
      },
      (err) => {
        console.error('[SUPER ADMIN] Erro ao carregar fotógrafos:', err);
        setLoading(false);
        showToast('Erro ao carregar lista de fotógrafos.', 'error');
      }
    );

    const unsubEvents = onSnapshot(
      collection(db, 'eventos'),
      (snap) => {
        setEventsRaw(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => {
        console.error('[SUPER ADMIN] Erro ao carregar eventos:', err);
      }
    );

    const unsubClients = onSnapshot(
      collection(db, 'clientes'),
      (snap) => {
        setClientsRaw(snap.docs.map((d) => ({ id: d.id, photographer_id: d.data()?.photographer_id || null })));
      },
      (err) => {
        console.error('[SUPER ADMIN] Erro ao carregar clientes:', err);
      }
    );

    const unsubPayments = onSnapshot(
      collection(db, 'saas_payments'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        setPayments(list);
      },
      (err) => {
        console.error('[SUPER ADMIN] Erro ao carregar pedidos PIX:', err);
      }
    );

    const unsubSuggestions = onSnapshot(
      collection(db, 'feature_suggestions'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        setSuggestions(list);
      },
      (err) => {
        console.error('[SUPER ADMIN] Erro ao carregar sugestões:', err);
      }
    );

    const unsubBilling = onSnapshot(
      doc(db, 'saas_settings', 'billing'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setBillingForm({
            pix_key: data.pix_key || '',
            merchant_name: data.merchant_name || 'FOTOSELECAO',
            merchant_city: data.merchant_city || 'BRASIL',
            whatsapp: data.whatsapp || ''
          });
        }
      },
      (err) => {
        console.error('[SUPER ADMIN] Erro ao carregar configurações de recebimento:', err);
      }
    );

    fetch('/api/saas-pix?action=config')
      .then((r) => (r.ok ? r.json() : { autoPixEnabled: false }))
      .then((data) => setAutoPixServerActive(Boolean(data?.autoPixEnabled)))
      .catch(() => setAutoPixServerActive(false));

    return () => {
      unsubPhotographers();
      unsubEvents();
      unsubClients();
      unsubPayments();
      unsubSuggestions();
      unsubBilling();
    };
  }, []);

  // Estatísticas agrupadas por photographer_id
  const statsByPhotographer = useMemo(() => {
    const map = {};
    eventsRaw.forEach((evt) => {
      const pid = evt.photographer_id;
      if (!pid) return;
      if (!map[pid]) {
        map[pid] = { galleries: 0, activeGalleries: 0, storageBytes: 0, clients: 0 };
      }
      map[pid].galleries += 1;
      if (evt.status !== 'finalizada' && evt.status !== 'arquivada') {
        map[pid].activeGalleries += 1;
      }
      map[pid].storageBytes += estimateEventBytes(evt);
    });
    clientsRaw.forEach((cli) => {
      const pid = cli.photographer_id;
      if (!pid) return;
      if (!map[pid]) {
        map[pid] = { galleries: 0, activeGalleries: 0, storageBytes: 0, clients: 0 };
      }
      map[pid].clients += 1;
    });
    return map;
  }, [eventsRaw, clientsRaw]);

  // KPIs globais do SaaS
  const globalKpis = useMemo(() => {
    let totalAccounts = photographers.length;
    let activeAccounts = 0;
    let suspendedAccounts = 0;
    let starterCount = 0;
    let proCount = 0;
    let studioCount = 0;
    let masterCount = 0;
    let creditsModeCount = 0;
    let totalCreditsBalance = 0;
    let estimatedMrr = 0;
    let totalStorageBytes = 0;

    photographers.forEach((p) => {
      const isSuspended = p.account_status === 'suspended';
      if (isSuspended) suspendedAccounts += 1;
      else activeAccounts += 1;

      const effective = getPhotographerPlan(p);
      totalCreditsBalance += effective.creditsBalance;

      if (effective.billingMode === 'credits') {
        creditsModeCount += 1;
      } else {
        if (effective.id === 'master') masterCount += 1;
        else if (effective.id === 'studio') studioCount += 1;
        else if (effective.id === 'pro') proCount += 1;
        else starterCount += 1;

        if (!isSuspended && !effective.courtesy?.active) {
          estimatedMrr += Number(effective.priceMonthly || 0);
        }
      }

      const statBytes = statsByPhotographer[p.id]?.storageBytes || 0;
      const recordedBytes = Number(p.storage_used_bytes) || 0;
      totalStorageBytes += Math.max(statBytes, recordedBytes);
    });

    return {
      totalAccounts,
      activeAccounts,
      suspendedAccounts,
      starterCount,
      proCount,
      studioCount,
      masterCount,
      creditsModeCount,
      totalCreditsBalance,
      estimatedMrr,
      totalStorageBytes,
      totalGalleries: eventsRaw.length,
      totalClients: clientsRaw.length
    };
  }, [photographers, statsByPhotographer, eventsRaw.length, clientsRaw.length]);

  const filteredPhotographers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return photographers.filter((p) => {
      const effective = getPhotographerPlan(p);
      if (planFilter !== 'all' && effective.id !== planFilter) return false;
      const isSuspended = p.account_status === 'suspended';
      if (statusFilter === 'active' && isSuspended) return false;
      if (statusFilter === 'suspended' && !isSuspended) return false;
      if (!q) return true;
      const hay = `${p.studio_name || ''} ${p.nome || ''} ${p.email || ''} ${p.whatsapp || ''} ${p.id || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [photographers, searchTerm, planFilter, statusFilter]);

  const handleChangePlan = async (photographer, newPlanId) => {
    if (!db || !PLANS[newPlanId]) return;
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        plan: newPlanId,
        storage_limit_bytes: PLANS[newPlanId].storageLimitBytes,
        updated_at: new Date().toISOString()
      });
      showToast(`Plano de "${photographer.studio_name || photographer.email}" alterado para ${PLANS[newPlanId].name}.`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao alterar plano:', err);
      showToast('Permissão negada ou erro ao atualizar plano. Publique as novas firestore.rules!', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleChangeBillingMode = async (photographer, newMode) => {
    if (!db || !BILLING_MODES[newMode]) return;
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        billing_mode: newMode,
        updated_at: new Date().toISOString()
      });
      showToast(`Modo de "${photographer.studio_name || photographer.email}" alterado para ${BILLING_MODES[newMode].label}.`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao alterar modo de cobrança:', err);
      showToast('Erro ao alterar modo de cobrança. Publique as novas firestore.rules!', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleAddCredits = async (photographer, amount) => {
    if (!db || !amount) return;
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        photo_credits_balance: increment(Math.round(amount)),
        updated_at: new Date().toISOString()
      });
      showToast(
        `${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString('pt-BR')} créditos aplicados em "${photographer.studio_name || photographer.email}".`
      );
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao adicionar créditos:', err);
      showToast('Erro ao atualizar créditos. Publique as novas firestore.rules!', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleSetExactCredits = async (photographer) => {
    if (!db) return;
    const raw = Number(customCreditsInput[photographer.id]);
    if (Number.isNaN(raw) || raw < 0) {
      showToast('Informe um número válido de créditos (0 ou maior).', 'error');
      return;
    }
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        photo_credits_balance: Math.round(raw),
        updated_at: new Date().toISOString()
      });
      showToast(`Saldo de créditos definido para ${Math.round(raw).toLocaleString('pt-BR')} fotos.`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao definir créditos:', err);
      showToast('Erro ao salvar saldo de créditos.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleToggleSuspended = async (photographer) => {
    if (!db) return;
    if (photographer.id === currentUser?.uid) {
      showToast('Você não pode suspender a sua própria conta Super Admin.', 'error');
      return;
    }
    const nextStatus = photographer.account_status === 'suspended' ? 'active' : 'suspended';
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        account_status: nextStatus,
        updated_at: new Date().toISOString()
      });
      showToast(
        nextStatus === 'suspended'
          ? `Conta "${photographer.studio_name || photographer.email}" suspensa.`
          : `Conta "${photographer.studio_name || photographer.email}" reativada.`
      );
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao alterar status:', err);
      showToast('Erro ao alterar status da conta. Verifique as firestore.rules.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleSaveCustomQuotas = async (photographer) => {
    if (!db) return;
    const rawGb = customStorageGb[photographer.id];
    const rawMax = customMaxGalleries[photographer.id];
    const parsedGb = Number(String(rawGb ?? '').replace(',', '.'));
    const parsedMax = Number(rawMax);

    const patch = { updated_at: new Date().toISOString() };
    const nextOverrides = { ...(photographer.plan_overrides || {}) };

    if (!Number.isNaN(parsedGb) && parsedGb > 0) {
      patch.storage_limit_bytes = Math.round(parsedGb * GB);
      nextOverrides.storageLimitBytes = Math.round(parsedGb * GB);
    }
    if (!Number.isNaN(parsedMax) && parsedMax > 0) {
      nextOverrides.maxActiveGalleries = Math.round(parsedMax);
    }
    patch.plan_overrides = nextOverrides;

    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), patch);
      showToast(`Limites personalizados salvos para "${photographer.studio_name || photographer.email}".`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao salvar cotas:', err);
      showToast('Erro ao salvar cotas personalizadas.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleToggleFeatureOverride = async (photographer, featureKey, currentEffectiveValue) => {
    if (!db) return;
    setSavingUid(photographer.id);
    try {
      const currentOverrides = photographer.plan_overrides || {};
      const currentFeatures = { ...(currentOverrides.features || {}) };
      currentFeatures[featureKey] = !currentEffectiveValue;

      await updateDoc(doc(db, 'photographers', photographer.id), {
        plan_overrides: {
          ...currentOverrides,
          features: currentFeatures
        },
        updated_at: new Date().toISOString()
      });
      showToast(`Recurso "${FEATURE_LABELS[featureKey]?.label || featureKey}" ${!currentEffectiveValue ? 'liberado' : 'desativado'}.`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao alterar override:', err);
      showToast('Erro ao atualizar recurso.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleAddFaceCredits = async (photographer, amount) => {
    if (!db || !amount) return;
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        face_credits_balance: increment(Math.round(amount)),
        updated_at: new Date().toISOString()
      });
      showToast(`+${amount.toLocaleString('pt-BR')} créditos faciais adicionados para ${photographer.studio_name || photographer.email}!`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao adicionar créditos faciais:', err);
      showToast('Erro ao adicionar créditos faciais.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleSetExactFaceCredits = async (photographer) => {
    if (!db) return;
    const raw = customFaceCreditsInput[photographer.id];
    const val = Math.max(0, Math.floor(Number(raw) || 0));
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        face_credits_balance: val,
        updated_at: new Date().toISOString()
      });
      showToast(`Saldo facial de ${photographer.studio_name || photographer.email} definido para ${val.toLocaleString('pt-BR')} créditos.`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao definir saldo facial:', err);
      showToast('Erro ao definir saldo facial.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleResetOverrides = async (photographer) => {
    if (!db) return;
    const basePlan = PLANS[photographer.plan] || PLANS.starter;
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        storage_limit_bytes: basePlan.storageLimitBytes,
        plan_overrides: deleteField(),
        updated_at: new Date().toISOString()
      });
      showToast(`Overrides resetados para o padrão do plano ${basePlan.name}.`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao resetar overrides:', err);
      showToast('Erro ao resetar overrides.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  // Coleta todas as chaves R2 (fotos + miniaturas + logo) de um fotógrafo
  const collectPhotographerR2Keys = async (photographer, userEvents, includeLogo = false) => {
    const keys = [];
    if (includeLogo) {
      if (photographer.logo_storage_path) keys.push(photographer.logo_storage_path);
      else if (photographer.logo_url) {
        const k = extractR2KeyFromUrl(photographer.logo_url);
        if (k) keys.push(k);
      }
    }
    for (const evt of userEvents) {
      let photos = Array.isArray(evt.fotos) ? evt.fotos : [];
      if (evt.fotos_em_lotes) {
        try {
          const chunked = await loadEventChunkedPhotos(db, evt.id);
          if (chunked.length > 0) photos = chunked;
        } catch (err) {
          console.warn(`[SUPER ADMIN] Falha ao ler lotes da galeria ${evt.id}:`, err);
        }
      }
      photos.forEach((ph) => {
        if (!ph || ph.storage_removido) return;
        const mainKey = ph.storagePath || extractR2KeyFromUrl(ph.url_storage || ph.url || '');
        const thumbKey = ph.thumbStoragePath || extractR2KeyFromUrl(ph.url_thumb || '');
        if (mainKey) keys.push(mainKey);
        if (thumbKey) keys.push(thumbKey);
      });
    }
    return Array.from(new Set(keys.filter(Boolean)));
  };

  // Libera todo o armazenamento R2 de um fotógrafo (mantendo a conta ativa)
  const handlePurgePhotographerStorage = async (photographer) => {
    const label = photographer.studio_name || photographer.email || photographer.id;
    const userEvents = eventsRaw.filter((e) => e.photographer_id === photographer.id);
    if (
      !window.confirm(
        `Liberar todo o storage na nuvem (R2) de "${label}"?\n\nIsso vai apagar permanentemente todas as fotos de ${userEvents.length} galeria(s) do Cloudflare R2 e zerar o consumo de MB, mantendo a conta do fotógrafo ativa.`
      )
    ) {
      return;
    }

    setSavingUid(photographer.id);
    try {
      const keys = await collectPhotographerR2Keys(photographer, userEvents, false);
      let deletedR2 = 0;
      if (keys.length > 0) {
        const r2Res = await deleteKeysFromR2(keys);
        deletedR2 = r2Res?.deleted || 0;
      }

      for (const evt of userEvents) {
        if (evt.fotos_em_lotes) {
          await deleteEventChunkedPhotos(db, evt.id).catch(() => {});
        }
        await updateDoc(doc(db, 'eventos', evt.id), {
          fotos: [],
          fotos_count: 0,
          total_fotos: 0,
          storage_bytes: 0,
          storage_limpo: true,
          storage_limpo_em: new Date().toISOString()
        });
      }

      await updateDoc(doc(db, 'photographers', photographer.id), {
        storage_used_bytes: 0,
        updated_at: new Date().toISOString()
      });

      showToast(
        `Storage de ${label} liberado! ${deletedR2} arquivo(s) removido(s) do R2 em ${userEvents.length} galeria(s).`
      );
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao liberar storage:', err);
      showToast(`Erro ao liberar storage: ${err?.message || 'verifique o servidor R2'}`, 'error');
    } finally {
      setSavingUid(null);
    }
  };

  // Exclui completamente o usuário (fotos R2, galerias, clientes e perfil no Firestore)
  const handleDeletePhotographerAccount = async (photographer) => {
    const label = photographer.studio_name || photographer.email || photographer.id;
    const userEvents = eventsRaw.filter((e) => e.photographer_id === photographer.id);
    const userClients = clientsRaw.filter((c) => c.photographer_id === photographer.id);

    if (
      !window.confirm(
        `⚠️ EXCLUIR PERMANENTEMENTE o usuário "${label}" (${photographer.email})?\n\nSerão apagados:\n• Todas as fotos no Cloudflare R2\n• ${userEvents.length} galeria(s)\n• ${userClients.length} cliente(s)\n• O perfil do fotógrafo\n\nEssa ação NÃO pode ser desfeita!`
      )
    ) {
      return;
    }

    setSavingUid(photographer.id);
    try {
      const keys = await collectPhotographerR2Keys(photographer, userEvents, true);
      if (keys.length > 0) {
        await deleteKeysFromR2(keys).catch((err) =>
          console.warn('[SUPER ADMIN] Aviso ao limpar R2 durante exclusão:', err)
        );
      }

      for (const evt of userEvents) {
        if (evt.fotos_em_lotes) {
          await deleteEventChunkedPhotos(db, evt.id).catch(() => {});
        }
        await deleteDoc(doc(db, 'eventos', evt.id));
      }

      for (const cli of userClients) {
        await deleteDoc(doc(db, 'clientes', cli.id));
      }

      await deleteDoc(doc(db, 'photographers', photographer.id));
      setExpandedUid(null);
      showToast(`Usuário "${label}" e todos os seus dados/fotos foram excluídos com sucesso.`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao excluir usuário:', err);
      showToast(`Erro ao excluir usuário: ${err?.message || 'verifique as regras do Firestore'}`, 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleGrantCourtesy = async (photographer, days) => {
    if (!db || !days) return;
    const chosenPlan = courtesyPlanByUid[photographer.id] || photographer.courtesy_plan || 'pro';
    const note = String(courtesyNoteByUid[photographer.id] ?? photographer.courtesy_note ?? '').trim();
    const rawFaceLimit = courtesyFaceLimitByUid[photographer.id] ?? photographer.courtesy_face_limit;
    const parsedFaceLimit =
      rawFaceLimit !== undefined && rawFaceLimit !== '' && rawFaceLimit !== null
        ? Math.max(0, Math.floor(Number(rawFaceLimit) || 0))
        : (chosenPlan === 'studio' || chosenPlan === 'master' ? 500 : 0);
    const baseTime =
      photographer.courtesy_until && new Date(photographer.courtesy_until).getTime() > Date.now()
        ? new Date(photographer.courtesy_until).getTime()
        : Date.now();
    const untilIso = new Date(baseTime + days * 24 * 60 * 60 * 1000).toISOString();

    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        courtesy_plan: chosenPlan,
        courtesy_until: untilIso,
        courtesy_note: note,
        courtesy_face_limit: parsedFaceLimit,
        ...(photographer.courtesy_face_used === undefined ? { courtesy_face_used: 0 } : {}),
        updated_at: new Date().toISOString()
      });
      const faceMsg = parsedFaceLimit > 0 ? ` (limite facial: ${parsedFaceLimit} fotos)` : '';
      showToast(
        `🎁 Cortesia ${PLANS[chosenPlan]?.name || chosenPlan} concedida até ${new Date(untilIso).toLocaleDateString('pt-BR')}${faceMsg}!`
      );
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao conceder cortesia:', err);
      showToast('Erro ao conceder cortesia. Publique as novas firestore.rules!', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleSaveCourtesyFaceLimit = async (photographer, resetUsed = false) => {
    if (!db) return;
    const rawVal = courtesyFaceLimitByUid[photographer.id] ?? photographer.courtesy_face_limit ?? '';
    const parsedLimit = Math.max(0, Math.floor(Number(rawVal) || 0));
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        courtesy_face_limit: parsedLimit,
        ...(resetUsed ? { courtesy_face_used: 0 } : {}),
        updated_at: new Date().toISOString()
      });
      showToast(
        resetUsed
          ? `Contador facial zerado e limite definido para ${parsedLimit > 0 ? `${parsedLimit} fotos` : 'ilimitado'}.`
          : `Limite de reconhecimento facial na cortesia atualizado para ${parsedLimit > 0 ? `${parsedLimit} fotos` : 'ilimitado'}.`
      );
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao salvar limite facial:', err);
      showToast('Erro ao atualizar limite facial da cortesia.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleRevokeCourtesy = async (photographer) => {
    if (!db) return;
    setSavingUid(photographer.id);
    try {
      await updateDoc(doc(db, 'photographers', photographer.id), {
        courtesy_plan: deleteField(),
        courtesy_until: deleteField(),
        courtesy_note: deleteField(),
        updated_at: new Date().toISOString()
      });
      showToast(`Cortesia encerrada para "${photographer.studio_name || photographer.email}".`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao encerrar cortesia:', err);
      showToast('Erro ao encerrar cortesia.', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleSaveSaasBilling = async (e) => {
    e.preventDefault();
    if (!db) return;
    setSavingBilling(true);
    try {
      await setDoc(
        doc(db, 'saas_settings', 'billing'),
        {
          pix_key: billingForm.pix_key.trim(),
          merchant_name: billingForm.merchant_name.trim() || 'FOTOSELECAO',
          merchant_city: billingForm.merchant_city.trim() || 'BRASIL',
          whatsapp: billingForm.whatsapp.trim(),
          updated_at: new Date().toISOString()
        },
        { merge: true }
      );
      showToast('Configurações de recebimento PIX salvas com sucesso!');
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao salvar configurações de recebimento:', err);
      showToast('Erro ao salvar recebimento. Publique as novas firestore.rules!', 'error');
    } finally {
      setSavingBilling(false);
    }
  };

  const handleApprovePayment = async (payment) => {
    if (!db || !payment?.photographer_id) return;
    setProcessingPaymentId(payment.id);
    try {
      const targetPhotographer = photographers.find((p) => p.id === payment.photographer_id);
      const nowIso = new Date().toISOString();

      if (payment.type === 'face_credits' && Number(payment.credits_amount) > 0) {
        await updateDoc(doc(db, 'photographers', payment.photographer_id), {
          face_credits_balance: increment(Math.round(Number(payment.credits_amount))),
          updated_at: nowIso
        });
      } else if (payment.type === 'credits' && Number(payment.credits_amount) > 0) {
        const currentMode = targetPhotographer?.billing_mode || 'storage';
        const currentPlan = targetPhotographer?.plan || 'starter';
        const nextMode = currentMode === 'storage' && currentPlan === 'starter' ? 'credits' : currentMode === 'storage' ? 'hybrid' : currentMode;
        await updateDoc(doc(db, 'photographers', payment.photographer_id), {
          photo_credits_balance: increment(Math.round(Number(payment.credits_amount))),
          billing_mode: nextMode,
          updated_at: nowIso
        });
      } else if (payment.type === 'plan' && payment.plan_id && PLANS[payment.plan_id]) {
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        const currentMode = targetPhotographer?.billing_mode || 'storage';
        const nextMode = currentMode === 'credits' ? 'hybrid' : currentMode;
        await updateDoc(doc(db, 'photographers', payment.photographer_id), {
          plan: payment.plan_id,
          storage_limit_bytes: PLANS[payment.plan_id].storageLimitBytes,
          billing_mode: nextMode,
          plan_expires_at: expiresAt,
          updated_at: nowIso
        });
      }

      await updateDoc(doc(db, 'saas_payments', payment.id), {
        status: 'approved',
        approved_at: nowIso,
        approved_by: currentUser?.email || 'superadmin'
      });

      showToast(`✅ Pagamento de "${payment.photographer_name}" aprovado e liberado!`);
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao aprovar pagamento:', err);
      showToast('Erro ao aprovar pagamento. Verifique as firestore.rules.', 'error');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleRejectPayment = async (payment) => {
    if (!db) return;
    setProcessingPaymentId(payment.id);
    try {
      await updateDoc(doc(db, 'saas_payments', payment.id), {
        status: 'rejected',
        rejected_at: new Date().toISOString(),
        rejected_by: currentUser?.email || 'superadmin'
      });
      showToast('Pedido recusado.');
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao recusar pagamento:', err);
      showToast('Erro ao recusar pedido.', 'error');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const pendingPaymentsCount = useMemo(
    () => payments.filter((p) => p.status === 'pending').length,
    [payments]
  );

  const r2FreePercent = getStorageUsagePercent(globalKpis.totalStorageBytes, FREE_R2_QUOTA_BYTES);

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 text-stone-900">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-xs font-semibold border transition-all ${
            toast.type === 'error'
              ? 'bg-red-50 text-red-800 border-red-200'
              : 'bg-stone-900 text-white border-stone-800'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200 mb-6">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold uppercase tracking-widest mb-2">
            👑 Super Admin · Dono do SaaS
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900">
            Gestão da Plataforma FOTO SELEÇÃO
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Gerencie fotógrafos cadastrados, planos, limites de armazenamento no R2 e liberação de recursos.
          </p>
        </div>

        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="self-start sm:self-auto px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold transition-colors"
          >
            ← Voltar ao Meu Painel
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Fotógrafos Cadastrados</div>
          <div className="text-2xl font-bold text-stone-900 mt-1">{globalKpis.totalAccounts}</div>
          <div className="text-[11px] text-stone-500 mt-1">
            <span className="text-emerald-700 font-semibold">{globalKpis.activeAccounts} ativos</span>
            {globalKpis.suspendedAccounts > 0 && (
              <span className="text-red-600 font-semibold"> · {globalKpis.suspendedAccounts} suspensos</span>
            )}
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Distribuição de Planos</div>
          <div className="flex items-center gap-1.5 mt-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 text-[11px] font-semibold">
              Starter: {globalKpis.starterCount}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold">
              Pro: {globalKpis.proCount}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-stone-900 text-white text-[11px] font-semibold">
              Studio: {globalKpis.studioCount}
            </span>
            {globalKpis.masterCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 text-[11px] font-semibold">
                Master: {globalKpis.masterCount}
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-semibold">
              🎟️ Créd.: {globalKpis.creditsModeCount}
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-1.5">
            {globalKpis.totalGalleries} galerias · {globalKpis.totalCreditsBalance.toLocaleString('pt-BR')} créd. ativos
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Receita Estimada (MRR)</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            {formatCurrencyBRL(globalKpis.estimatedMrr)}
          </div>
          <div className="text-[11px] text-stone-500 mt-1">
            Baseado nos planos Pro e Studio ativos
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Uso Total R2</span>
            <span className="text-[10px] font-bold text-stone-600">{r2FreePercent}% de 10 GB grátis</span>
          </div>
          <div className="text-2xl font-bold text-stone-900 mt-1">
            {formatBytes(globalKpis.totalStorageBytes)}
          </div>
          <div className="w-full h-1.5 bg-stone-100 rounded-full overflow-hidden mt-2">
            <div
              className={`h-full rounded-full ${r2FreePercent >= 85 ? 'bg-red-500' : 'bg-amber-500'}`}
              style={{ width: `${Math.max(2, r2FreePercent)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button
          type="button"
          onClick={() => setActiveAdminTab('photographers')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeAdminTab === 'photographers'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
          }`}
        >
          👥 Fotógrafos ({globalKpis.totalAccounts})
        </button>

        <button
          type="button"
          onClick={() => setActiveAdminTab('payments')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-2 ${
            activeAdminTab === 'payments'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
          }`}
        >
          <span>💰 Pedidos PIX</span>
          {pendingPaymentsCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold">
              {pendingPaymentsCount} pendente{pendingPaymentsCount === 1 ? '' : 's'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveAdminTab('suggestions')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-2 ${
            activeAdminTab === 'suggestions'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
          }`}
        >
          <span>💡 Sugestões</span>
          {suggestions.filter((s) => (s.status || 'nova') === 'nova').length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
              {suggestions.filter((s) => (s.status || 'nova') === 'nova').length} nova{suggestions.filter((s) => (s.status || 'nova') === 'nova').length === 1 ? '' : 's'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveAdminTab('billing')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeAdminTab === 'billing'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
          }`}
        >
          💳 Recebimento & Chave PIX
        </button>

        <button
          type="button"
          onClick={() => setActiveAdminTab('platform')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeAdminTab === 'platform'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
          }`}
        >
          ⚙️ Configurar Site & Planos
        </button>
      </div>

      {/* TAB: Sugestões dos Fotógrafos */}
      {activeAdminTab === 'suggestions' && (
        <SuperAdminSuggestionsTab
          suggestions={suggestions}
          showToast={showToast}
        />
      )}

      {/* TAB: Configuração Dinâmica do Site & Planos */}
      {activeAdminTab === 'platform' && (
        <SuperAdminPlatformConfigTab
          currentUser={currentUser}
          showToast={showToast}
        />
      )}

      {/* TAB: Recebimento & Chave PIX */}
      {activeAdminTab === 'billing' && (
        <form
          onSubmit={handleSaveSaasBilling}
          className="bg-white border border-stone-200 rounded-2xl p-6 max-w-2xl space-y-4 shadow-xs"
        >
          <div>
            <h2 className="font-serif text-xl font-semibold text-stone-900">
              Como os fotógrafos vão te pagar (PIX)
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Cadastre <code>SAAS_MERCADO_PAGO_TOKEN</code> nas Environment Variables da Vercel para <strong>liberação 100% automática com QR Code</strong>, ou use sua Chave PIX abaixo como fallback.
            </p>
          </div>

          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              autoPixServerActive
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div>
              <div className="font-bold">
                {autoPixServerActive
                  ? '⚡ PIX Automático Mercado Pago: ATIVO'
                  : '⏳ PIX Automático Mercado Pago: Pendente na Vercel'}
              </div>
              <div className="text-[11px] opacity-90 mt-0.5">
                {autoPixServerActive
                  ? 'Pagamentos de planos e créditos estão gerando QR Code e liberando automaticamente na hora.'
                  : 'Adicione seu Access Token do Mercado Pago em SAAS_MERCADO_PAGO_TOKEN na Vercel (Settings → Environment Variables) e faça redeploy.'}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Sua Chave PIX (CPF, CNPJ, E-mail, Telefone ou Aleatória)
              </label>
              <input
                type="text"
                value={billingForm.pix_key}
                onChange={(e) => setBillingForm({ ...billingForm, pix_key: e.target.value })}
                placeholder="ex: wilkson@gmail.com ou 000.000.000-00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Nome do Titular (aparece no PIX)
              </label>
              <input
                type="text"
                value={billingForm.merchant_name}
                onChange={(e) => setBillingForm({ ...billingForm, merchant_name: e.target.value })}
                placeholder="Seu nome ou empresa"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Cidade (sem acentos, para o código PIX)
              </label>
              <input
                type="text"
                value={billingForm.merchant_city}
                onChange={(e) => setBillingForm({ ...billingForm, merchant_city: e.target.value })}
                placeholder="Ex: SAO PAULO"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Seu WhatsApp para receber comprovantes (com DDD)
              </label>
              <input
                type="text"
                value={billingForm.whatsapp}
                onChange={(e) => setBillingForm({ ...billingForm, whatsapp: e.target.value })}
                placeholder="(11) 99999-9999"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingBilling}
              className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {savingBilling ? 'Salvando...' : 'Salvar Dados de Recebimento'}
            </button>
          </div>
        </form>
      )}

      {/* TAB: Pedidos PIX */}
      {activeAdminTab === 'payments' && (
        <div className="space-y-3">
          {payments.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl py-14 text-center text-stone-500 text-sm">
              Nenhum pedido de assinatura ou recarga de créditos ainda.
            </div>
          ) : (
            payments.map((pay) => {
              const isPending = pay.status === 'pending';
              const isApproved = pay.status === 'approved';
              return (
                <div
                  key={pay.id}
                  className={`bg-white border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isPending ? 'border-emerald-300 bg-emerald-50/30' : 'border-stone-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-stone-900">{pay.photographer_name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isPending
                            ? 'bg-amber-100 text-amber-900'
                            : isApproved
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {isPending ? 'Pendente' : isApproved ? '✓ Aprovado' : 'Recusado'}
                      </span>
                    </div>
                    <div className="text-xs text-stone-600 mt-1">
                      <strong>{pay.item_label}</strong> ·{' '}
                      <span className="text-emerald-700 font-bold">{formatCurrencyBRL(pay.amount)}</span>
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5">
                      {pay.photographer_email} · Solicitado em {formatShortDate(pay.created_at)}
                    </div>
                  </div>

                  {isPending && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={processingPaymentId === pay.id}
                        onClick={() => handleApprovePayment(pay)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                      >
                        {processingPaymentId === pay.id ? 'Liberando...' : '✅ Aprovar e Liberar'}
                      </button>
                      <button
                        type="button"
                        disabled={processingPaymentId === pay.id}
                        onClick={() => handleRejectPayment(pay)}
                        className="px-3 py-2 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold transition-colors"
                      >
                        Recusar
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB: Fotógrafos */}
      {activeAdminTab === 'photographers' && (
      <>
      {/* Filters */}
      <div className="bg-white border border-stone-200 rounded-2xl p-4 mb-5 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar por estúdio, nome, e-mail ou WhatsApp..."
          className="flex-1 px-3.5 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-stone-900/15"
        />

        <div className="flex flex-wrap gap-2">
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-medium text-stone-700"
          >
            <option value="all">Todos os planos</option>
            {PLAN_LIST.map((p) => (
              <option key={p.id} value={p.id}>
                Plano {p.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-medium text-stone-700"
          >
            <option value="all">Todos os status</option>
            <option value="active">Somente ativos</option>
            <option value="suspended">Somente suspensos</option>
          </select>
        </div>
      </div>

      {/* Photographers List */}
      {loading ? (
        <div className="bg-white border border-stone-200 rounded-2xl py-16 flex flex-col items-center justify-center text-stone-500 gap-3">
          <div className="w-6 h-6 border-2 border-stone-300 border-t-stone-800 rounded-full animate-spin" />
          <span className="text-xs font-semibold uppercase tracking-wider">Carregando fotógrafos...</span>
        </div>
      ) : filteredPhotographers.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl py-14 text-center text-stone-500 text-sm">
          Nenhum fotógrafo encontrado com os filtros selecionados.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPhotographers.map((p) => {
            const effective = getPhotographerPlan(p);
            const stats = statsByPhotographer[p.id] || { galleries: 0, activeGalleries: 0, storageBytes: 0, clients: 0 };
            const usedBytes = Math.max(stats.storageBytes, Number(p.storage_used_bytes) || 0);
            const usagePct = getStorageUsagePercent(usedBytes, effective.storageLimitBytes);
            const isSuspended = p.account_status === 'suspended';
            const isSelf = p.id === currentUser?.uid;
            const isExpanded = expandedUid === p.id;
            const isSaving = savingUid === p.id;

            return (
              <div
                key={p.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 transition-all ${
                  isSuspended ? 'border-red-200 bg-red-50/30' : 'border-stone-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Info */}
                  <div className="flex items-start gap-3 min-w-0">
                    {p.logo_url ? (
                      <img
                        src={p.logo_url}
                        alt={p.studio_name || 'Estúdio'}
                        className="w-11 h-11 rounded-xl object-cover border border-stone-200 shrink-0 bg-stone-50"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-stone-900 text-white font-serif font-bold text-sm flex items-center justify-center shrink-0">
                        {(p.studio_name || p.nome || p.email || 'F').slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-sm text-stone-900 truncate">
                          {p.studio_name || p.nome || 'Sem nome'}
                        </h3>
                        {isSelf && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold uppercase">
                            Você (Super Admin)
                          </span>
                        )}
                        {effective.courtesy?.active && (
                          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 text-[10px] font-bold uppercase">
                            🎁 Cortesia {effective.name} ({effective.courtesy.daysLeft}d)
                          </span>
                        )}
                        {isSuspended ? (
                          <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold uppercase">
                            Suspensa
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
                            Ativa
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-stone-500 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>{p.email || '—'}</span>
                        {p.whatsapp && <span>WhatsApp: {p.whatsapp}</span>}
                        <span>Cadastro: {formatShortDate(p.created_at)}</span>
                      </div>

                      <div className="text-[11px] text-stone-500 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          <strong className="text-stone-800">{stats.galleries}</strong> galerias ({stats.activeGalleries} ativas)
                        </span>
                        <span>
                          <strong className="text-stone-800">{stats.clients}</strong> clientes
                        </span>
                        <span>
                          Modo: <strong className="text-amber-800">{BILLING_MODES[effective.billingMode]?.shortLabel || 'Mensal'}</strong>
                        </span>
                        <span>
                          🎟️ <strong className="text-stone-800">{effective.creditsBalance.toLocaleString('pt-BR')}</strong> créd.
                        </span>
                        <span>
                          🤳 <strong className="text-emerald-700">{effective.faceCreditsBalance.toLocaleString('pt-BR')}</strong> faciais
                        </span>
                        <span className="inline-flex items-center gap-2">
                          <span>
                            Storage: <strong className="text-stone-800">{formatBytes(usedBytes)}</strong> /{' '}
                            {formatBytes(effective.storageLimitBytes)} ({usagePct}%)
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Plan selector */}
                    <div className="inline-flex rounded-xl border border-stone-200 p-0.5 bg-stone-50">
                      {PLAN_LIST.map((planOption) => {
                        const active = effective.id === planOption.id;
                        return (
                          <button
                            key={planOption.id}
                            type="button"
                            disabled={isSaving}
                            onClick={() => !active && handleChangePlan(p, planOption.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                              active
                                ? 'bg-stone-900 text-white shadow-xs'
                                : 'text-stone-600 hover:text-stone-900 hover:bg-white'
                            }`}
                          >
                            {planOption.name}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (isExpanded) {
                          setExpandedUid(null);
                        } else {
                          setExpandedUid(p.id);
                          setCustomStorageGb((prev) => ({
                            ...prev,
                            [p.id]: Number((effective.storageLimitBytes / GB).toFixed(2))
                          }));
                          setCustomMaxGalleries((prev) => ({
                            ...prev,
                            [p.id]: effective.maxActiveGalleries
                          }));
                          setCustomCreditsInput((prev) => ({
                            ...prev,
                            [p.id]: effective.creditsBalance
                          }));
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold"
                    >
                      {isExpanded ? 'Fechar Detalhes' : '⚙️ Limites & Recursos'}
                    </button>

                    {!isSelf && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleToggleSuspended(p)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                          isSuspended
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200'
                        }`}
                      >
                        {isSuspended ? 'Reativar' : 'Suspender'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Overrides Drawer */}
                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-stone-200 space-y-4">
                    {/* Cortesia / Teste Grátis por Tempo Determinado */}
                    <div className="bg-purple-50/60 rounded-xl p-4 border border-purple-200/80 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-purple-950">
                            🎁 Cortesia / Teste Grátis por Tempo Determinado
                          </h4>
                          <p className="text-[11px] text-purple-800">
                            {effective.courtesy?.active
                              ? `Ativa no plano ${effective.name} até ${effective.courtesy.untilDate?.toLocaleDateString('pt-BR')} (${effective.courtesy.daysLeft} dias restantes)${effective.courtesy.note ? ` · "${effective.courtesy.note}"` : ''}. Ao vencer, volta automaticamente para o plano base.`
                              : 'Libere acesso gratuito temporário a qualquer plano pago para testes ou parcerias. Ao vencer, retorna ao plano normal automaticamente.'}
                          </p>
                        </div>

                        {effective.courtesy?.active && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleRevokeCourtesy(p)}
                            className="px-3 py-1.5 rounded-lg bg-white hover:bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold"
                          >
                            Encerrar Cortesia
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={courtesyPlanByUid[p.id] || p.courtesy_plan || 'pro'}
                          onChange={(e) =>
                            setCourtesyPlanByUid((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-purple-300 bg-white text-xs font-semibold text-purple-950"
                        >
                          <option value="pro">Cortesia: Pro 5 GB</option>
                          <option value="studio">Cortesia: Studio 20 GB</option>
                          <option value="master">Cortesia: Master 70 GB</option>
                        </select>

                        <input
                          type="text"
                          value={courtesyNoteByUid[p.id] ?? p.courtesy_note ?? ''}
                          onChange={(e) =>
                            setCourtesyNoteByUid((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          placeholder="Motivo (ex: Teste beta, Parceiro...)"
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-purple-300 bg-white text-xs"
                        />

                        {[7, 15, 30, 60, 90].map((days) => (
                          <button
                            key={days}
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleGrantCourtesy(p, days)}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold"
                          >
                            +{days} dias
                          </button>
                        ))}
                      </div>

                      {/* Limite de Fotos no Reconhecimento Facial durante a Cortesia */}
                      <div className="pt-2.5 border-t border-purple-200/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-purple-900">
                          <strong>🤳 Limite Facial na Cortesia:</strong>{' '}
                          {effective.courtesyFaceLimit !== null ? (
                            <span>
                              <strong>{effective.courtesyFaceUsed}</strong> / {effective.courtesyFaceLimit} fotos indexadas
                              ({effective.courtesyFaceRemaining} restantes)
                            </span>
                          ) : (
                            <span className="text-purple-700">Sem limite extra (0 = ilimitado)</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="50"
                            value={courtesyFaceLimitByUid[p.id] ?? p.courtesy_face_limit ?? ''}
                            onChange={(e) =>
                              setCourtesyFaceLimitByUid((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Ex: 500 fotos (0=livre)"
                            className="w-40 px-2.5 py-1 rounded-lg border border-purple-300 bg-white text-xs"
                          />
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleSaveCourtesyFaceLimit(p, false)}
                            className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-semibold"
                          >
                            Salvar Limite
                          </button>
                          {(Number(p.courtesy_face_used) || 0) > 0 && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSaveCourtesyFaceLimit(p, true)}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-purple-100 border border-purple-300 text-purple-900 text-[11px] font-semibold"
                            >
                              Zerar Uso
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Modo de Cobrança + Recarga de Créditos (Selpics 60% / Híbrido) */}
                    <div className="bg-amber-50/50 rounded-xl p-4 border border-amber-200/80 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-950">
                            🎟️ Modo Híbrido & Créditos de Fotos (Padrão Selpics)
                          </h4>
                          <p className="text-[11px] text-amber-800">
                            Saldo atual: <strong>{effective.creditsBalance.toLocaleString('pt-BR')} créditos</strong> · Já consumidos: {effective.creditsUsed.toLocaleString('pt-BR')} fotos
                          </p>
                        </div>

                        <div className="inline-flex rounded-xl border border-amber-300 p-0.5 bg-white">
                          {BILLING_MODE_LIST.map((modeOpt) => {
                            const active = effective.billingMode === modeOpt.id;
                            return (
                              <button
                                key={modeOpt.id}
                                type="button"
                                disabled={isSaving}
                                onClick={() => !active && handleChangeBillingMode(p, modeOpt.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                                  active
                                    ? 'bg-amber-600 text-white shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                {modeOpt.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleAddCredits(p, 200)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold"
                        >
                          +200 (Bônus)
                        </button>
                        {CREDIT_PACKS.map((pack) => (
                          <button
                            key={pack.id}
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleAddCredits(p, pack.credits)}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold"
                          >
                            +{pack.credits.toLocaleString('pt-BR')} ({pack.priceLabel})
                          </button>
                        ))}

                        <div className="flex items-center gap-1.5 ml-auto">
                          <input
                            type="number"
                            min="0"
                            value={customCreditsInput[p.id] ?? ''}
                            onChange={(e) =>
                              setCustomCreditsInput((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Saldo exato"
                            className="w-28 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleSetExactCredits(p)}
                            className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-semibold"
                          >
                            Definir Saldo
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Créditos de Reconhecimento Facial (AWS Rekognition — agregável a qualquer plano) */}
                    <div className="bg-emerald-50/50 rounded-xl p-4 border border-emerald-200/80 space-y-3">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                          🤳 Créditos de Reconhecimento Facial (AWS Rekognition)
                        </h4>
                        <p className="text-[11px] text-emerald-800">
                          Saldo atual: <strong>{effective.faceCreditsBalance.toLocaleString('pt-BR')} créditos faciais</strong> · Já indexadas: {effective.faceCreditsUsed.toLocaleString('pt-BR')} fotos (1 foto = 1 crédito facial · agregável a qualquer plano)
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleAddFaceCredits(p, 100)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-950 text-[11px] font-bold"
                        >
                          +100 (Teste)
                        </button>
                        {FACE_CREDIT_PACKS.map((pack) => (
                          <button
                            key={pack.id}
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleAddFaceCredits(p, pack.credits)}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-950 text-[11px] font-bold"
                          >
                            +{pack.credits.toLocaleString('pt-BR')} ({pack.priceLabel})
                          </button>
                        ))}

                        <div className="flex items-center gap-1.5 ml-auto">
                          <input
                            type="number"
                            min="0"
                            value={customFaceCreditsInput[p.id] ?? ''}
                            onChange={(e) =>
                              setCustomFaceCreditsInput((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Saldo facial"
                            className="w-28 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs"
                          />
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleSetExactFaceCredits(p)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold"
                          >
                            Definir Facial
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Custom Quotas */}
                    <div className="bg-stone-50 rounded-xl p-4 border border-stone-200/80">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 mb-3">
                        Cotas Personalizadas (Override)
                      </h4>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                            Limite de Storage (GB)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="0.1"
                            value={customStorageGb[p.id] ?? ''}
                            onChange={(e) =>
                              setCustomStorageGb((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs"
                          />
                          <span className="text-[10px] text-stone-400">
                            Ex: 0.5 = 500 MB · 3 = 3 GB · 10 = 10 GB
                          </span>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                            Máx. Galerias Ativas
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={customMaxGalleries[p.id] ?? ''}
                            onChange={(e) =>
                              setCustomMaxGalleries((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs"
                          />
                          <span className="text-[10px] text-stone-400">Use 999 para ilimitado</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 mt-3">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleSaveCustomQuotas(p)}
                          className="px-3.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold"
                        >
                          Salvar Limites
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleResetOverrides(p)}
                          className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-100 text-stone-600 text-xs font-medium"
                        >
                          Resetar para padrão do plano
                        </button>
                      </div>
                    </div>

                    {/* Individual Features Toggle */}
                    <div className="bg-stone-50 rounded-xl p-4 border border-stone-200/80">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 mb-3">
                        Liberação Individual de Recursos
                      </h4>
                      <div className="space-y-2">
                        {Object.entries(FEATURE_LABELS).map(([featureKey, meta]) => {
                          const enabled = Boolean(effective.features?.[featureKey]);
                          return (
                            <div
                              key={featureKey}
                              className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-stone-200"
                            >
                              <div>
                                <div className="text-xs font-medium text-stone-800">{meta.label}</div>
                                <div className="text-[10px] text-stone-400">Padrão a partir do plano {meta.minPlan}</div>
                              </div>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleToggleFeatureOverride(p, featureKey, enabled)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                  enabled
                                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                    : 'bg-stone-100 text-stone-500 hover:bg-stone-200'
                                }`}
                              >
                                {enabled ? '✓ Liberado' : 'Bloqueado'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    </div>

                    {/* Zona de Limpeza de Storage e Exclusão da Conta */}
                    <div className="bg-red-50/50 rounded-xl p-4 border border-red-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-red-900">
                          ⚠️ Limpeza de Storage & Exclusão de Conta
                        </h4>
                        <p className="text-[11px] text-red-800/80 mt-0.5">
                          Libere todas as fotos da nuvem R2 mantendo o cadastro, ou exclua permanentemente o usuário e todos os seus dados.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handlePurgePhotographerStorage(p)}
                          className="px-3.5 py-2 rounded-lg bg-white hover:bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          🧹 Liberar Storage (R2)
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleDeletePhotographerAccount(p)}
                          className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          🗑️ Excluir Usuário
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </>
      )}
    </div>
  );
}
