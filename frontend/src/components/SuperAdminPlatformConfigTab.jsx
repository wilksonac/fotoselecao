import React, { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { FEATURE_LABELS } from '../lib/plans';
import {
  buildDefaultPlatformConfig,
  mergePlatformConfig,
  formatStorageShortLabel,
  formatBrlPrice
} from '../lib/platformConfig';

/**
 * Painel completo de configuração dinâmica da plataforma (CMS + Gestão de Planos/Créditos)
 * dentro do Super Admin. Salva em `saas_settings/platform` no Firestore.
 */
export default function SuperAdminPlatformConfigTab({ currentUser, showToast }) {
  const [config, setConfig] = useState(() => buildDefaultPlatformConfig());
  const [subTab, setSubTab] = useState('site'); // 'site' | 'plans' | 'credits'
  const [saving, setSaving] = useState(false);
  const [loadedFromDb, setLoadedFromDb] = useState(false);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      doc(db, 'saas_settings', 'platform'),
      (snap) => {
        if (snap.exists()) {
          setConfig(mergePlatformConfig(snap.data()));
          setLoadedFromDb(true);
        }
      },
      (err) => {
        console.error('[SUPER ADMIN] Erro ao ler saas_settings/platform:', err);
      }
    );
    return () => unsub();
  }, []);

  const updateSite = (field, value) => {
    setConfig((prev) => ({
      ...prev,
      site: { ...prev.site, [field]: value }
    }));
  };

  const updatePlan = (planId, field, value) => {
    setConfig((prev) => ({
      ...prev,
      plans: {
        ...prev.plans,
        [planId]: {
          ...prev.plans[planId],
          [field]: value
        }
      }
    }));
  };

  const togglePlanFeature = (planId, featureKey) => {
    setConfig((prev) => {
      const currentVal = Boolean(prev.plans[planId]?.features?.[featureKey]);
      return {
        ...prev,
        plans: {
          ...prev.plans,
          [planId]: {
            ...prev.plans[planId],
            features: {
              ...prev.plans[planId].features,
              [featureKey]: !currentVal
            }
          }
        }
      };
    });
  };

  const updateCreditPack = (index, field, value) => {
    setConfig((prev) => {
      const nextPacks = [...prev.creditPacks];
      nextPacks[index] = { ...nextPacks[index], [field]: value };
      return { ...prev, creditPacks: nextPacks };
    });
  };

  const updateFaceCreditPack = (index, field, value) => {
    setConfig((prev) => {
      const nextPacks = [...(prev.faceCreditPacks || [])];
      nextPacks[index] = { ...nextPacks[index], [field]: value };
      return { ...prev, faceCreditPacks: nextPacks };
    });
  };

  const handleSave = async () => {
    if (!db) return;
    setSaving(true);
    try {
      const sanitized = mergePlatformConfig(config);
      await setDoc(
        doc(db, 'saas_settings', 'platform'),
        {
          ...sanitized,
          updated_at: new Date().toISOString(),
          updated_by: currentUser?.email || ''
        },
        { merge: true }
      );
      showToast('Configurações do site e dos planos salvas! Alterações já estão ao vivo.', 'success');
    } catch (err) {
      console.error('[SUPER ADMIN] Erro ao salvar saas_settings/platform:', err);
      showToast(`Erro ao salvar configurações: ${err?.message || 'verifique as regras do Firestore'}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    if (!window.confirm('Restaurar todos os textos, preços e recursos para os valores padrão? (Você ainda precisará clicar em Salvar para aplicar)')) {
      return;
    }
    setConfig(buildDefaultPlatformConfig());
    showToast('Padrões restaurados na tela. Clique em "Salvar Alterações" para aplicar no site.', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Ações */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-xl font-semibold text-stone-900">
              Configuração Dinâmica do Site & Planos
            </h2>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${loadedFromDb ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-stone-100 text-stone-600'}`}>
              {loadedFromDb ? 'Sincronizado na Nuvem' : 'Usando Padrão Local'}
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            Edite valores, limites, recursos de cada plano, pacotes de créditos, contatos e opções da página inicial em tempo real, sem mexer em código.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-stone-50 border border-stone-200 text-stone-600 text-xs font-semibold transition-colors"
          >
            ↩️ Restaurar Padrões
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors"
          >
            {saving ? 'Salvando...' : '💾 Salvar Alterações no Site'}
          </button>
        </div>
      </div>

      {/* Sub-abas internas */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'site', label: '🌐 Site, Contatos & Cadastro' },
          { id: 'plans', label: '📦 Planos Mensais (4)' },
          { id: 'credits', label: '🎟️ Pacotes de Fotos (4)' },
          { id: 'face_credits', label: '🤳 Pacotes Faciais (4)' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              subTab === tab.id
                ? 'bg-amber-500 text-stone-950 shadow-xs'
                : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SUB-ABA 1: SITE, TEXTOS, CONTATOS & CADASTRO */}
      {subTab === 'site' && (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Textos e Identidade */}
          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-4 shadow-xs">
            <h3 className="font-serif text-lg font-semibold text-stone-900 border-b border-stone-100 pb-2">
              Identidade & Textos da Página Inicial
            </h3>

            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Nome da Plataforma</label>
                <input
                  type="text"
                  value={config.site.brandName}
                  onChange={(e) => updateSite('brandName', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Subtítulo da Marca</label>
                <input
                  type="text"
                  value={config.site.brandSubtitle}
                  onChange={(e) => updateSite('brandSubtitle', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-stone-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Banner de Aviso / Promoção no Topo (opcional — deixe vazio para ocultar)
              </label>
              <input
                type="text"
                value={config.site.announcementBanner || ''}
                onChange={(e) => updateSite('announcementBanner', e.target.value)}
                placeholder="Ex: 🔥 Oferta de lançamento: Plano Pro com 50% OFF!"
                className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-stone-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Título Principal (Hero)</label>
              <input
                type="text"
                value={config.site.heroTitle}
                onChange={(e) => updateSite('heroTitle', e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-stone-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Subtítulo do Hero</label>
              <textarea
                rows={3}
                value={config.site.heroSubtitle}
                onChange={(e) => updateSite('heroSubtitle', e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-stone-900 resize-none"
              />
            </div>

            <div className="pt-2 border-t border-stone-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-3">
                Contatos do Fale Conosco
              </h4>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={config.site.supportEmail}
                    onChange={(e) => updateSite('supportEmail', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Telefone Exibido</label>
                  <input
                    type="text"
                    value={config.site.supportPhoneDisplay}
                    onChange={(e) => updateSite('supportPhoneDisplay', e.target.value)}
                    placeholder="(99) 99111-1456"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">WhatsApp (com DDI 55)</label>
                  <input
                    type="text"
                    value={config.site.supportWhatsappDigits}
                    onChange={(e) => updateSite('supportWhatsappDigits', e.target.value.replace(/\D/g, ''))}
                    placeholder="5599991111456"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-mono focus:outline-none focus:border-stone-900"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Regras de Cadastro & Módulos da Home */}
          <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-5 shadow-xs">
            <h3 className="font-serif text-lg font-semibold text-stone-900 border-b border-stone-100 pb-2">
              Opções de Cadastro & Exibição
            </h3>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Créditos Grátis de Boas-Vindas (modelo Por Créditos)
              </label>
              <input
                type="number"
                min="0"
                max="5000"
                value={config.site.welcomeBonusCredits}
                onChange={(e) => updateSite('welcomeBonusCredits', Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm font-semibold focus:outline-none focus:border-stone-900"
              />
              <p className="text-[11px] text-stone-400 mt-1">
                Recebido apenas por quem escolher o modelo "Por Créditos" no cadastro.
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  key: 'requireEmailVerification',
                  title: 'Verificação de E-mail obrigatória (2 etapas)',
                  desc: 'Exige que novos fotógrafos confirmem o e-mail antes de abrir o painel.'
                },
                {
                  key: 'allowRegistration',
                  title: 'Permitir novos cadastros públicos',
                  desc: 'Se desligado, apenas fotógrafos já cadastrados conseguem entrar.'
                },
                {
                  key: 'showDemoSection',
                  title: 'Mostrar Demonstração Interativa na Home',
                  desc: 'Galeria clicável de teste para visitantes simularem a seleção.'
                },
                {
                  key: 'showMonthlyPlans',
                  title: 'Oferecer Planos Mensais (Nuvem)',
                  desc: 'Exibe os planos mensais na home e como opção no cadastro.'
                },
                {
                  key: 'showCreditPacks',
                  title: 'Oferecer Pacotes de Créditos (Selpics)',
                  desc: 'Exibe os pacotes de créditos na home e como opção no cadastro.'
                }
              ].map((toggle) => (
                <label
                  key={toggle.key}
                  className="flex items-start justify-between gap-3 p-3 rounded-xl bg-stone-50 border border-stone-200/80 cursor-pointer hover:border-stone-300 transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-900">{toggle.title}</div>
                    <div className="text-[11px] text-stone-500 mt-0.5">{toggle.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(config.site[toggle.key])}
                    onChange={(e) => updateSite(toggle.key, e.target.checked)}
                    className="mt-1 w-4 h-4 accent-stone-900 rounded cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 2: PLANOS MENSAIS */}
      {subTab === 'plans' && (
        <div className="grid md:grid-cols-2 gap-5">
          {['starter', 'pro', 'studio', 'master'].map((planId) => {
            const p = config.plans[planId];
            if (!p) return null;
            return (
              <div
                key={planId}
                className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4 shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-amber-700">
                      ID: {planId}
                    </span>
                    <h3 className="font-serif text-xl font-semibold text-stone-900">{p.name}</h3>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-stone-900">
                      {p.priceMonthly <= 0 ? 'Grátis' : `${formatBrlPrice(p.priceMonthly)}/mês`}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      {formatStorageShortLabel((Number(p.storageMb) || 0) * 1024 * 1024)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Nome do Plano</label>
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => updatePlan(planId, 'name', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Selo / Badge</label>
                    <input
                      type="text"
                      value={p.badge}
                      onChange={(e) => updatePlan(planId, 'badge', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-700 mb-1">Descrição curta</label>
                  <input
                    type="text"
                    value={p.tagline}
                    onChange={(e) => updatePlan(planId, 'tagline', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Preço/mês (R$)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={p.priceMonthly}
                      onChange={(e) => updatePlan(planId, 'priceMonthly', parseFloat(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Espaço (em MB)</label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={p.storageMb}
                      onChange={(e) => updatePlan(planId, 'storageMb', parseInt(e.target.value, 10) || 0)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
                    />
                    <span className="text-[10px] text-stone-400">1024 MB = 1 GB</span>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Máx. Galerias</label>
                    <input
                      type="number"
                      min="1"
                      value={p.maxActiveGalleries}
                      onChange={(e) => updatePlan(planId, 'maxActiveGalleries', parseInt(e.target.value, 10) || 1)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
                    />
                    <span className="text-[10px] text-stone-400">999 = ilimitado</span>
                  </div>
                </div>

                {/* Recursos Liberados neste Plano */}
                <div className="pt-2 border-t border-stone-100">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-2">
                    Recursos Liberados no Painel
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {Object.entries(FEATURE_LABELS).map(([featKey, meta]) => (
                      <label
                        key={featKey}
                        className="flex items-center gap-2 p-2 rounded-lg bg-stone-50 border border-stone-200/70 text-[11px] cursor-pointer hover:bg-stone-100"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(p.features?.[featKey])}
                          onChange={() => togglePlanFeature(planId, featKey)}
                          className="w-3.5 h-3.5 accent-stone-900"
                        />
                        <span className="text-stone-700 leading-tight">{meta.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Lista de Destaques (Bullets) */}
                <div>
                  <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                    Lista de Benefícios exibida no card (1 por linha)
                  </label>
                  <textarea
                    rows={4}
                    value={(p.highlights || []).join('\n')}
                    onChange={(e) =>
                      updatePlan(
                        planId,
                        'highlights',
                        e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-300 text-xs leading-relaxed"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-ABA 3: PACOTES DE CRÉDITOS */}
      {subTab === 'credits' && (
        <div className="grid md:grid-cols-2 gap-5">
          {config.creditPacks.map((pack, idx) => {
            const unitCost = pack.credits > 0 ? pack.price / pack.credits : 0;
            return (
              <div
                key={pack.id || idx}
                className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-amber-700">
                      Pacote #{idx + 1}
                    </span>
                    <h3 className="font-serif text-xl font-semibold text-stone-900">{pack.name}</h3>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-stone-900">{formatBrlPrice(pack.price)}</div>
                    <div className="text-[11px] text-emerald-700 font-medium">
                      R$ {unitCost.toFixed(3).replace('.', ',')} / foto
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Nome</label>
                    <input
                      type="text"
                      value={pack.name}
                      onChange={(e) => updateCreditPack(idx, 'name', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Selo / Badge</label>
                    <input
                      type="text"
                      value={pack.badge}
                      onChange={(e) => updateCreditPack(idx, 'badge', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Qtd. Créditos (fotos)</label>
                    <input
                      type="number"
                      min="1"
                      value={pack.credits}
                      onChange={(e) => updateCreditPack(idx, 'credits', parseInt(e.target.value, 10) || 1)}
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Preço (R$)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={pack.price}
                      onChange={(e) => updateCreditPack(idx, 'price', parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-stone-700 mb-1">Descrição curta</label>
                  <input
                    type="text"
                    value={pack.tagline}
                    onChange={(e) => updateCreditPack(idx, 'tagline', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-ABA 4: PACOTES DE RECONHECIMENTO FACIAL */}
      {subTab === 'face_credits' && (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-900">
            <strong>💡 Custo AWS Rekognition:</strong> ~US$ 1,00 por 1.000 fotos indexadas (~R$ 6,50–7,50 com IOF). Mantenha o preço acima do custo para garantir lucro líquido em qualquer volume!
          </div>
          <div className="grid md:grid-cols-2 gap-5">
            {(config.faceCreditPacks || []).map((pack, idx) => {
              const unitCost = pack.credits > 0 ? pack.price / pack.credits : 0;
              return (
                <div
                  key={pack.id || idx}
                  className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3.5 shadow-xs"
                >
                  <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
                        Pacote Facial #{idx + 1}
                      </span>
                      <h3 className="font-serif text-xl font-semibold text-stone-900">{pack.name}</h3>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-stone-900">{formatBrlPrice(pack.price)}</div>
                      <div className="text-[11px] text-emerald-700 font-medium">
                        R$ {unitCost.toFixed(3).replace('.', ',')} / foto
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">Nome</label>
                      <input
                        type="text"
                        value={pack.name}
                        onChange={(e) => updateFaceCreditPack(idx, 'name', e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">Selo / Badge</label>
                      <input
                        type="text"
                        value={pack.badge}
                        onChange={(e) => updateFaceCreditPack(idx, 'badge', e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">Qtd. Fotos Indexáveis</label>
                      <input
                        type="number"
                        min="1"
                        value={pack.credits}
                        onChange={(e) => updateFaceCreditPack(idx, 'credits', parseInt(e.target.value, 10) || 1)}
                        className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">Preço (R$)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={pack.price}
                        onChange={(e) => updateFaceCreditPack(idx, 'price', parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">Descrição curta</label>
                    <input
                      type="text"
                      value={pack.tagline}
                      onChange={(e) => updateFaceCreditPack(idx, 'tagline', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
