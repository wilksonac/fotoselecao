import React, { useEffect, useRef, useState } from 'react';
import { addDoc, collection, doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  PLAN_LIST,
  CREDIT_PACKS,
  FACE_CREDIT_PACKS,
  BILLING_MODES,
  FEATURE_LABELS,
  getPhotographerPlan,
  formatBytes,
  getStorageUsagePercent
} from '../lib/plans';
import { generatePixBrCode } from '../lib/pixBrCode';
import { uploadBlobToR2, deleteKeysFromR2 } from '../lib/r2Storage';

const BRAND_PRESETS = [
  { label: 'Preto Editorial', value: '#1c1917' },
  { label: 'Âmbar Dourado', value: '#b45309' },
  { label: 'Verde Oliva', value: '#3f6212' },
  { label: 'Azul Marinho', value: '#1e3a5f' },
  { label: 'Vinho Clássico', value: '#7f1d1d' },
  { label: 'Terracota', value: '#9a3412' }
];

/**
 * Modal de personalização da marca, contatos e visão do plano / cota de storage do fotógrafo.
 */
export default function PhotographerProfileModal({
  profile,
  storageUsedBytes = 0,
  dynamicPlanList = PLAN_LIST,
  dynamicCreditPacks = CREDIT_PACKS,
  dynamicFaceCreditPacks = FACE_CREDIT_PACKS,
  initialTab = 'brand',
  onSaveProfile,
  onClose
}) {
  const effectivePlan = getPhotographerPlan(profile);
  const canCustomBrand = Boolean(effectivePlan.features.customBranding);

  const [studioName, setStudioName] = useState(profile?.studio_name || '');
  const [nome, setNome] = useState(profile?.nome || '');
  const [brandColor, setBrandColor] = useState(profile?.brand_color || '#1c1917');
  const [watermarkText, setWatermarkText] = useState(profile?.watermark_text || profile?.studio_name || '');
  const [logoUrl, setLogoUrl] = useState(profile?.logo_url || '');
  const [logoStoragePath, setLogoStoragePath] = useState(profile?.logo_storage_path || '');
  const [telefone, setTelefone] = useState(profile?.telefone || '');
  const [whatsapp, setWhatsapp] = useState(profile?.whatsapp || '');
  const [instagram, setInstagram] = useState(profile?.instagram || '');
  const [email, setEmail] = useState(profile?.email || '');
  const [endereco, setEndereco] = useState(profile?.endereco || '');

  const [activeSubTab, setActiveSubTab] = useState(
    initialTab === 'plan' || initialTab === 'plan-face' ? 'plan' : 'brand'
  ); // 'brand' | 'plan'
  const faceCreditsSectionRef = useRef(null);

  useEffect(() => {
    if (initialTab === 'plan-face') {
      setTimeout(() => {
        faceCreditsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    }
  }, [initialTab]);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [saasBilling, setSaasBilling] = useState(null);
  const [autoPixEnabled, setAutoPixEnabled] = useState(false);
  const [checkoutItem, setCheckoutItem] = useState(null);
  const [autoPixLoading, setAutoPixLoading] = useState(false);
  const [autoPixData, setAutoPixData] = useState(null);
  const [autoPixError, setAutoPixError] = useState('');
  const [autoPixChecking, setAutoPixChecking] = useState(false);
  const [autoPixApproved, setAutoPixApproved] = useState(false);
  const [pixCopied, setPixCopied] = useState(false);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [paymentSubmitted, setPaymentSubmitted] = useState(false);

  useEffect(() => {
    if (activeSubTab !== 'plan') return;
    if (db) {
      getDoc(doc(db, 'saas_settings', 'billing'))
        .then((snap) => {
          if (snap.exists()) setSaasBilling(snap.data());
        })
        .catch((err) => console.warn('[SAAS BILLING] Erro ao carregar recebimento:', err));
    }
    fetch('/api/saas-pix?action=config')
      .then((r) => (r.ok ? r.json() : { autoPixEnabled: false }))
      .then((data) => setAutoPixEnabled(Boolean(data?.autoPixEnabled)))
      .catch(() => setAutoPixEnabled(false));
  }, [activeSubTab]);

  const checkoutBoxRef = useRef(null);

  const startCheckout = async (item) => {
    setCheckoutItem(item);
    setPaymentSubmitted(false);
    setPixCopied(false);
    setAutoPixData(null);
    setAutoPixError('');
    setAutoPixApproved(false);

    // Rola automaticamente até a caixa de checkout PIX para o fotógrafo ver na hora
    setTimeout(() => {
      checkoutBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);

    if (!autoPixEnabled) return;

    setAutoPixLoading(true);
    try {
      const idToken = await auth?.currentUser?.getIdToken?.();
      if (!idToken) throw new Error('Sessão expirada. Faça login novamente.');

      const res = await fetch('/api/saas-pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          action: 'create',
          type: item.type,
          itemId: item.id,
          payerEmail: profile?.email || auth?.currentUser?.email || '',
          payerName: profile?.studio_name || profile?.nome || 'Fotógrafo'
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.paymentId) {
        throw new Error(data?.error || 'Não foi possível gerar o PIX automático agora.');
      }
      setAutoPixData(data);
    } catch (err) {
      console.error('[SAAS PIX] Erro ao gerar PIX automático:', err);
      setAutoPixError(err.message || 'Erro ao gerar PIX automático.');
    } finally {
      setAutoPixLoading(false);
    }
  };

  const checkAutoPixNow = async (manual = false) => {
    if (!autoPixData?.paymentId || autoPixApproved) return;
    if (manual) setAutoPixChecking(true);
    try {
      const idToken = await auth?.currentUser?.getIdToken?.();
      if (!idToken) return;
      const res = await fetch('/api/saas-pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          action: 'check',
          paymentId: autoPixData.paymentId
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.isApproved) {
        if (data.serverActivated) {
          setAutoPixApproved(true);
        } else {
          setAutoPixError(
            `Pagamento PIX aprovado (#${data.paymentId}), mas FIREBASE_SERVICE_ACCOUNT_JSON não está ativa no servidor. Informe o ID ao suporte.`
          );
        }
      }
    } catch (err) {
      if (manual) console.error('[SAAS PIX] Erro ao verificar PIX:', err);
    } finally {
      if (manual) setAutoPixChecking(false);
    }
  };

  // Polling automático a cada 3.5s + verificação imediata ao voltar do app do banco
  useEffect(() => {
    if (!autoPixData?.paymentId || autoPixApproved) return;
    const interval = setInterval(() => {
      checkAutoPixNow(false);
    }, 3500);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkAutoPixNow(false);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [autoPixData?.paymentId, autoPixApproved]);

  const pixBrCode = checkoutItem && saasBilling?.pix_key
    ? generatePixBrCode({
        pixKey: saasBilling.pix_key,
        merchantName: saasBilling.merchant_name || 'FOTOSELECAO',
        merchantCity: saasBilling.merchant_city || 'BRASIL',
        amount: checkoutItem.amount,
        txid: `FS${String(profile?.uid || profile?.id || '').slice(0, 6)}${Date.now().toString().slice(-5)}`
      })
    : '';

  const handleCopyPixCode = async () => {
    const textToCopy = autoPixData?.qrCode || pixBrCode || saasBilling?.pix_key || '';
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setPixCopied(true);
      setTimeout(() => setPixCopied(false), 3000);
    } catch {
      setPixCopied(false);
    }
  };

  const handleRegisterPaymentRequest = async () => {
    if (!checkoutItem || !db) return;
    setIsSubmittingPayment(true);
    try {
      await addDoc(collection(db, 'saas_payments'), {
        photographer_id: profile?.uid || profile?.id || '',
        photographer_name: profile?.studio_name || profile?.nome || 'Fotógrafo',
        photographer_email: profile?.email || '',
        type: checkoutItem.type,
        item_id: checkoutItem.id,
        item_label: checkoutItem.label,
        plan_id: checkoutItem.planId || null,
        credits_amount: checkoutItem.credits || 0,
        amount: Number(checkoutItem.amount) || 0,
        status: 'pending',
        created_at: new Date().toISOString()
      });
      setPaymentSubmitted(true);
    } catch (err) {
      console.error('[SAAS BILLING] Erro ao registrar pedido de pagamento:', err);
      setFeedback('Não foi possível registrar o pedido agora. Envie o comprovante pelo WhatsApp.');
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const cleanSupportPhone = String(saasBilling?.whatsapp || '').replace(/\D/g, '');
  const formattedSupportPhone = cleanSupportPhone
    ? (cleanSupportPhone.startsWith('55') ? cleanSupportPhone : `55${cleanSupportPhone}`)
    : '';
  const buildSupportWhatsappUrl = (item) => {
    const msg = `Olá! Acabei de solicitar/pagar *${item.label}* (${item.priceLabel}) no FOTO SELEÇÃO.\nEstúdio: ${profile?.studio_name || profile?.nome || '-'}\nE-mail: ${profile?.email || '-'}\nSegue o comprovante para liberação!`;
    return formattedSupportPhone
      ? `https://api.whatsapp.com/send?phone=${formattedSupportPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
  };

  const usagePercent = getStorageUsagePercent(storageUsedBytes, effectivePlan.storageLimitBytes);

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!canCustomBrand) {
      setFeedback('Upload de logo personalizada disponível a partir do plano Pro.');
      return;
    }

    setIsUploadingLogo(true);
    setFeedback('');
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const relPath = `branding/logo_${Date.now()}.${ext}`;
      const uploaded = await uploadBlobToR2(file, {
        relativePath: relPath,
        contentType: file.type || 'image/png'
      });

      if (logoStoragePath) {
        deleteKeysFromR2([logoStoragePath]).catch(() => {});
      }

      setLogoUrl(uploaded.publicUrl);
      setLogoStoragePath(uploaded.storagePath);
      setFeedback('Logo enviada com sucesso! Clique em Salvar para aplicar.');
    } catch (err) {
      setFeedback(`Erro ao enviar logo: ${err.message}`);
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (logoStoragePath) {
      deleteKeysFromR2([logoStoragePath]).catch(() => {});
    }
    setLogoUrl('');
    setLogoStoragePath('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback('');
    try {
      await onSaveProfile({
        studio_name: studioName.trim() || 'Meu Estúdio',
        nome: nome.trim() || studioName.trim(),
        brand_color: canCustomBrand ? brandColor : '#1c1917',
        watermark_text: watermarkText.trim() || studioName.trim().toUpperCase(),
        logo_url: canCustomBrand ? logoUrl : '',
        logo_storage_path: canCustomBrand ? logoStoragePath : '',
        telefone: telefone.trim(),
        whatsapp: String(whatsapp || telefone || '').replace(/\D/g, ''),
        instagram: instagram.trim(),
        email: email.trim(),
        endereco: endereco.trim()
      });
      setFeedback('Perfil salvo com sucesso!');
      setTimeout(() => onClose(), 600);
    } catch (err) {
      setFeedback(`Erro ao salvar: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-stone-200 overflow-hidden my-8">
        {/* Header */}
        <div className="px-6 py-5 border-b border-stone-200 flex items-center justify-between bg-stone-50">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-stone-900">Minha Marca & Plano</h2>
            <p className="text-xs text-stone-500">
              Personalize como suas galerias aparecem para seus clientes e acompanhe seu plano.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-6 pt-4 flex gap-2 border-b border-stone-100">
          <button
            type="button"
            onClick={() => setActiveSubTab('brand')}
            className={`pb-3 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeSubTab === 'brand'
                ? 'border-stone-900 text-stone-900'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            Identidade Visual & Contatos
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('plan')}
            className={`pb-3 px-3 text-xs font-semibold border-b-2 transition-colors ${
              activeSubTab === 'plan'
                ? 'border-stone-900 text-stone-900'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            Meu Plano ({effectivePlan.name}) & Armazenamento
          </button>
        </div>

        {activeSubTab === 'brand' ? (
          <form onSubmit={handleSave} className="p-6 space-y-5 max-h-[72vh] overflow-y-auto">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Nome do Estúdio / Marca *</label>
                <input
                  type="text"
                  required
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Seu Nome</label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Texto padrão da Marca d’Água</label>
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="Ex: ANA SILVA FOTOGRAFIA"
                className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>

            {/* Logo & Cor (Pro+) */}
            <div className={`p-4 rounded-2xl border ${canCustomBrand ? 'bg-stone-50 border-stone-200' : 'bg-amber-50/60 border-amber-200'}`}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-stone-900">Logo e Cor da Marca</span>
                {!canCustomBrand && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    Disponível no Plano Pro
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-[11px] text-stone-600 mb-1.5">Logo do Estúdio (PNG/SVG/WebP)</label>
                  {logoUrl ? (
                    <div className="flex items-center gap-3">
                      <img src={logoUrl} alt="Logo" className="h-12 max-w-[140px] object-contain rounded-lg border border-stone-200 bg-white p-1" />
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="text-xs text-red-600 hover:underline"
                      >
                        Remover
                      </button>
                    </div>
                  ) : (
                    <label
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border ${
                        canCustomBrand
                          ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100 cursor-pointer'
                          : 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed'
                      }`}
                    >
                      {isUploadingLogo ? 'Enviando...' : 'Enviar Logo'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={!canCustomBrand || isUploadingLogo}
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] text-stone-600 mb-1.5">Cor Principal</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {BRAND_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        disabled={!canCustomBrand}
                        onClick={() => setBrandColor(preset.value)}
                        title={preset.label}
                        style={{ backgroundColor: preset.value }}
                        className={`w-7 h-7 rounded-full border-2 transition-transform ${
                          brandColor === preset.value ? 'border-amber-500 scale-110' : 'border-white shadow'
                        } ${!canCustomBrand ? 'opacity-40 cursor-not-allowed' : ''}`}
                      />
                    ))}
                    <input
                      type="color"
                      disabled={!canCustomBrand}
                      value={brandColor}
                      onChange={(e) => setBrandColor(e.target.value)}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Telefone / WhatsApp</label>
                <input
                  type="text"
                  value={telefone}
                  onChange={(e) => {
                    setTelefone(e.target.value);
                    setWhatsapp(e.target.value.replace(/\D/g, ''));
                  }}
                  placeholder="(11) 99999-9999"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Instagram</label>
                <input
                  type="text"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="@seuestudio"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">E-mail de Contato</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Cidade / Endereço</label>
                <input
                  type="text"
                  value={endereco}
                  onChange={(e) => setEndereco(e.target.value)}
                  placeholder="São Paulo - SP"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>

            {feedback && (
              <div className="p-3 rounded-xl bg-stone-100 text-stone-800 text-xs font-medium">
                {feedback}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {isSaving ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 space-y-6 max-h-[72vh] overflow-y-auto">
            {/* Resumo do Plano / Créditos / Storage */}
            <div className="p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs uppercase tracking-wider text-stone-400 font-semibold">
                    Modo Atual: {BILLING_MODES[effectivePlan.billingMode]?.label || 'Mensal (Nuvem)'}
                  </span>
                  <h3 className="text-xl font-serif font-semibold text-stone-900">
                    {effectivePlan.billingMode === 'credits'
                      ? `🎟️ ${effectivePlan.creditsBalance.toLocaleString('pt-BR')} créditos disponíveis`
                      : `${effectivePlan.name} — ${effectivePlan.priceLabel}`}
                  </h3>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-stone-900 text-white">
                  {effectivePlan.billingMode === 'credits' ? 'Sem Mensalidade' : effectivePlan.badge}
                </span>
              </div>

              {effectivePlan.courtesy?.active && (
                <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-purple-950">
                      🎁 Cortesia {effectivePlan.name} ativa — {effectivePlan.courtesy.daysLeft} dia{effectivePlan.courtesy.daysLeft === 1 ? '' : 's'} restante{effectivePlan.courtesy.daysLeft === 1 ? '' : 's'}
                    </div>
                    <div className="text-[11px] text-purple-800">
                      Válida até {effectivePlan.courtesy.untilDate?.toLocaleDateString('pt-BR')}
                      {effectivePlan.courtesy.note ? ` · ${effectivePlan.courtesy.note}` : ''}
                    </div>
                  </div>
                </div>
              )}

              {(effectivePlan.billingMode === 'credits' || effectivePlan.billingMode === 'hybrid') && (
                <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-amber-950">
                      Saldo de Créditos: {effectivePlan.creditsBalance.toLocaleString('pt-BR')} fotos
                    </div>
                    <div className="text-[11px] text-amber-800">
                      1 foto enviada = 1 crédito · Créditos não expiram ({effectivePlan.creditsUsed.toLocaleString('pt-BR')} já utilizados)
                    </div>
                  </div>
                </div>
              )}

              {effectivePlan.billingMode !== 'credits' && (
                <div>
                  <div className="flex justify-between text-xs text-stone-600 mb-1">
                    <span>Armazenamento mensal utilizado (Cloudflare R2)</span>
                    <span className="font-semibold">
                      {formatBytes(storageUsedBytes)} / {formatBytes(effectivePlan.storageLimitBytes)} ({usagePercent}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-stone-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usagePercent >= 90 ? 'bg-red-500' : usagePercent >= 70 ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ width: `${usagePercent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Recursos do Plano */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-3">
                Recursos liberados na sua conta
              </h4>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {Object.entries(FEATURE_LABELS).map(([key, meta]) => {
                  const enabled = Boolean(effectivePlan.features[key]);
                  return (
                    <div
                      key={key}
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                        enabled
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          : 'bg-stone-50 border-stone-200 text-stone-400'
                      }`}
                    >
                      <span>{meta.label}</span>
                      <span className="font-semibold">
                        {enabled ? '✓ Ativo' : `Plano ${meta.minPlan}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Checkout PIX Inline (quando o fotógrafo seleciona um plano ou pacote) */}
            {checkoutItem && (
              <div ref={checkoutBoxRef} className="p-5 rounded-2xl bg-emerald-50/70 border-2 border-emerald-300 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                      {autoPixEnabled ? '⚡ PIX Automático · Liberação Instantânea' : 'Pagamento via PIX · Liberação Rápida'}
                    </span>
                    <h4 className="text-lg font-serif font-semibold text-stone-900">
                      {checkoutItem.label} — {checkoutItem.priceLabel}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutItem(null);
                      setAutoPixData(null);
                      setAutoPixError('');
                      setAutoPixApproved(false);
                      setPaymentSubmitted(false);
                      setPixCopied(false);
                    }}
                    className="text-xs text-stone-500 hover:text-stone-900 px-2 py-1 rounded-lg hover:bg-white"
                  >
                    ✕ Fechar
                  </button>
                </div>

                {autoPixApproved ? (
                  <div className="bg-white rounded-xl p-5 border-2 border-emerald-400 text-center space-y-2">
                    <div className="text-3xl">🎉</div>
                    <h5 className="font-serif text-xl font-semibold text-emerald-900">
                      Pagamento PIX Confirmado!
                    </h5>
                    <p className="text-xs text-stone-600">
                      <strong>{checkoutItem.label}</strong> já foi liberado automaticamente na sua conta!
                    </p>
                  </div>
                ) : autoPixEnabled ? (
                  <div className="bg-white rounded-xl p-4 border border-emerald-200 space-y-4">
                    {autoPixLoading ? (
                      <div className="py-8 flex flex-col items-center justify-center gap-2 text-stone-500">
                        <div className="w-6 h-6 border-2 border-stone-300 border-t-emerald-600 rounded-full animate-spin" />
                        <span className="text-xs font-semibold">Gerando QR Code PIX...</span>
                      </div>
                    ) : autoPixError ? (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
                        <div>{autoPixError}</div>
                        <button
                          type="button"
                          onClick={() => startCheckout(checkoutItem)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-bold"
                        >
                          Tentar Novamente
                        </button>
                      </div>
                    ) : autoPixData ? (
                      <>
                        <div className="flex flex-col sm:flex-row items-center gap-4">
                          {autoPixData.qrCodeBase64 && (
                            <img
                              src={`data:image/png;base64,${autoPixData.qrCodeBase64}`}
                              alt="QR Code PIX"
                              className="w-40 h-40 rounded-xl border border-stone-200 p-1.5 bg-white shrink-0"
                            />
                          )}
                          <div className="flex-1 space-y-2.5 w-full">
                            <div className="text-xs text-stone-600">
                              Escaneie o QR Code ou copie o código PIX abaixo. Assim que pagar, <strong>seu plano/créditos são liberados automaticamente na hora</strong>!
                            </div>

                            <div className="flex gap-2">
                              <input
                                type="text"
                                readOnly
                                value={autoPixData.qrCode || ''}
                                className="flex-1 px-3 py-2 rounded-lg border border-stone-200 bg-stone-50 text-[11px] font-mono text-stone-700"
                              />
                              <button
                                type="button"
                                onClick={handleCopyPixCode}
                                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
                              >
                                {pixCopied ? '✓ Copiado!' : '📋 Copiar PIX'}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                                Aguardando confirmação automática...
                              </span>
                              <button
                                type="button"
                                disabled={autoPixChecking}
                                onClick={() => checkAutoPixNow(true)}
                                className="px-3 py-1.5 rounded-lg border border-stone-300 bg-stone-50 hover:bg-stone-100 text-stone-700 text-[11px] font-bold"
                              >
                                {autoPixChecking ? 'Verificando...' : '🔄 Já paguei — Verificar Agora'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : saasBilling?.pix_key ? (
                  <div className="bg-white rounded-xl p-4 border border-emerald-200 space-y-3">
                    <div className="text-xs text-stone-700 space-y-1">
                      <div>
                        <span className="text-stone-400">Chave PIX:</span>{' '}
                        <strong className="select-all text-stone-900">{saasBilling.pix_key}</strong>
                      </div>
                      {saasBilling.merchant_name && (
                        <div>
                          <span className="text-stone-400">Titular:</span>{' '}
                          <strong className="text-stone-900">{saasBilling.merchant_name}</strong>
                        </div>
                      )}
                      <div>
                        <span className="text-stone-400">Valor exato:</span>{' '}
                        <strong className="text-emerald-700">{checkoutItem.priceLabel}</strong>
                      </div>
                    </div>

                    {pixBrCode && (
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                          PIX Copia e Cola (cole no app do seu banco)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            readOnly
                            value={pixBrCode}
                            className="flex-1 px-3 py-2 rounded-lg border border-stone-200 bg-stone-50 text-[11px] font-mono text-stone-700"
                          />
                          <button
                            type="button"
                            onClick={handleCopyPixCode}
                            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
                          >
                            {pixCopied ? '✓ Copiado!' : '📋 Copiar PIX'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-white rounded-xl p-4 border border-amber-200 text-xs text-amber-900">
                    A chave PIX da administração ainda não foi cadastrada no painel. Clique abaixo para registrar seu pedido e combinar diretamente pelo WhatsApp.
                  </div>
                )}

                {!autoPixEnabled && (paymentSubmitted ? (
                  <div className="p-3.5 rounded-xl bg-white border border-emerald-300 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <strong>✓ Pedido registrado!</strong> Assim que a administração confirmar o pagamento, seu plano/créditos serão liberados automaticamente.
                    </div>
                    <a
                      href={buildSupportWhatsappUrl(checkoutItem)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold text-center shrink-0"
                    >
                      💬 Enviar Comprovante no WhatsApp
                    </a>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isSubmittingPayment}
                      onClick={handleRegisterPaymentRequest}
                      className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      {isSubmittingPayment ? 'Registrando...' : '✅ Já paguei — Solicitar Liberação'}
                    </button>
                    <a
                      href={buildSupportWhatsappUrl(checkoutItem)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl border border-emerald-600 text-emerald-800 hover:bg-emerald-100 text-xs font-bold transition-colors"
                    >
                      💬 Falar no WhatsApp
                    </a>
                  </div>
                ))}
              </div>
            )}

            {/* Planos Mensais (Nuvem por GB) */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2.5">
                Planos Mensais (Espaço na Nuvem)
              </h4>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {(dynamicPlanList || PLAN_LIST).map((p) => {
                  const isCurrent = effectivePlan.billingMode !== 'credits' && p.id === effectivePlan.id && !effectivePlan.courtesy?.active;
                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 rounded-2xl border text-xs flex flex-col justify-between ${
                        isCurrent
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-white text-stone-700'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-sm">{p.name}</div>
                        <div className={`text-[11px] font-bold mt-0.5 ${isCurrent ? 'text-amber-300' : 'text-stone-900'}`}>
                          {p.priceLabel}
                        </div>
                        <div className={`text-[11px] mb-3 ${isCurrent ? 'text-stone-300' : 'text-stone-500'}`}>
                          {p.storageLabel} ativos
                        </div>
                      </div>
                      {isCurrent ? (
                        <span className="text-[11px] font-semibold text-emerald-400">Seu plano atual</span>
                      ) : p.priceMonthly > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            startCheckout({
                              type: 'plan',
                              id: p.id,
                              planId: p.id,
                              credits: 0,
                              label: `Plano ${p.name} (30 dias)`,
                              amount: p.priceMonthly,
                              priceLabel: p.priceLabel
                            })
                          }
                          className="w-full py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-bold transition-colors"
                        >
                          Assinar via PIX
                        </button>
                      ) : (
                        <span className="text-[10px] text-stone-400">Plano inicial gratuito</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pacotes de Créditos Avulsos (Sem Mensalidade) */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1">
                Pacotes de Créditos de Fotos (Sem Mensalidade · Não Expiram)
              </h4>
              <p className="text-[11px] text-stone-500 mb-2.5">
                Cada foto enviada consome 1 crédito definitivo (ideal para uso avulso ou combinado com seu plano mensal).
              </p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {(dynamicCreditPacks || CREDIT_PACKS).map((pack) => (
                  <div
                    key={pack.id}
                    className="p-3.5 rounded-2xl border border-amber-200/80 bg-amber-50/40 text-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-stone-900">{pack.credits.toLocaleString('pt-BR')} fotos</span>
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                          {pack.badge}
                        </span>
                      </div>
                      <div className="text-base font-bold text-stone-900 mt-1">{pack.priceLabel}</div>
                      <div className="text-[10px] text-stone-500 mb-3">{pack.unitCostLabel} · pagamento único</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        startCheckout({
                          type: 'credits',
                          id: pack.id,
                          planId: null,
                          credits: pack.credits,
                          label: `Pack ${pack.credits.toLocaleString('pt-BR')} créditos`,
                          amount: pack.price,
                          priceLabel: pack.priceLabel
                        })
                      }
                      className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors"
                    >
                      Comprar Créditos
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Pacotes de Créditos de Reconhecimento Facial (agregável a qualquer plano) */}
            <div ref={faceCreditsSectionRef} className="pt-2 border-t border-stone-200/80">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  🤳 Créditos de Reconhecimento Facial (Busca por Selfie com IA)
                </h4>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
                  Saldo atual: {effectivePlan.faceCreditsBalance.toLocaleString('pt-BR')} fotos
                </span>
              </div>
              <p className="text-[11px] text-stone-500 mb-2.5">
                Agregue a qualquer plano (Starter, Pro, Studio, Master ou Créditos). Cada foto indexada consome 1 crédito facial e os créditos nunca expiram.
              </p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {(dynamicFaceCreditPacks || FACE_CREDIT_PACKS).map((pack) => (
                  <div
                    key={pack.id}
                    className="p-3.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 text-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-stone-900">{pack.credits.toLocaleString('pt-BR')} fotos</span>
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900">
                          {pack.badge}
                        </span>
                      </div>
                      <div className="text-base font-bold text-stone-900 mt-1">{pack.priceLabel}</div>
                      <div className="text-[10px] text-stone-500 mb-3">{pack.unitCostLabel} · não expira</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        startCheckout({
                          type: 'face_credits',
                          id: pack.id,
                          planId: null,
                          credits: pack.credits,
                          label: `Pack Facial ${pack.credits.toLocaleString('pt-BR')} fotos`,
                          amount: pack.price,
                          priceLabel: pack.priceLabel
                        })
                      }
                      className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
                    >
                      Comprar Créditos Faciais
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
