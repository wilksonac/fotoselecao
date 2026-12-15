import React, { useState, useRef, useMemo } from 'react';
import { resolveDynamicCatalog } from '../lib/platformConfig';

const DEMO_PHOTOS = [
  {
    id: 'demo-1',
    filename: 'IMG_4021.JPG',
    title: 'Cerimônia ao Pôr do Sol',
    src: '/images/niche-wedding.jpg'
  },
  {
    id: 'demo-2',
    filename: 'IMG_4088.JPG',
    title: 'Primeiro Olhar',
    src: '/images/hero-wedding.jpg'
  },
  {
    id: 'demo-3',
    filename: 'IMG_4152.JPG',
    title: 'Brinde dos Convidados',
    src: '/images/niche-event.jpg'
  },
  {
    id: 'demo-4',
    filename: 'IMG_4209.JPG',
    title: 'Carinho em Família',
    src: '/images/niche-family.jpg'
  }
];

const NICHES = [
  {
    tag: 'Casamentos & Ensaios',
    title: 'Galerias com estética de revista',
    desc: 'Capas editoriais em alta definição, seleção de álbum separada e venda automática de fotos extras.',
    image: '/images/niche-wedding.jpg'
  },
  {
    tag: 'Formaturas & Turmas',
    title: 'Modo Turma feito para escala',
    desc: 'Importe turmas inteiras em segundos e entregue acesso individual organizado para cada formando.',
    image: '/images/niche-graduation.jpg'
  },
  {
    tag: 'Família & Infantil',
    title: 'Seleção leve em 1 toque no celular',
    desc: 'Sem precisar baixar aplicativo: mães e pais escolhem as favoritas direto do WhatsApp.',
    image: '/images/niche-family.jpg'
  },
  {
    tag: 'Eventos & Corporativo',
    title: 'Busca por Selfie com IA',
    desc: 'Cada convidado envia uma selfie e encontra todas as fotos em que aparece em poucos segundos.',
    image: '/images/niche-event.jpg'
  }
];

const FEATURES = [
  {
    title: 'Identidade 100% do Seu Estúdio',
    desc: 'Sua logo, paleta de cores, marca d’água personalizada e botão direto para o seu WhatsApp em cada galeria.',
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
      </svg>
    )
  },
  {
    title: 'Venda de Extras com 0% de Comissão',
    desc: 'Defina o pacote incluído e o valor da foto extra. O sistema calcula automaticamente e cobra via Pix ou Mercado Pago direto na sua conta.',
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    )
  },
  {
    title: 'Upload Ultra Rápido em WebP',
    desc: 'Otimização inteligente no navegador antes do envio, com armazenamento em nuvem Cloudflare R2 de altíssima velocidade.',
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
      </svg>
    )
  },
  {
    title: 'Reconhecimento Facial por Selfie',
    desc: 'Perfeito para formaturas, casamentos e eventos grandes: o cliente tira uma selfie e filtra suas próprias fotos instantaneamente.',
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 3.75H6A2.25 2.25 0 003.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0120.25 6v1.5m0 9V18A2.25 2.25 0 0118 20.25h-1.5m-9 0H6A2.25 2.25 0 013.75 18v-1.5M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    )
  },
  {
    title: 'Proteção Contra Cópias e Prints',
    desc: 'Marca d’água configurável em miniaturas e tela cheia, bloqueio de arrasto, clique direito e controle de download por pagamento.',
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
      </svg>
    )
  },
  {
    title: 'Avisos no WhatsApp e E-mail',
    desc: 'Templates prontos para envio de acesso, notificações automáticas quando o cliente finaliza a seleção e histórico completo de atividades.',
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 9.75a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375m-13.5 3.01c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.184-4.183a1.14 1.14 0 01.778-.332 48.294 48.294 0 005.83-.498c1.585-.233 2.708-1.626 2.708-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
      </svg>
    )
  }
];

/**
 * Portal inicial editorial do FOTOSELECAO (SaaS Multi-Fotógrafo):
 * - Vitrine visual inspirada em Alboom Proof, Selpics e Pixieset
 * - Demonstração interativa de seleção de fotos e venda de extras
 * - Login, cadastro, recuperação de senha e acesso rápido do cliente
 * - Planos Mensais na Nuvem + Pacotes de Créditos sem mensalidade
 */
