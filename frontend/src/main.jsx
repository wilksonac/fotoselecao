import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

const AUTO_RELOAD_KEY = 'fotoselecao_auto_reload_ts';

function trySilentAutoReload() {
  try {
    const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY) || 0);
    // Evita loop infinito: só recarrega automaticamente se faz mais de 15s desde a última tentativa
    if (Date.now() - last > 15000) {
      sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {}
  return false;
}

// Recuperação automática silenciosa quando um novo deploy substitui chunks antigos (Vite)
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    trySilentAutoReload();
  });
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, isRecovering: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[FOTOSELECAO] Erro capturado pelo ErrorBoundary:', error, errorInfo);
    // Tenta recuperar silenciosamente recarregando a página uma vez (resolve chunks desatualizados pós-deploy e erros transitórios)
    if (trySilentAutoReload()) {
      this.setState({ isRecovering: true });
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.state.isRecovering) {
        return (
          <div className="min-h-screen bg-[#FAF9F6] text-stone-800 flex flex-col items-center justify-center px-4 text-center">
            <div className="w-7 h-7 border-2 border-stone-300 border-t-stone-900 rounded-full animate-spin mb-3" />
            <p className="text-xs font-medium text-stone-500">Atualizando a página...</p>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-[#FAF9F6] text-stone-800 flex flex-col items-center justify-center px-4 py-10 text-center">
          <div className="w-full max-w-md bg-white rounded-3xl border border-stone-200/90 shadow-xl shadow-stone-900/5 p-8 space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-stone-900 text-white font-serif text-lg font-semibold flex items-center justify-center mx-auto">
              FS
            </div>
            <div className="space-y-1.5">
              <h1 className="font-serif text-2xl font-semibold text-stone-900">
                Precisamos atualizar esta página
              </h1>
              <p className="text-xs text-stone-500 leading-relaxed">
                Uma nova versão da galeria foi publicada ou sua conexão oscilou. Clique abaixo para continuar normalmente de onde parou.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.removeItem(AUTO_RELOAD_KEY);
                } catch {}
                window.location.reload();
              }}
              className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold transition-colors"
            >
              Recarregar Página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
