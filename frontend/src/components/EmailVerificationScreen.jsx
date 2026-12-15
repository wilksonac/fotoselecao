import React, { useState, useEffect } from 'react';

/**
 * Tela de verificação de e-mail em 2 etapas para novos fotógrafos cadastrados.
 * Usa o envio nativo e gratuito do Firebase Auth (sendEmailVerification).
 */
export default function EmailVerificationScreen({
  email = '',
  studioName = '',
  onCheckVerified,
  onResendEmail,
  onLogout
}) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleCheck = async () => {
    setChecking(true);
    setFeedback({ type: '', text: '' });
    try {
      const ok = await onCheckVerified();
      if (!ok) {
        setFeedback({
          type: 'warning',
          text: 'Ainda não identificamos a confirmação. Abra seu e-mail (verifique também o Spam/Lixo Eletrônico), clique no link e tente novamente.'
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Não foi possível verificar agora. Tente novamente.'
      });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setResending(true);
    setFeedback({ type: '', text: '' });
    try {
      await onResendEmail();
      setCooldown(60);
      setFeedback({
        type: 'success',
        text: 'Novo link de confirmação enviado! Confira sua caixa de entrada e a pasta de spam.'
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Aguarde alguns instantes antes de reenviar o e-mail.'
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-800 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-3xl border border-stone-200/90 shadow-2xl shadow-stone-900/10 p-7 sm:p-9 text-center space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
          </svg>
        </div>

        <div className="space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-700">
            Verificação de Segurança
          </span>
          <h1 className="font-serif text-3xl font-semibold text-stone-900 leading-tight">
            Confirme seu e-mail para liberar o painel
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 leading-relaxed">
            {studioName ? `Olá, ${studioName}! ` : ''}Enviamos um link de confirmação para:
          </p>
          <div className="inline-block px-3.5 py-1.5 rounded-xl bg-stone-100 border border-stone-200 text-xs font-semibold text-stone-900 break-all">
            {email}
          </div>
        </div>

        <div className="text-left bg-stone-50 border border-stone-200/80 rounded-2xl p-4 text-xs text-stone-600 space-y-1.5">
          <p><strong className="text-stone-800">1.</strong> Abra o e-mail de verificação enviado pelo <strong>FOTO SELEÇÃO</strong> (verifique também o Spam).</p>
          <p><strong className="text-stone-800">2.</strong> Clique no link de confirmação.</p>
          <p><strong className="text-stone-800">3.</strong> Volte aqui e clique no botão abaixo para entrar no seu painel.</p>
        </div>

        {feedback.text && (
          <div
            className={`p-3 rounded-xl text-xs text-left border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : feedback.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheck}
            className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-stone-900/15 transition-all"
          >
            {checking ? 'Verificando...' : 'Já confirmei meu e-mail'}
          </button>

          <button
            type="button"
            disabled={resending || cooldown > 0}
            onClick={handleResend}
            className="w-full py-2.5 rounded-xl bg-white hover:bg-stone-50 disabled:opacity-50 text-stone-700 border border-stone-300 font-medium text-xs transition-colors"
          >
            {resending
              ? 'Reenviando...'
              : cooldown > 0
              ? `Aguarde ${cooldown}s para reenviar`
              : 'Reenviar e-mail de confirmação'}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 text-xs text-stone-500 hover:text-stone-900 font-medium transition-colors"
          >
            Sair / Usar outro e-mail
          </button>
        </div>
      </div>
    </div>
  );
}