export default function PhotographerAuthPortal({
  onLogin,
  onRegister,
  onResetPassword,
  onOpenClientGalleryToken,
  platformConfig = null,
  authError = '',
  isSubmitting = false
}) {
  const catalog = useMemo(() => resolveDynamicCatalog(platformConfig), [platformConfig]);
  const { site, plansMap, planList, creditPacks, faceCreditPacks, welcomeBonusCredits } = catalog;
  const starterPlan = plansMap.starter;
  const allowMonthly = site.showMonthlyPlans !== false;
  const allowCredits = site.showCreditPacks !== false;
  const allowRegistration = site.allowRegistration !== false;

  const authCardRef = useRef(null);
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'reset' | 'client-code'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nome, setNome] = useState('');
  const [studioName, setStudioName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [selectedBillingMode, setSelectedBillingMode] = useState(allowMonthly ? 'storage' : 'credits');
  const [galleryCode, setGalleryCode] = useState('');
  const [localError, setLocalError] = useState('');
  const [resetMessage, setResetMessage] = useState('');

  // Estados da demonstração interativa da galeria
  const [demoSelected, setDemoSelected] = useState(['demo-1', 'demo-2', 'demo-3']);
  const [demoFinalized, setDemoFinalized] = useState(false);

  // Toggle da seção de preços: 'monthly' (Alboom) | 'credits' (Selpics)
  const [pricingTab, setPricingTab] = useState(allowMonthly ? 'monthly' : 'credits');

  // Estados do Fale Conosco (envio direto via WhatsApp)
  const [contactName, setContactName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);

  const SUPPORT_EMAIL = site.supportEmail || 'wilkson@gmail.com';
  const SUPPORT_PHONE_DISPLAY = site.supportPhoneDisplay || '(99) 99111-1456';
  const SUPPORT_WHATSAPP_DIGITS = site.supportWhatsappDigits || '5599991111456';

  const handleContactSubmit = (e) => {
    e.preventDefault();
    if (!contactName.trim() || !contactMessage.trim()) return;
    const lines = [
      `Olá! Vim pelo site *FOTO SELEÇÃO*.`,
      `*Nome:* ${contactName.trim()}`,
      contactInfo.trim() ? `*Contato:* ${contactInfo.trim()}` : null,
      `*Mensagem:* ${contactMessage.trim()}`
    ].filter(Boolean);
    const url = `https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setContactSent(true);
  };

  const demoLimit = 2;
  const demoExtraPrice = 25;
  const demoExtrasCount = Math.max(0, demoSelected.length - demoLimit);
  const demoExtrasTotal = demoExtrasCount * demoExtraPrice;

  const toggleDemoPhoto = (id) => {
    setDemoFinalized(false);
    setDemoSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const focusAuthMode = (targetMode, billingModeChoice) => {
    if (billingModeChoice === 'storage' || billingModeChoice === 'credits') {
      setSelectedBillingMode(billingModeChoice);
    }
    setMode(targetMode);
    setLocalError('');
    setResetMessage('');
    if (authCardRef.current) {
      authCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const formatPhone = (value) => {
    const digits = String(value || '').replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 2) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    setResetMessage('');

    if (mode === 'login') {
      if (!email.trim() || !password) {
        setLocalError('Informe seu e-mail e senha.');
        return;
      }
      await onLogin({ email: email.trim(), password });
      return;
    }

    if (mode === 'register') {
      if (!studioName.trim() || !nome.trim() || !email.trim() || !password) {
        setLocalError('Preencha nome do estúdio, seu nome, e-mail e senha.');
        return;
      }
      if (password.length < 6) {
        setLocalError('A senha precisa ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('As senhas não conferem.');
        return;
      }
      await onRegister({
        email: email.trim(),
        password,
        nome: nome.trim(),
        studioName: studioName.trim(),
        whatsapp: whatsapp.trim(),
        billingMode: selectedBillingMode
      });
      return;
    }

    if (mode === 'reset') {
      if (!email.trim()) {
        setLocalError('Informe o e-mail cadastrado para receber o link de redefinição.');
        return;
      }
      const res = await onResetPassword(email.trim());
      if (res?.ok) {
        setResetMessage('E-mail de redefinição enviado! Verifique sua caixa de entrada e spam.');
      }
      return;
    }

    if (mode === 'client-code') {
      const cleanToken = galleryCode.trim().replace(/^.*gallery=/i, '').split('&')[0];
      if (!cleanToken) {
        setLocalError('Cole o link ou digite o código da galeria enviado pelo seu fotógrafo.');
        return;
      }
      onOpenClientGalleryToken(cleanToken);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-800 flex flex-col selection:bg-amber-200 selection:text-stone-950">
      {/* Banner de Aviso / Promoção Dinâmico (opcional) */}
      {site.announcementBanner && (
        <div className="bg-amber-500 text-stone-950 text-center text-xs font-semibold py-2 px-4">
          {site.announcementBanner}
        </div>
      )}

      {/* Header Editorial Translúcido */}
      <header className="sticky top-0 z-40 bg-stone-950/85 backdrop-blur-xl border-b border-white/10 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="#topo"
            className="flex items-center gap-2.5 group focus:outline-none"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-stone-950 flex items-center justify-center font-serif text-lg font-bold shadow-md shadow-amber-500/20 group-hover:scale-105 transition-transform">
              {(site.brandName || 'FS').slice(0, 2).toUpperCase()}
            </div>
            <div>
              <span className="font-serif text-xl font-semibold tracking-wider text-white block leading-none">
                {site.brandName || 'FOTO SELEÇÃO'}
              </span>
              <span className="text-[9px] uppercase tracking-[0.24em] text-amber-300/80 block mt-0.5">
                {site.brandSubtitle || 'Prova & Seleção'}
              </span>
            </div>
          </a>

          <nav className="hidden lg:flex items-center gap-7 text-xs font-medium text-stone-300">
            <a href="#demo" className="hover:text-white transition-colors">Demonstração</a>
            <a href="#nichos" className="hover:text-white transition-colors">Para Quem É</a>
            <a href="#como-funciona" className="hover:text-white transition-colors">Como Funciona</a>
            <a href="#recursos" className="hover:text-white transition-colors">Recursos</a>
            <a href="#planos" className="hover:text-white transition-colors">Planos & Créditos</a>
            <a href="#contato" className="hover:text-white transition-colors">Fale Conosco</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => focusAuthMode('client-code')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                mode === 'client-code'
                  ? 'bg-white/15 text-amber-300'
                  : 'text-stone-300 hover:text-white hover:bg-white/10'
              }`}
            >
              Sou Cliente
            </button>
            <button
              type="button"
              onClick={() => focusAuthMode('login')}
              className={`hidden sm:inline-flex px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                mode === 'login'
                  ? 'bg-white/15 text-white'
                  : 'text-stone-200 hover:bg-white/10'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => focusAuthMode('register')}
              className="px-3.5 sm:px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold shadow-lg shadow-amber-500/20 transition-all"
            >
              Criar Conta Grátis
            </button>
          </div>
        </div>
      </header>

      {/* HERO FULL-BLEED EDITORIAL + PORTAL DE ACESSO */}
      <section id="topo" className="relative overflow-hidden bg-stone-950 text-white">
        {/* Foto de fundo cinematográfica */}
        <div className="absolute inset-0">
          <img
            src="/images/hero-wedding.jpg"
            alt="Fotografia editorial de casamento ao pôr do sol"
            className="w-full h-full object-cover object-center scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-stone-950/92 via-stone-950/70 to-stone-950/88" />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-transparent to-stone-950/40" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-16 lg:pt-16 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Coluna Esquerda: Narrativa Editorial */}
            <div className="lg:col-span-7 space-y-7">
              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-amber-200 text-xs font-medium">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span>
                  {allowMonthly && allowCredits
                    ? `Comece grátis: escolha Plano Mensal (${starterPlan.storageLabel}) ou Créditos (${welcomeBonusCredits} fotos)`
                    : allowCredits
                    ? `Comece grátis com ${welcomeBonusCredits} créditos de boas-vindas`
                    : `Comece grátis no Plano Mensal (${starterPlan.storageLabel})`}
                </span>
              </div>

              <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.75rem] font-normal text-white leading-[1.06] tracking-tight">
                {site.heroTitle}
              </h1>

              <p className="text-stone-300 text-base sm:text-lg max-w-xl leading-relaxed font-light">
                {site.heroSubtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => focusAuthMode('register')}
                  className="px-6 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm shadow-xl shadow-amber-500/20 transition-all hover:-translate-y-0.5"
                >
                  Começar Grátis Agora
                </button>
                <a
                  href="#demo"
                  className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/20 text-white font-medium text-sm transition-all inline-flex items-center gap-2"
                >
                  <span>Testar Galeria Interativa</span>
                  <svg className="w-4 h-4 text-amber-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" />
                  </svg>
                </a>
              </div>

              {/* Barra de Confiança / Diferenciais */}
              <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/15 max-w-xl">
                <div>
                  <div className="font-serif text-2xl sm:text-3xl font-semibold text-white">0%</div>
                  <div className="text-[11px] sm:text-xs text-stone-300/90 mt-0.5">
                    Comissão sobre suas fotos extras
                  </div>
                </div>
                <div>
                  <div className="font-serif text-2xl sm:text-3xl font-semibold text-amber-300">Pix</div>
                  <div className="text-[11px] sm:text-xs text-stone-300/90 mt-0.5">
                    Pagamento direto na sua conta
                  </div>
                </div>
                <div>
                  <div className="font-serif text-2xl sm:text-3xl font-semibold text-white">WebP</div>
                  <div className="text-[11px] sm:text-xs text-stone-300/90 mt-0.5">
                    Upload rápido e alta nitidez
                  </div>
                </div>
              </div>
            </div>

            {/* Coluna Direita: Card de Login / Cadastro / Acesso Cliente */}
            <div className="lg:col-span-5" ref={authCardRef}>
              <div className="bg-white/95 backdrop-blur-xl rounded-3xl border border-white/30 shadow-2xl shadow-black/50 p-6 sm:p-7 text-stone-800">
                {/* Tabs */}
                <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-xl mb-6">
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setLocalError(''); setResetMessage(''); }}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                      mode === 'login' || mode === 'reset'
                        ? 'bg-white text-stone-900 shadow-sm'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    Entrar
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('register'); setLocalError(''); setResetMessage(''); }}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                      mode === 'register'
                        ? 'bg-white text-stone-900 shadow-sm'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    Criar Conta
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('client-code'); setLocalError(''); setResetMessage(''); }}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                      mode === 'client-code'
                        ? 'bg-white text-stone-900 shadow-sm'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    Sou Cliente
                  </button>
                </div>

                {mode === 'login' && (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <h2 className="text-2xl font-serif font-semibold text-stone-900">Bem-vindo de volta</h2>
                      <p className="text-xs text-stone-500 mt-0.5">Acesse seu estúdio, galerias e vendas em tempo real.</p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">E-mail</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="contato@seuestudio.com.br"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900 transition-colors"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-medium text-stone-700">Senha</label>
                        <button
                          type="button"
                          onClick={() => { setMode('reset'); setLocalError(''); }}
                          className="text-[11px] text-amber-700 hover:underline font-medium"
                        >
                          Esqueci minha senha
                        </button>
                      </div>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900 transition-colors"
                      />
                    </div>

                    {displayedError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                        {displayedError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-stone-900/15 transition-all"
                    >
                      {isSubmitting ? 'Entrando...' : 'Entrar no Painel'}
                    </button>

                    <p className="text-center text-xs text-stone-500 pt-1">
                      Ainda não tem conta?{' '}
                      <button
                        type="button"
                        onClick={() => { setMode('register'); setLocalError(''); }}
                        className="text-amber-700 font-semibold hover:underline"
                      >
                        Cadastre-se grátis
                      </button>
                    </p>
                  </form>
                )}

                {mode === 'register' && !allowRegistration && (
                  <div className="py-6 text-center space-y-3">
                    <h2 className="text-xl font-serif font-semibold text-stone-900">Cadastros temporariamente pausados</h2>
                    <p className="text-xs text-stone-500">
                      Entre em contato pelo WhatsApp ({SUPPORT_PHONE_DISPLAY}) para solicitar seu acesso.
                    </p>
                  </div>
                )}

                {mode === 'register' && allowRegistration && (
                  <form onSubmit={handleSubmit} className="space-y-3">
                    <div>
                      <h2 className="text-2xl font-serif font-semibold text-stone-900">Crie sua conta de fotógrafo</h2>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Escolha abaixo se prefere começar no modelo <strong className="text-stone-800">Mensal</strong> ou <strong className="text-stone-800">Por Créditos</strong>.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Nome do Estúdio / Marca *</label>
                      <input
                        type="text"
                        required
                        value={studioName}
                        onChange={(e) => setStudioName(e.target.value)}
                        placeholder="Ex: Ana Silva Fotografia"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">Seu Nome *</label>
                        <input
                          type="text"
                          required
                          value={nome}
                          onChange={(e) => setNome(e.target.value)}
                          placeholder="Ana Silva"
                          className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">WhatsApp</label>
                        <input
                          type="tel"
                          value={whatsapp}
                          onChange={(e) => setWhatsapp(formatPhone(e.target.value))}
                          placeholder="(11) 99999-9999"
                          className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">E-mail *</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="contato@seuestudio.com.br"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">Senha *</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Mín. 6 caracteres"
                          className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 mb-1">Confirmar Senha *</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repita a senha"
                          className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1.5">
                        Como você prefere usar a plataforma? *
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedBillingMode('storage')}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            selectedBillingMode === 'storage'
                              ? 'border-stone-900 bg-stone-900 text-white shadow-sm'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold">Plano Mensal</span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${selectedBillingMode === 'storage' ? 'border-amber-400 bg-amber-400' : 'border-stone-400'}`}>
                              {selectedBillingMode === 'storage' && <span className="w-1.5 h-1.5 rounded-full bg-stone-950" />}
                            </span>
                          </div>
                          <div className={`text-[10px] mt-1 leading-snug ${selectedBillingMode === 'storage' ? 'text-amber-300' : 'text-stone-500'}`}>
                            Starter Grátis • {starterPlan.storageLabel} na nuvem
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedBillingMode('credits')}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            selectedBillingMode === 'credits'
                              ? 'border-stone-900 bg-stone-900 text-white shadow-sm'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold">Por Créditos</span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${selectedBillingMode === 'credits' ? 'border-amber-400 bg-amber-400' : 'border-stone-400'}`}>
                              {selectedBillingMode === 'credits' && <span className="w-1.5 h-1.5 rounded-full bg-stone-950" />}
                            </span>
                          </div>
                          <div className={`text-[10px] mt-1 leading-snug ${selectedBillingMode === 'credits' ? 'text-amber-300' : 'text-stone-500'}`}>
                            Sem mensalidade • {welcomeBonusCredits} créditos grátis
                          </div>
                        </button>
                      </div>
                      <p className="text-[11px] text-stone-400 mt-1.5">
                        {selectedBillingMode === 'storage'
                          ? `Você começa com ${starterPlan.storageLabel} grátis na nuvem (sem créditos) e pode subir para Pro, Studio ou Master quando quiser.`
                          : `Você começa com ${welcomeBonusCredits} créditos grátis (1 foto = 1 crédito, sem mensalidade) e recarrega quando precisar.`}
                      </p>
                    </div>

                    {displayedError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                        {displayedError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-stone-950 font-semibold text-sm shadow-lg shadow-amber-500/20 transition-all"
                    >
                      {isSubmitting ? 'Criando sua conta...' : 'Criar Minha Conta Grátis'}
                    </button>
                  </form>
                )}

                {mode === 'reset' && (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <h2 className="text-2xl font-serif font-semibold text-stone-900">Recuperar senha</h2>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Enviaremos um link para você criar uma nova senha com segurança.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">E-mail cadastrado</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="contato@seuestudio.com.br"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                      />
                    </div>

                    {displayedError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                        {displayedError}
                      </div>
                    )}

                    {resetMessage && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
                        {resetMessage}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
                    >
                      {isSubmitting ? 'Enviando...' : 'Enviar link de recuperação'}
                    </button>

                    <button
                      type="button"
                      onClick={() => { setMode('login'); setLocalError(''); setResetMessage(''); }}
                      className="w-full text-xs text-stone-500 hover:text-stone-900 font-medium"
                    >
                      Voltar para o login
                    </button>
                  </form>
                )}

                {mode === 'client-code' && (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <h2 className="text-2xl font-serif font-semibold text-stone-900">Acessar minha galeria</h2>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Cole o link ou digite o código enviado pelo seu fotógrafo para escolher suas fotos.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Código ou Link da Galeria</label>
                      <input
                        type="text"
                        required
                        value={galleryCode}
                        onChange={(e) => setGalleryCode(e.target.value)}
                        placeholder="Ex: casamento-clara-e-henrique"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                      />
                    </div>

                    {displayedError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                        {displayedError}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold text-sm transition-colors"
                    >
                      Abrir Galeria
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DEMONSTRAÇÃO INTERATIVA DA GALERIA (ESTILO ALBOOM PROOF / PIC-TIME) */}
      {site.showDemoSection !== false && (
      <section id="demo" className="py-16 lg:py-24 px-4 sm:px-6 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-700">
            Experiência do Cliente ao Vivo
          </span>
          <h2 className="font-serif text-3xl sm:text-5xl font-medium text-stone-900 mt-2 leading-tight">
            Veja como seu cliente escolhe e compra fotos extras
          </h2>
          <p className="text-stone-500 text-sm sm:text-base mt-3">
            Experimente agora: clique nos corações abaixo para simular uma seleção real com pacote de{' '}
            <strong className="text-stone-800">{demoLimit} fotos incluídas</strong> e extras a{' '}
            <strong className="text-stone-800">R$ {demoExtraPrice},00</strong>.
          </p>
        </div>

        {/* Moldura de Navegador / Galeria */}
        <div className="bg-white rounded-3xl border border-stone-200/90 shadow-2xl shadow-stone-900/10 overflow-hidden">
          {/* Topbar do Mockup */}
          <div className="bg-stone-950 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-stone-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-stone-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-stone-700" />
              </div>
              <div className="h-4 w-px bg-white/15 hidden sm:block" />
              <div>
                <span className="text-[10px] uppercase tracking-[0.22em] text-amber-300 block leading-none">
                  Estúdio Luz & Arte
                </span>
                <span className="font-serif text-base sm:text-lg text-white leading-tight">
                  Casamento Clara & Henrique
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 text-xs">
              <span className="px-3 py-1 rounded-full bg-white/10 text-stone-200 font-medium">
                Selecionadas: <strong className="text-white">{demoSelected.length}</strong> / {demoLimit}
              </span>
              {demoExtrasCount > 0 ? (
                <span className="px-3 py-1 rounded-full bg-amber-500 text-stone-950 font-semibold">
                  +{demoExtrasCount} {demoExtrasCount === 1 ? 'extra' : 'extras'} • R$ {demoExtrasTotal},00
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-medium">
                  Dentro do pacote
                </span>
              )}
            </div>
          </div>

          {/* Grid Interativo de Fotos */}
          <div className="p-4 sm:p-6 bg-[#FAF9F6]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {DEMO_PHOTOS.map((photo) => {
                const isSelected = demoSelected.includes(photo.id);
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => toggleDemoPhoto(photo.id)}
                    className={`group relative rounded-2xl overflow-hidden bg-stone-900 text-left transition-all duration-300 focus:outline-none ${
                      isSelected
                        ? 'ring-2 ring-amber-500 shadow-lg shadow-amber-500/15 -translate-y-0.5'
                        : 'ring-1 ring-stone-200 hover:ring-stone-400'
                    }`}
                  >
                    <div className="aspect-[4/3] overflow-hidden relative">
                      <img
                        src={photo.src}
                        alt={photo.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      {/* Marca d'água editorial sutil */}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none">
                        <span className="text-white/30 font-serif tracking-[0.25em] text-[11px] uppercase -rotate-12 drop-shadow">
                          LUZ & ARTE FOTOGRAFIA
                        </span>
                      </div>

                      {/* Botão de Coração */}
                      <div
                        className={`absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-all ${
                          isSelected
                            ? 'bg-amber-500 text-stone-950 scale-105 shadow-md'
                            : 'bg-black/45 text-white hover:bg-black/70'
                        }`}
                      >
                        <svg
                          className="w-4 h-4"
                          fill={isSelected ? 'currentColor' : 'none'}
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"
                          />
                        </svg>
                      </div>

                      {/* Badge de Selecionada */}
                      {isSelected && (
                        <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-stone-950/75 backdrop-blur-md text-[10px] font-semibold text-amber-300 uppercase tracking-wider">
                          Favorita
                        </div>
                      )}
                    </div>

                    <div className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-stone-800 truncate">{photo.title}</span>
                      <span className="text-[10px] font-mono text-stone-400">{photo.filename}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Barra Inferior do Mockup */}
            <div className="mt-5 pt-4 border-t border-stone-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="text-xs text-stone-600">
                {demoFinalized ? (
                  <span className="inline-flex items-center gap-2 text-emerald-700 font-medium bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                    ✓ Seleção confirmada! {demoExtrasCount > 0 ? `Cobrança Pix de R$ ${demoExtrasTotal},00 gerada automaticamente para o estúdio.` : 'Notificação enviada ao fotógrafo por e-mail e WhatsApp.'}
                  </span>
                ) : (
                  <span>
                    Dica: clique em qualquer foto acima para marcar ou desmarcar.{' '}
                    <strong className="text-stone-900">
                      {demoExtrasCount > 0
                        ? `Total de extras: R$ ${demoExtrasTotal},00 via Pix.`
                        : 'Selecione mais de 2 fotos para ver o cálculo de extras.'}
                    </strong>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDemoFinalized(true)}
                className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                {demoExtrasCount > 0
                  ? `Finalizar & Pagar R$ ${demoExtrasTotal},00 no Pix`
                  : 'Finalizar Seleção'}
              </button>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* NICHOS DE FOTOGRAFIA (CARDS EDITORIAIS COM IMAGENS) */}
      <section id="nichos" className="py-16 lg:py-24 bg-white border-y border-stone-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-700">
                Versatilidade Profissional
              </span>
              <h2 className="font-serif text-3xl sm:text-5xl font-medium text-stone-900 mt-2 leading-tight">
                Feito para cada estilo de fotografia
              </h2>
            </div>
            <p className="text-sm text-stone-500 max-w-md">
              Do ensaio intimista à formatura com milhares de fotos, o fluxo se adapta automaticamente ao seu tipo de trabalho.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {NICHES.map((item) => (
              <div
                key={item.tag}
                className="group relative rounded-3xl overflow-hidden bg-stone-900 aspect-[3/4] sm:aspect-[4/5] shadow-md"
              >
                <img
                  src={item.image}
                  alt={item.tag}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-stone-950/95 via-stone-950/35 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                  <span className="inline-block text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-300 mb-1.5">
                    {item.tag}
                  </span>
                  <h3 className="font-serif text-2xl font-medium leading-snug mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMO FUNCIONA EM 3 PASSOS */}
      <section id="como-funciona" className="py-16 lg:py-24 px-4 sm:px-6 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-700">
            Fluxo Sem Atrito
          </span>
          <h2 className="font-serif text-3xl sm:text-5xl font-medium text-stone-900 mt-2">
            Do cartão de memória à venda de extras em 3 passos
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {[
            {
              step: '01',
              title: 'Suba suas fotos em segundos',
              desc: 'Arraste a pasta inteira. O sistema converte automaticamente para WebP leve e nítido e organiza sua galeria na nuvem.'
            },
            {
              step: '02',
              title: 'Envie o Link Mágico no WhatsApp',
              desc: 'Com 1 clique você envia o acesso pronto com a sua marca, prazo de seleção, marca d’água e proteção contra cópias.'
            },
            {
              step: '03',
              title: 'Receba a lista e fature extras',
              desc: 'O cliente marca as favoritas pelo celular, paga as fotos extras via Pix e você já recebe os nomes prontos para o Lightroom.'
            }
          ].map((item) => (
            <div
              key={item.step}
              className="bg-white rounded-3xl p-7 border border-stone-200/80 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="font-serif text-5xl font-light text-amber-600/80 leading-none mb-4">
                {item.step}
              </div>
              <h3 className="font-serif text-2xl font-semibold text-stone-900 mb-2">
                {item.title}
              </h3>
              <p className="text-sm text-stone-500 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* RECURSOS EM DESTAQUE */}
      <section id="recursos" className="py-16 lg:py-24 bg-stone-950 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-400">
              Tudo em Um Só Lugar
            </span>
            <h2 className="font-serif text-3xl sm:text-5xl font-medium text-white mt-2 leading-tight">
              Ferramentas pensadas para economizar horas do seu estúdio
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((feat) => (
              <div
                key={feat.title}
                className="rounded-3xl p-6 bg-white/[0.04] border border-white/10 hover:border-amber-400/40 hover:bg-white/[0.06] transition-all"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center mb-4">
                  {feat.icon}
                </div>
                <h3 className="font-semibold text-white text-base mb-2">{feat.title}</h3>
                <p className="text-stone-400 text-xs sm:text-sm leading-relaxed">{feat.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PLANOS MENSAIS & CRÉDITOS AVULSOS (HÍBRIDO ALBOOM + SELPICS) */}
      <section id="planos" className="py-16 lg:py-24 px-4 sm:px-6 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-700">
            Modelo Flexível
          </span>
          <h2 className="font-serif text-3xl sm:text-5xl font-medium text-stone-900 mt-2">
            Escolha como prefere trabalhar
          </h2>
          <p className="text-sm sm:text-base text-stone-500 mt-3">
            Assine um plano mensal por espaço na nuvem ou compre créditos avulsos sem mensalidade que nunca expiram.
          </p>

          {/* Toggle Planos Mensais vs Créditos vs Reconhecimento Facial */}
          <div className="inline-flex flex-wrap justify-center p-1.5 rounded-2xl bg-stone-200/70 border border-stone-200 mt-7 gap-1">
            {allowMonthly && (
              <button
                type="button"
                onClick={() => setPricingTab('monthly')}
                className={`px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  pricingTab === 'monthly'
                    ? 'bg-stone-900 text-white shadow-md'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Planos Mensais (Nuvem)
              </button>
            )}
            {allowCredits && (
              <button
                type="button"
                onClick={() => setPricingTab('credits')}
                className={`px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  pricingTab === 'credits'
                    ? 'bg-stone-900 text-white shadow-md'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Créditos de Fotos
              </button>
            )}
            <button
              type="button"
              onClick={() => setPricingTab('face')}
              className={`px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                pricingTab === 'face'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              🤳 Reconhecimento Facial (IA)
            </button>
          </div>
        </div>

        {pricingTab === 'face' ? (
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {faceCreditPacks.map((pack) => {
              const isHighlighted = pack.id === 'face_3000';
              return (
                <div
                  key={pack.id}
                  className={`rounded-3xl p-6 flex flex-col justify-between border transition-all ${
                    isHighlighted
                      ? 'bg-emerald-950 text-white border-emerald-900 shadow-2xl shadow-emerald-950/20 xl:-translate-y-1'
                      : 'bg-white text-stone-800 border-stone-200/90 shadow-sm hover:shadow-md'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="font-serif text-2xl font-semibold">{pack.name}</span>
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                          isHighlighted
                            ? 'bg-emerald-400 text-emerald-950'
                            : 'bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {pack.badge}
                      </span>
                    </div>
                    <p className={`text-xs mb-5 min-h-[32px] ${isHighlighted ? 'text-emerald-200' : 'text-stone-500'}`}>
                      {pack.tagline}
                    </p>
                    <div className="mb-6 pb-5 border-b border-current/10">
                      <span className="text-3xl font-bold">{pack.priceLabel}</span>
                      <span className={`block text-xs mt-1 ${isHighlighted ? 'text-emerald-300' : 'text-stone-500'}`}>
                        {pack.credits.toLocaleString('pt-BR')} fotos indexadas • <strong>{pack.unitCostLabel}</strong>
                      </span>
                    </div>

                    <ul className="space-y-2.5 mb-8 text-xs">
                      <li className="flex items-start gap-2">
                        <span className={isHighlighted ? 'text-emerald-400 font-bold' : 'text-emerald-600 font-bold'}>✓</span>
                        <span className={isHighlighted ? 'text-emerald-100' : 'text-stone-600'}>Agregue a qualquer plano</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className={isHighlighted ? 'text-emerald-400 font-bold' : 'text-emerald-600 font-bold'}>✓</span>
                        <span className={isHighlighted ? 'text-emerald-100' : 'text-stone-600'}>Créditos faciais nunca expiram</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className={isHighlighted ? 'text-emerald-400 font-bold' : 'text-emerald-600 font-bold'}>✓</span>
                        <span className={isHighlighted ? 'text-emerald-100' : 'text-stone-600'}>Busca por selfie com IA (AWS)</span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => focusAuthMode('register', allowMonthly ? 'storage' : 'credits')}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-400 hover:bg-emerald-300 text-emerald-950'
                        : 'bg-stone-900 hover:bg-stone-800 text-white'
                    }`}
                  >
                    Criar Conta e Ativar Facial
                  </button>
                </div>
              );
            })}
          </div>
        ) : (pricingTab === 'monthly' && allowMonthly) || !allowCredits ? (
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {planList.map((plan) => {
              const isHighlighted = plan.id === 'pro';
              return (
                <div
                  key={plan.id}
                  className={`rounded-3xl p-6 flex flex-col justify-between border transition-all ${
                    isHighlighted
                      ? 'bg-stone-900 text-white border-stone-900 shadow-2xl shadow-stone-900/20 xl:-translate-y-1'
                      : 'bg-white text-stone-800 border-stone-200/90 shadow-sm hover:shadow-md'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="font-serif text-2xl font-semibold">{plan.name}</span>
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                          isHighlighted
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {plan.badge}
                      </span>
                    </div>
                    <p className={`text-xs mb-5 min-h-[32px] ${isHighlighted ? 'text-stone-300' : 'text-stone-500'}`}>
                      {plan.tagline}
                    </p>
                    <div className="mb-6 pb-5 border-b border-current/10">
                      <span className="text-3xl font-bold">{plan.priceLabel}</span>
                      <span className={`block text-xs mt-1 ${isHighlighted ? 'text-amber-300' : 'text-stone-500'}`}>
                        Espaço na nuvem: <strong>{plan.storageLabel}</strong>
                      </span>
                    </div>

                    <ul className="space-y-2.5 mb-8">
                      {plan.highlights.map((feat) => (
                        <li key={feat} className="flex items-start gap-2 text-xs leading-relaxed">
                          <span className={isHighlighted ? 'text-amber-400 font-bold' : 'text-emerald-600 font-bold'}>✓</span>
                          <span className={isHighlighted ? 'text-stone-200' : 'text-stone-600'}>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => focusAuthMode('register', 'storage')}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isHighlighted
                        ? 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                        : 'bg-stone-900 hover:bg-stone-800 text-white'
                    }`}
                  >
                    Começar no Modelo Mensal
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {creditPacks.map((pack) => {
              const isHighlighted = pack.id === 'credits_3000';
              return (
                <div
                  key={pack.id}
                  className={`rounded-3xl p-6 flex flex-col justify-between border transition-all ${
                    isHighlighted
                      ? 'bg-stone-900 text-white border-stone-900 shadow-2xl shadow-stone-900/20 xl:-translate-y-1'
                      : 'bg-white text-stone-800 border-stone-200/90 shadow-sm hover:shadow-md'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="font-serif text-2xl font-semibold">{pack.name}</span>
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                          isHighlighted
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {pack.badge}
                      </span>
                    </div>
                    <p className={`text-xs mb-5 min-h-[32px] ${isHighlighted ? 'text-stone-300' : 'text-stone-500'}`}>
                      {pack.tagline}
                    </p>
                    <div className="mb-6 pb-5 border-b border-current/10">
                      <span className="text-3xl font-bold">{pack.priceLabel}</span>
                      <span className={`block text-xs mt-1 ${isHighlighted ? 'text-amber-300' : 'text-stone-500'}`}>
                        {pack.credits.toLocaleString('pt-BR')} fotos • <strong>{pack.unitCostLabel}</strong>
                      </span>
                    </div>

                    <ul className="space-y-2.5 mb-8 text-xs">
                      <li className="flex items-start gap-2">
                        <span className={isHighlighted ? 'text-amber-400 font-bold' : 'text-emerald-600 font-bold'}>✓</span>
                        <span className={isHighlighted ? 'text-stone-200' : 'text-stone-600'}>Sem mensalidade recorrente</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className={isHighlighted ? 'text-amber-400 font-bold' : 'text-emerald-600 font-bold'}>✓</span>
                        <span className={isHighlighted ? 'text-stone-200' : 'text-stone-600'}>Créditos nunca expiram</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className={isHighlighted ? 'text-amber-400 font-bold' : 'text-emerald-600 font-bold'}>✓</span>
                        <span className={isHighlighted ? 'text-stone-200' : 'text-stone-600'}>Recursos Pro e galerias ilimitadas</span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => focusAuthMode('register', 'credits')}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isHighlighted
                        ? 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                        : 'bg-stone-900 hover:bg-stone-800 text-white'
                    }`}
                  >
                    Começar no Modelo por Créditos
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-8 text-center">
          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-50 border border-amber-200/80 text-amber-900 text-xs font-medium">
            No cadastro você escolhe apenas 1 modelo: <strong>{starterPlan.storageLabel} grátis no Plano Mensal</strong> ou <strong>{welcomeBonusCredits} créditos grátis no modelo Por Créditos</strong>.
          </span>
        </div>
      </section>

      {/* FALE CONOSCO */}
      <section id="contato" className="py-16 lg:py-24 bg-white border-t border-stone-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Coluna Esquerda: Contatos Diretos */}
            <div className="lg:col-span-5 space-y-6">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-700">
                  Atendimento Direto
                </span>
                <h2 className="font-serif text-3xl sm:text-5xl font-medium text-stone-900 mt-2 leading-tight">
                  Fale conosco
                </h2>
                <p className="text-sm sm:text-base text-stone-500 mt-3 leading-relaxed">
                  Ficou com alguma dúvida sobre planos, créditos, formaturas ou quer ajuda para configurar seu estúdio? Fale direto comigo.
                </p>
              </div>

              <div className="space-y-3.5 pt-2">
                <a
                  href={`https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent('Olá! Vim pelo site FOTO SELEÇÃO e gostaria de tirar uma dúvida.')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-4 p-4 rounded-2xl bg-[#FAF9F6] border border-stone-200/90 hover:border-emerald-400/70 hover:bg-emerald-50/40 transition-all"
                >
                  <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Telefone / WhatsApp
                    </div>
                    <div className="text-base font-semibold text-stone-900 group-hover:text-emerald-700 transition-colors">
                      {SUPPORT_PHONE_DISPLAY}
                    </div>
                  </div>
                </a>

                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="group flex items-center gap-4 p-4 rounded-2xl bg-[#FAF9F6] border border-stone-200/90 hover:border-amber-400/80 hover:bg-amber-50/40 transition-all"
                >
                  <div className="w-11 h-11 rounded-xl bg-stone-900 text-amber-300 flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      E-mail
                    </div>
                    <div className="text-base font-semibold text-stone-900 group-hover:text-amber-800 transition-colors truncate">
                      {SUPPORT_EMAIL}
                    </div>
                  </div>
                </a>
              </div>
            </div>

            {/* Coluna Direita: Caixa de Mensagem (envia para WhatsApp) */}
            <div className="lg:col-span-7">
              <form
                onSubmit={handleContactSubmit}
                className="bg-[#FAF9F6] rounded-3xl border border-stone-200/90 shadow-xl shadow-stone-900/5 p-6 sm:p-8 space-y-4"
              >
                <div>
                  <h3 className="font-serif text-2xl font-semibold text-stone-900">
                    Envie sua mensagem
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Preencha abaixo e clique em enviar para abrir o WhatsApp com sua mensagem pronta.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Seu Nome *</label>
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => { setContactName(e.target.value); setContactSent(false); }}
                      placeholder="Ex: Marcos Oliveira"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Seu E-mail ou WhatsApp</label>
                    <input
                      type="text"
                      value={contactInfo}
                      onChange={(e) => { setContactInfo(e.target.value); setContactSent(false); }}
                      placeholder="Ex: (99) 99999-9999"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Mensagem *</label>
                  <textarea
                    required
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => { setContactMessage(e.target.value); setContactSent(false); }}
                    placeholder="Escreva sua dúvida ou conte sobre o seu estúdio..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-stone-900 resize-none"
                  />
                </div>

                {contactSent && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                    ✓ Abrimos o WhatsApp com sua mensagem preenchida! Caso não tenha aberto, clique diretamente no telefone ao lado.
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full sm:w-auto px-7 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-lg shadow-emerald-600/20 transition-all inline-flex items-center justify-center gap-2"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.391c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.078c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-1-.328-1.719-.641-3.031-1.313-5-4.375-5.156-4.578-.156-.203-1.234-1.641-1.234-3.125s.781-2.219 1.063-2.516c.281-.297.609-.375.813-.375s.406 0 .578.016c.188.016.438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.031.547-.094.203-.156.328-.313.5-.156.172-.328.391-.469.516-.156.156-.313.328-.141.641.172.313.781 1.297 1.672 2.094 1.156 1.031 2.125 1.359 2.438 1.516.313.156.484.125.672-.078.188-.203.781-.906.984-1.219.203-.313.406-.266.688-.156.281.109 1.781.844 2.094 1 .313.156.516.234.594.359.078.125.078.734-.172 1.438z" />
                  </svg>
                  <span>Enviar Mensagem no WhatsApp</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* BANNER FINAL EDITORIAL */}
      <section className="px-4 sm:px-6 pb-16 max-w-7xl mx-auto w-full">
        <div className="relative rounded-3xl overflow-hidden bg-stone-950 text-white px-6 py-14 sm:px-12 sm:py-16 text-center shadow-2xl">
          <img
            src="/images/hero-wedding.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-25"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/75 to-stone-950/60" />

          <div className="relative z-10 max-w-2xl mx-auto space-y-5">
            <h2 className="font-serif text-3xl sm:text-5xl font-medium leading-tight">
              Pronto para encantar seus clientes desde o primeiro clique?
            </h2>
            <p className="text-stone-300 text-sm sm:text-base">
              Crie sua conta em menos de 1 minuto, personalize com a sua marca e envie sua primeira galeria hoje mesmo.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => focusAuthMode('register')}
                className="px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm shadow-xl shadow-amber-500/20 transition-all"
              >
                Criar Minha Conta Grátis
              </button>
              <button
                type="button"
                onClick={() => focusAuthMode('login')}
                className="px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-medium text-sm transition-colors"
              >
                Já tenho conta
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-stone-200/80 bg-white py-8 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-stone-900 text-white flex items-center justify-center font-serif text-sm font-semibold">
              FS
            </span>
            <span className="font-serif text-base font-semibold text-stone-900">FOTO SELEÇÃO</span>
          </div>
          <p className="text-center">
            Plataforma de Prova, Seleção e Entrega de Fotos para Fotógrafos Profissionais.
          </p>
          <div className="flex items-center gap-4">
            <a href="#demo" className="hover:text-stone-900 transition-colors">Demonstração</a>
            <a href="#planos" className="hover:text-stone-900 transition-colors">Planos</a>
            <a href="#contato" className="hover:text-stone-900 transition-colors">Fale Conosco</a>
            <button
              type="button"
              onClick={() => focusAuthMode('client-code')}
              className="hover:text-stone-900 transition-colors"
            >
              Acesso Cliente
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
