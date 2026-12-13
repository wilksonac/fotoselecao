import React, { useState } from 'react';
import { PLAN_LIST } from '../lib/plans';

/**
 * Portal inicial do FOTOSELECAO (SaaS Multi-Fotógrafo):
 * - Login de fotógrafo
 * - Cadastro de novo fotógrafo (cria conta Firebase Auth + perfil no Firestore)
 * - Recuperação de senha
 * - Comparativo de planos (Starter, Pro, Studio)
 * - Acesso rápido para clientes que receberam um código/token de galeria
 */
export default function PhotographerAuthPortal({
  onLogin,
  onRegister,
  onResetPassword,
  onOpenClientGalleryToken,
  authError = '',
  isSubmitting = false
}) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'reset' | 'client-code'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nome, setNome] = useState('');
  const [studioName, setStudioName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('starter');
  const [galleryCode, setGalleryCode] = useState('');
  const [localError, setLocalError] = useState('');
  const [resetMessage, setResetMessage] = useState('');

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
        plan: selectedPlan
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
    <div className="min-h-screen bg-[#FAF9F6] text-stone-800 flex flex-col">
      {/* Header clean */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-stone-900 text-white flex items-center justify-center font-serif text-lg font-semibold shadow-sm">
              FS
            </div>
            <div>
              <span className="font-serif text-xl font-semibold tracking-wide text-stone-900 block leading-none">
                FOTOSELECAO
              </span>
              <span className="text-[10px] uppercase tracking-[0.2em] text-stone-400">
                Prova & Seleção de Fotos
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => { setMode('client-code'); setLocalError(''); }}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                mode === 'client-code'
                  ? 'bg-amber-100 text-amber-900'
                  : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              Sou Cliente
            </button>
            <button
              type="button"
              onClick={() => { setMode('login'); setLocalError(''); }}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                mode === 'login'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-700 hover:bg-stone-100'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setLocalError(''); }}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                mode === 'register'
                  ? 'bg-amber-600 text-white'
                  : 'bg-stone-900 text-white hover:bg-stone-800'
              }`}
            >
              Criar Conta
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Section */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 lg:py-16">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Coluna Esquerda: Proposta de Valor */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-xs font-medium">
                Plataforma completa para fotógrafos profissionais
              </span>
              <h1 className="font-serif text-4xl sm:text-5xl font-medium text-stone-900 leading-[1.12]">
                Envie galerias com a sua marca e venda fotos extras no piloto automático.
              </h1>
              <p className="text-stone-600 text-base sm:text-lg max-w-2xl leading-relaxed">
                Cada fotógrafo tem seu próprio painel isolado, personalização com logo e marca d’água,
                seleção rápida pelo celular, cobrança via Pix e recursos avançados como Modo Turma e Reconhecimento Facial.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {[
                {
                  title: 'Sua Marca em Destaque',
                  desc: 'Logo, cores, marca d’água e WhatsApp do seu estúdio em cada galeria enviada.'
                },
                {
                  title: 'Upload Ultra Rápido',
                  desc: 'Compressão automática em WebP + armazenamento em nuvem de alta velocidade.'
                },
                {
                  title: 'Venda Fotos Extras',
                  desc: 'Cálculo automático de excedentes com pagamento integrado via Pix/Mercado Pago.'
                },
                {
                  title: 'Turmas e Busca por Selfie',
                  desc: 'Ideal para formaturas e grandes eventos: cada aluno encontra suas fotos em segundos.'
                }
              ].map((item) => (
                <div
                  key={item.title}
                  className="bg-white rounded-2xl p-5 border border-stone-200/80 shadow-sm"
                >
                  <h3 className="font-semibold text-stone-900 text-sm mb-1">{item.title}</h3>
                  <p className="text-stone-500 text-xs leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Coluna Direita: Card de Login / Cadastro / Acesso Cliente */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-3xl border border-stone-200/90 shadow-xl shadow-stone-900/5 p-6 sm:p-8">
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
                  Login Fotógrafo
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
                  Acesso Cliente
                </button>
              </div>

              {mode === 'login' && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-serif font-semibold text-stone-900">Bem-vindo de volta</h2>
                    <p className="text-xs text-stone-500 mt-0.5">Acesse seu painel de galerias e clientes.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">E-mail</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="contato@seuestudio.com.br"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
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
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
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
                    className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-medium text-sm transition-colors"
                  >
                    {isSubmitting ? 'Entrando...' : 'Entrar no Painel'}
                  </button>
                </form>
              )}

              {mode === 'register' && (
                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div>
                    <h2 className="text-xl font-serif font-semibold text-stone-900">Crie sua conta de fotógrafo</h2>
                    <p className="text-xs text-stone-500 mt-0.5">Seu espaço exclusivo pronto em segundos.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Nome do Estúdio / Marca *</label>
                    <input
                      type="text"
                      required
                      value={studioName}
                      onChange={(e) => setStudioName(e.target.value)}
                      placeholder="Ex: Ana Silva Fotografia"
                      className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Seu Nome *</label>
                      <input
                        type="text"
                        required
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        placeholder="Ana Silva"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">WhatsApp</label>
                      <input
                        type="tel"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(formatPhone(e.target.value))}
                        placeholder="(11) 99999-9999"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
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
                      className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Senha *</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mín. 6 caracteres"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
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
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1.5">Plano inicial</label>
                    <div className="grid grid-cols-3 gap-2">
                      {PLAN_LIST.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedPlan(p.id)}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            selectedPlan === p.id
                              ? 'border-stone-900 bg-stone-900 text-white'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-400'
                          }`}
                        >
                          <div className="text-xs font-semibold">{p.name}</div>
                          <div className={`text-[10px] ${selectedPlan === p.id ? 'text-stone-300' : 'text-stone-500'}`}>
                            {p.storageLabel}
                          </div>
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-stone-400 mt-1">
                      Você começa no plano Starter (grátis) e pode ativar Pro ou Studio a qualquer momento.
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
                    className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors"
                  >
                    {isSubmitting ? 'Criando sua conta...' : 'Criar Minha Conta Grátis'}
                  </button>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-serif font-semibold text-stone-900">Recuperar senha</h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Enviaremos um link para você criar uma nova senha.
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
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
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
                    className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-medium text-sm transition-colors"
                  >
                    {isSubmitting ? 'Enviando...' : 'Enviar link de recuperação'}
                  </button>

                  <button
                    type="button"
                    onClick={() => { setMode('login'); setLocalError(''); setResetMessage(''); }}
                    className="w-full text-xs text-stone-500 hover:text-stone-900"
                  >
                    Voltar para o login
                  </button>
                </form>
              )}

              {mode === 'client-code' && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-serif font-semibold text-stone-900">Acessar minha galeria</h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Cole o link ou código enviado pelo seu fotógrafo para selecionar suas fotos.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Código ou Link da Galeria</label>
                    <input
                      type="text"
                      required
                      value={galleryCode}
                      onChange={(e) => setGalleryCode(e.target.value)}
                      placeholder="Ex: casamento-ana-e-joao"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-900"
                    />
                  </div>

                  {displayedError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                      {displayedError}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-medium text-sm transition-colors"
                  >
                    Abrir Galeria
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Seção de Planos */}
        <section className="mt-16 pt-12 border-t border-stone-200/80">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="font-serif text-3xl font-medium text-stone-900">
              Planos flexíveis para cada fase do seu estúdio
            </h2>
            <p className="text-sm text-stone-500 mt-2">
              Comece grátis e desbloqueie recursos avançados conforme sua demanda cresce.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {PLAN_LIST.map((plan) => {
              const isHighlighted = plan.id === 'pro';
              return (
                <div
                  key={plan.id}
                  className={`rounded-3xl p-6 flex flex-col justify-between border transition-all ${
                    isHighlighted
                      ? 'bg-stone-900 text-white border-stone-900 shadow-xl shadow-stone-900/15'
                      : 'bg-white text-stone-800 border-stone-200/90 shadow-sm'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="font-serif text-2xl font-semibold">{plan.name}</span>
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                          isHighlighted
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {plan.badge}
                      </span>
                    </div>
                    <p className={`text-xs mb-5 ${isHighlighted ? 'text-stone-300' : 'text-stone-500'}`}>
                      {plan.tagline}
                    </p>
                    <div className="mb-6">
                      <span className="text-3xl font-bold">{plan.priceLabel}</span>
                      <span className={`block text-xs mt-1 ${isHighlighted ? 'text-amber-300' : 'text-stone-500'}`}>
                        Armazenamento incluído: <strong>{plan.storageLabel}</strong>
                      </span>
                    </div>

                    <ul className="space-y-2.5 mb-8">
                      {plan.highlights.map((feat) => (
                        <li key={feat} className="flex items-start gap-2 text-xs leading-relaxed">
                          <span className={isHighlighted ? 'text-amber-400' : 'text-emerald-600'}>✓</span>
                          <span className={isHighlighted ? 'text-stone-200' : 'text-stone-600'}>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlan(plan.id);
                      setMode('register');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isHighlighted
                        ? 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                        : 'bg-stone-900 hover:bg-stone-800 text-white'
                    }`}
                  >
                    Começar com {plan.name}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200/80 py-6 text-center text-xs text-stone-400">
        FOTOSELECAO — Plataforma de Prova e Seleção de Fotos para Fotógrafos
      </footer>
    </div>
  );
}
