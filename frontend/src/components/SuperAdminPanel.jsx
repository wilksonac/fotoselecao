import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, updateDoc, deleteField, increment } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  PLANS,
  PLAN_LIST,
  BILLING_MODES,
  BILLING_MODE_LIST,
  CREDIT_PACKS,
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
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedUid, setExpandedUid] = useState(null);
  const [savingUid, setSavingUid] = useState(null);
  const [customStorageGb, setCustomStorageGb] = useState({});
  const [customMaxGalleries, setCustomMaxGalleries] = useState({});
  const [customCreditsInput, setCustomCreditsInput] = useState({});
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

    return () => {
      unsubPhotographers();
      unsubEvents();
      unsubClients();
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

        if (!isSuspended) {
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
            Gestão da Plataforma FOTOSELECAO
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
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
