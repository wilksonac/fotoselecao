import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const SuperAdminPanel = lazy(() => import('./components/SuperAdminPanel'));
const UploadQueue = lazy(() => import('./components/UploadQueue'));
const PhotoVirtualGrid = lazy(() => import('./components/PhotoVirtualGrid'));
import PhotographerAuthPortal from './components/PhotographerAuthPortal';
import PhotographerProfileModal from './components/PhotographerProfileModal';
import FeatureSuggestionModal from './components/FeatureSuggestionModal';
import PhotographerGuideModal from './components/PhotographerGuideModal';
import EmailVerificationScreen from './components/EmailVerificationScreen';
import * as faceMod from './lib/faceRecognition';
import {
  getPhotographerPlan,
  createDefaultPhotographerProfile,
  formatBytes,
  getStorageUsagePercent,
  isSuperAdminEmail
} from './lib/plans';
import {
  DEFAULT_PLATFORM_CONFIG,
  mergePlatformConfig,
  resolveDynamicCatalog
} from './lib/platformConfig';
import { uploadBlobToR2, deleteKeysFromR2, extractR2KeyFromUrl } from './lib/r2Storage';
import { sendClientCredentialsEmail, sendSelectionFinalizedEmails } from './lib/brevo';
import { notifyOfficialWhatsAppEvent } from './lib/whatsappApi';
import { logActivity, deleteActivityLog, ACTIVITY_TYPES } from './lib/activityLog';
import { db, auth } from './lib/firebase';
import {
  normalizePhotoItem,
  loadEventChunkedPhotos,
  loadEventChunkedPhotosWithVisiveis,
  mergeVisiveisIntoSelecoes,
  saveClientVisiveisChunk,
  appendClientVisiveisChunk,
  saveEventChunkedPhotos,
  appendPhotoToChunkedEvent,
  migrateEventToChunks,
  deleteEventChunkedPhotos
} from './lib/photoChunks';
import { collection, onSnapshot, doc, getDoc, setDoc, updateDoc, deleteDoc, arrayUnion, deleteField, increment, query, where, getDocs, orderBy, limit } from 'firebase/firestore';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';

// Dados iniciais de fallback
const defaultClientes = [
  { id: 'cli_1', nome: 'Rafaela & Augusto', email: 'rafaela.augusto@email.com', telefone: '(11) 98888-7777', senha: '123456' },
  { id: 'cli_2', nome: 'Beatriz Costa', email: 'beatriz@email.com', telefone: '(21) 97777-6666', senha: '123456' }
];

const defaultEventos = [
  {
    id: 'evt_1',
    id_cliente: 'cli_1',
    titulo: 'Casamento Rafaela & Augusto',
    data: '2026-06-18',
    limite_fotos: 25,
    status: 'ativa',
    token: 'casamento-rafaela-augusto',
    selecao_livre: false,
    permitir_extras: true,
    valor_foto_extra: 20.0,
    marca_dagua_ativa: true,
    marca_dagua_texto: 'WILKSON FOTOGRAFIAS',
    marca_dagua_opacidade: 30,
    marca_dagua_miniaturas: true,
    marca_dagua_expandida: true,
    tipo_galeria: 'casamento',
    permitir_download: true,
    pagamento_extras_confirmado: false,
    fotos: [] // Vazio inicialmente; aciona o gerador de 10.000 fotos na demo.
  }
];

const defaultPortfolio = [
  // Casamentos
  { id: 'p1', name: 'Casamento 1', url: 'https://images.unsplash.com/photo-1519741497674-611481863552?w=800&auto=format&fit=crop&q=80', category: 'casamentos', size: 180 * 1024 },
  { id: 'p2', name: 'Casamento 2', url: 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?w=800&auto=format&fit=crop&q=80', category: 'casamentos', size: 190 * 1024 },
  { id: 'p3', name: 'Casamento 3', url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=800&auto=format&fit=crop&q=80', category: 'casamentos', size: 210 * 1024 },
  
  // Infantil
  { id: 'p4', name: 'Infantil 1', url: 'https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?w=800&auto=format&fit=crop&q=80', category: 'infantil', size: 150 * 1024 },
  { id: 'p5', name: 'Infantil 2', url: 'https://images.unsplash.com/photo-1519689680058-324335c77ebe?w=800&auto=format&fit=crop&q=80', category: 'infantil', size: 170 * 1024 },
  
  // Formatura
  { id: 'p6', name: 'Formatura 1', url: 'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=800&auto=format&fit=crop&q=80', category: 'formatura', size: 220 * 1024 },
  { id: 'p7', name: 'Formatura 2', url: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=800&auto=format&fit=crop&q=80', category: 'formatura', size: 200 * 1024 },
  
  // Corporativo
  { id: 'p8', name: 'Corporativo 1', url: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=800&auto=format&fit=crop&q=80', category: 'corporativo', size: 160 * 1024 },
  { id: 'p9', name: 'Corporativo 2', url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=800&auto=format&fit=crop&q=80', category: 'corporativo', size: 180 * 1024 }
];

export default function App() {
  // Firestore é a única fonte de dados — estados iniciam vazios
  const [clientes, setClientes] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [portfolio, setPortfolio] = useState(() => {
    try {
      const cached = localStorage.getItem('wilkson_portfolio_destaques_v1');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [];
  });
  const [realWeddings, setRealWeddings] = useState([]);
  const [blogPosts, setBlogPosts] = useState([]);
  const [categoriasFornecedores, setCategoriasFornecedores] = useState([]);
  const [fornecedores, setFornecedores] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [magicEvent, setMagicEvent] = useState(null);
  const [magicClient, setMagicClient] = useState(null);

  // Helper centralizado para registrar eventos no histórico de atividades (isolado por fotógrafo)
  const recordActivity = (payload) => {
    const scopedPayload = {
      ...payload,
      photographer_id: payload.photographer_id || currentUser?.uid || magicEvent?.photographer_id || null
    };
    logActivity(db, scopedPayload).then((entry) => {
      if (!db && entry) {
        setActivityLogs((prev) => [entry, ...prev].slice(0, 300));
      }
    });
  };

  const handleDeleteActivityLog = async (logId) => {
    if (!logId) return;
    if (db) {
      await deleteActivityLog(db, logId);
    } else {
      setActivityLogs((prev) => prev.filter((item) => item.id !== logId));
    }
  };

  const handleClearAllActivityLogs = async () => {
    if (db) {
      try {
        await Promise.all((activityLogs || []).map((item) => deleteActivityLog(db, item.id)));
      } catch (err) {
        console.error('[ACTIVITY LOG] Erro ao limpar histórico:', err);
      }
    } else {
      setActivityLogs([]);
    }
  };

  // Derivar selecoes de eventos em tempo real
  const selecoes = useMemo(() => {
    const list = [];
    (eventos || []).forEach(evt => {
      if (evt.selecoes_clientes) {
        Object.entries(evt.selecoes_clientes).forEach(([clientId, selData]) => {
          list.push({
            id: `${evt.id}_${clientId}`,
            id_evento: evt.id,
            id_cliente: clientId,
            ...selData
          });
        });
      }
    });
    // Adiciona as seleções do evento mágico atual (clientes) se ele não estiver na lista global de eventos (o que ocorre com não-admins)
    if (magicEvent && !(eventos || []).some(e => e.id === magicEvent.id)) {
      if (magicEvent.selecoes_clientes) {
        Object.entries(magicEvent.selecoes_clientes).forEach(([clientId, selData]) => {
          list.push({
            id: `${magicEvent.id}_${clientId}`,
            id_evento: magicEvent.id,
            id_cliente: clientId,
            ...selData
          });
        });
      }
    }
    return list;
  }, [eventos, magicEvent]);
  const [activeClient, setActiveClient] = useState(null);

  // Navegação e Controle de Rotas
  const [activeTab, setActiveTab] = useState('client'); // 'client' | 'admin' | 'uploader' | 'magic-client'
  const [activeEventId, setActiveEventId] = useState(null);
  const [selectedGalleryToken, setSelectedGalleryToken] = useState(null);
  const [selectedGalleryClientParam, setSelectedGalleryClientParam] = useState(null);

  // Estados do Portfólio Público
  const [portfolioCategory, setPortfolioCategory] = useState('todos');
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [showClientLogin, setShowClientLogin] = useState(false);
  const [clientModalTab, setClientModalTab] = useState('login'); // 'login' | 'register'
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [registerNome, setRegisterNome] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerTelefone, setRegisterTelefone] = useState('');
  const [registerGalleryToken, setRegisterGalleryToken] = useState('');

  // Estados de Exibição de Blog e Histórias
  const [selectedWeddingId, setSelectedWeddingId] = useState(null);
  const [selectedBlogPostId, setSelectedBlogPostId] = useState(null);
  const [selectedVendorCategory, setSelectedVendorCategory] = useState('cerimonial');

  // Sincroniza a categoria de fornecedores selecionada na parte pública caso ela seja removida
  useEffect(() => {
    if (categoriasFornecedores.length > 0) {
      const exists = categoriasFornecedores.some(c => c.id === selectedVendorCategory);
      if (!exists) {
        const hasCerimonial = categoriasFornecedores.some(c => c.id === 'cerimonial');
        setSelectedVendorCategory(hasCerimonial ? 'cerimonial' : categoriasFornecedores[0].id);
      }
    }
  }, [categoriasFornecedores, selectedVendorCategory]);
  const [showAllPortfolio, setShowAllPortfolio] = useState(false);
  const [loadFullPortfolio, setLoadFullPortfolio] = useState(false);
  const [loadPreviews, setLoadPreviews] = useState(false);
  const [contato, setContato] = useState({
    telefone: '(11) 98888-7777',
    whatsapp: '5511988887777',
    instagram: '@wilksonfotografia',
    email: 'contato@wilksonfotografias.com.br',
    endereco: 'São Paulo - SP',
    mercado_pago_token: '',
    mercado_pago_ativo: true
  });
  const [templateMensagem, setTemplateMensagem] = useState(
    "Oi, {nome}. Tudo bem?\n\nA galeria {titulo} já está disponível.\nO prazo para a seleção das fotos é dia {prazo}.\n\n{observacoes}Para acessar a galeria use os dados abaixo:\n\nLink de acesso: {link}\nE-mail: {email}\nSenha: {senha}\n\nQualquer dúvida estou à disposição!"
  );
  const [templateAutocadastro, setTemplateAutocadastro] = useState(
    'Olá! 📸 As fotos da {titulo} já estão disponíveis!\n\n{link}\n\nComo acessar:\n* Já tem cadastro? É só inserir seu e-mail.\n* Primeiro acesso? Faça um cadastro rápido (nome, e-mail e telefone).\n\n💡 Dica: Dentro da galeria, clique em "🤳 Encontrar minhas fotos" e envie uma selfie que o sistema separa todas as suas fotos automaticamente!\n\nQualquer dúvida, estou à disposição!'
  );
  const [categoriasGaleria, setCategoriasGaleria] = useState([
    'Formaturas',
    'Casamentos',
    'Ensaios',
    'Infantil',
    'Corporativo',
    'Outros'
  ]);

  // Estados de Autenticação do Fotógrafo (Multi-Tenant Firebase Auth)
  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [emailVerifiedOverride, setEmailVerifiedOverride] = useState(false);
  const [photographerProfile, setPhotographerProfile] = useState(null);
  const [magicPhotographerProfile, setMagicPhotographerProfile] = useState(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [guideSubTabRequest, setGuideSubTabRequest] = useState(null);
  const [profileModalInitialTab, setProfileModalInitialTab] = useState('brand');
  const openProfileModal = (tab = 'brand') => {
    setProfileModalInitialTab(tab);
    setShowProfileModal(true);
  };
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminLoginError, setAdminLoginError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const [platformConfig, setPlatformConfig] = useState(DEFAULT_PLATFORM_CONFIG);

  // Sincroniza configuração dinâmica da plataforma (`saas_settings/platform`) em tempo real
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      doc(db, 'saas_settings', 'platform'),
      (snap) => {
        if (snap.exists()) {
          setPlatformConfig(mergePlatformConfig(snap.data()));
        }
      },
      (err) => {
        console.warn('[PLATFORM CONFIG] Usando padrões locais:', err?.code || err?.message);
      }
    );
    return () => unsub();
  }, [db]);

  const dynamicCatalog = useMemo(() => resolveDynamicCatalog(platformConfig), [platformConfig]);

  const effectivePlan = useMemo(
    () => getPhotographerPlan(photographerProfile, dynamicCatalog.plansMap),
    [photographerProfile, dynamicCatalog.plansMap]
  );

  const storageUsedBytes = useMemo(() => {
    return (eventos || []).reduce((acc, evt) => {
      if (evt?.storage_limpo) return acc;
      const photosBytes = (evt?.fotos || []).reduce((pAcc, p) => {
        if (!p || p.storage_removido) return pAcc;
        return pAcc + (Number(p.size) || 0);
      }, 0);
      return acc + photosBytes;
    }, 0);
  }, [eventos]);

  // Controle de autenticação para galerias restritas (Login + Senha)
  const [authenticatedGalleries, setAuthenticatedGalleries] = useState(() => {
    try {
      const saved = sessionStorage.getItem('wilkson_auth_galleries');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('wilkson_auth_galleries', JSON.stringify(authenticatedGalleries));
    } catch (e) {}
  }, [authenticatedGalleries]);

  // Dispara o carregamento dos previews em segundo plano após o carregamento principal (evita competir com o Hero/LCP)
  useEffect(() => {
    const timer = setTimeout(() => {
      setLoadPreviews(true);
    }, 3500);
    return () => clearTimeout(timer);
  }, []);

  // Sincroniza o perfil do fotógrafo autenticado (`photographers/{uid}`) em tempo real
  useEffect(() => {
    if (!db || !currentUser?.uid || isSuperAdminEmail(currentUser?.email)) {
      setPhotographerProfile(null);
      return;
    }

    const profileRef = doc(db, "photographers", currentUser.uid);
    const privateIntRef = doc(db, "photographers", currentUser.uid, "private", "integrations");
    let latestPrivateToken = '';

    const unsubPrivate = onSnapshot(privateIntRef, (privSnap) => {
      latestPrivateToken = privSnap.exists() ? String(privSnap.data()?.mercado_pago_token || '').trim() : '';
      setContato((prev) => ({
        ...prev,
        mercado_pago_token: latestPrivateToken,
        mercado_pago_configured: Boolean(latestPrivateToken)
      }));
    }, (err) => {
      console.warn("[FIREBASE] Erro ao ler integrações privadas do fotógrafo:", err);
    });

    const unsubscribe = onSnapshot(profileRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = { id: docSnap.id, ...docSnap.data() };
        setPhotographerProfile(data);

        // Auto-migração de segurança: se o token ainda estava no doc público, move para subcoleção privada e apaga do público
        const legacyPublicToken = String(data.mercado_pago_token || '').trim();
        if (legacyPublicToken) {
          setDoc(privateIntRef, { mercado_pago_token: legacyPublicToken, updated_at: new Date().toISOString() }, { merge: true })
            .then(() => updateDoc(profileRef, { mercado_pago_token: deleteField(), mercado_pago_configured: true }))
            .catch((err) => console.warn("[SEGURANÇA] Falha ao migrar token MP para subcoleção privada:", err));
        }

        const effectiveMpToken = latestPrivateToken || legacyPublicToken;
        setContato({
          telefone: data.telefone || '',
          whatsapp: data.whatsapp || '',
          instagram: data.instagram || '',
          email: data.email || currentUser.email || '',
          endereco: data.endereco || '',
          mercado_pago_token: effectiveMpToken,
          mercado_pago_configured: Boolean(effectiveMpToken || data.mercado_pago_configured),
          mercado_pago_ativo: data.mercado_pago_ativo !== false
        });
        if (typeof data.template_mensagem === 'string' && data.template_mensagem.trim()) {
          setTemplateMensagem(data.template_mensagem);
        }
        if (typeof data.template_autocadastro === 'string' && data.template_autocadastro.trim()) {
          setTemplateAutocadastro(data.template_autocadastro);
        }
        if (Array.isArray(data.categorias_galeria) && data.categorias_galeria.length > 0) {
          setCategoriasGaleria(data.categorias_galeria);
        }
      } else {
        // Cria perfil padrão automaticamente para usuários recém-criados
        const defaultProfile = createDefaultPhotographerProfile({
          uid: currentUser.uid,
          email: currentUser.email || '',
          displayName: currentUser.displayName || ''
        });
        setDoc(profileRef, defaultProfile, { merge: true })
          .catch((err) => console.error("[FIREBASE] Erro ao criar perfil inicial do fotógrafo:", err));
        setPhotographerProfile(defaultProfile);
      }
    }, (error) => {
      console.error("[FIREBASE] Erro ao sincronizar perfil do fotógrafo:", error);
    });

    return () => {
      unsubscribe();
      unsubPrivate();
    };
  }, [db, currentUser?.uid]);

  // Carrega a identidade visual (marca/contatos) do fotógrafo dono da galeria mágica aberta pelo cliente
  useEffect(() => {
    if (!db || !magicEvent?.photographer_id) {
      setMagicPhotographerProfile(null);
      return;
    }

    const unsubscribe = onSnapshot(doc(db, "photographers", magicEvent.photographer_id), (docSnap) => {
      if (docSnap.exists()) {
        setMagicPhotographerProfile({ id: docSnap.id, ...docSnap.data() });
      } else {
        setMagicPhotographerProfile(null);
      }
    }, (error) => {
      console.error("[FIREBASE] Erro ao carregar marca do fotógrafo da galeria:", error);
    });

    return () => unsubscribe();
  }, [db, magicEvent?.photographer_id]);

  // localStorage removido — dados vêm exclusivamente do Firestore em tempo real

  // Monitora a URL para simular Links Mágicos (?gallery=token)
  useEffect(() => {
    const handleUrlRoute = () => {
      const params = new URLSearchParams(window.location.search);
      const galleryToken = params.get('gallery');
      const clientParam = params.get('c') || params.get('client') || params.get('cliente');
      if (galleryToken) {
        console.log(`[ROUTE] Link mágico detectado para a galeria: ${galleryToken}, cliente: ${clientParam || 'geral'}`);
        setSelectedGalleryToken(galleryToken);
        setSelectedGalleryClientParam(clientParam || null);
        setActiveTab('magic-client');
      }
    };

    handleUrlRoute();
    
    // Escuta eventos de navegação interna (popstate)
    window.addEventListener('popstate', handleUrlRoute);
    return () => window.removeEventListener('popstate', handleUrlRoute);
  }, []);

  // Sincroniza Clientes, Eventos e Logs isolados estritamente pelo fotógrafo autenticado (`photographer_id`)
  useEffect(() => {
    if (!db || !isAdminAuthenticated || !currentUser?.uid || isSuperAdminEmail(currentUser?.email)) {
      setClientes([]);
      setEventos([]);
      setActivityLogs([]);
      return;
    }

    const uid = currentUser.uid;
    console.log(`[FIREBASE] Fotógrafo autenticado (${uid}): carregando clientes, galerias e atividades...`);

    const qClientes = query(collection(db, "clientes"), where("photographer_id", "==", uid));
    const unsubscribeClientes = onSnapshot(qClientes, (snapshot) => {
      const docs = [];
      snapshot.forEach((doc) => {
        docs.push({ id: doc.id, ...doc.data() });
      });
      setClientes(docs);
    }, (error) => {
      console.error("[FIREBASE] Erro ao sincronizar clientes do fotógrafo:", error);
    });

    const qEventos = query(collection(db, "eventos"), where("photographer_id", "==", uid));
    const unsubscribeEventos = onSnapshot(qEventos, (snapshot) => {
      const docs = [];
      const chunkedEventIdsToLoad = [];
      snapshot.forEach((docSnap) => {
        if (docSnap.id !== "config_fornecedores") {
          const data = docSnap.data();
          const normalizedPhotos = (data.fotos || []).map((p, idx) => normalizePhotoItem(p, idx));
          if (data.fotos_em_lotes) {
            chunkedEventIdsToLoad.push(docSnap.id);
          }
          docs.push({ id: docSnap.id, ...data, fotos: normalizedPhotos });
        }
      });

      // Ordenar da mais recente para a mais antiga pela data de criação
      const getCreationTime = (evt) => {
        if (!evt) return 0;
        if (evt.createdAt) {
          if (typeof evt.createdAt?.toMillis === 'function') return evt.createdAt.toMillis();
          if (evt.createdAt?.seconds) return evt.createdAt.seconds * 1000;
          const t = Date.parse(evt.createdAt);
          if (!isNaN(t)) return t;
        }
        if (evt.criado_em) {
          if (typeof evt.criado_em?.toMillis === 'function') return evt.criado_em.toMillis();
          if (evt.criado_em?.seconds) return evt.criado_em.seconds * 1000;
          const t = Date.parse(evt.criado_em);
          if (!isNaN(t)) return t;
        }
        if (evt.data_criacao) {
          const t = Date.parse(evt.data_criacao);
          if (!isNaN(t)) return t;
        }
        if (typeof evt.id === 'string') {
          const match = evt.id.match(/\d{10,13}/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (!isNaN(num)) return num;
          }
          if (evt.id.startsWith('evt_')) {
            const num = parseInt(evt.id.replace('evt_', ''), 10);
            if (!isNaN(num)) return num;
          }
        }
        return 0;
      };

      docs.sort((a, b) => {
        const timeA = getCreationTime(a);
        const timeB = getCreationTime(b);
        if (timeA !== timeB) return timeB - timeA;
        return (b.id || '').localeCompare(a.id || '');
      });

      setEventos((prev) => {
        const prevMap = new Map(prev.map((e) => [e.id, e]));
        return docs.map((d) => {
          const existing = prevMap.get(d.id);
          const mergedSelecoes = existing?._visiveisFromChunks
            ? mergeVisiveisIntoSelecoes(d.selecoes_clientes, existing._visiveisFromChunks)
            : d.selecoes_clientes;
          const keptFotos =
            d.fotos_em_lotes && existing && Array.isArray(existing.fotos) && existing.fotos.length > 0
              ? existing.fotos
              : d.fotos;
          return {
            ...d,
            fotos: keptFotos,
            selecoes_clientes: mergedSelecoes,
            ...(existing?._visiveisFromChunks ? { _visiveisFromChunks: existing._visiveisFromChunks } : {})
          };
        });
      });

      const turmaOrChunkedIds = Array.from(
        new Set([
          ...chunkedEventIdsToLoad,
          ...docs.filter((d) => d.modo_turma || d.tipo_galeria === 'turma').map((d) => d.id)
        ])
      );

      if (turmaOrChunkedIds.length > 0) {
        turmaOrChunkedIds.forEach((evtId) => {
          loadEventChunkedPhotosWithVisiveis(db, evtId)
            .then(({ photos: chunkPhotos, visiveisByClient }) => {
              setEventos((prev) =>
                prev.map((e) => {
                  if (e.id !== evtId) return e;
                  return {
                    ...e,
                    fotos: e.fotos_em_lotes ? chunkPhotos : e.fotos,
                    selecoes_clientes: mergeVisiveisIntoSelecoes(e.selecoes_clientes, visiveisByClient),
                    _visiveisFromChunks: visiveisByClient
                  };
                })
              );
            })
            .catch((err) => console.error(`[FIREBASE] Erro ao carregar lotes da galeria ${evtId}:`, err));
        });
      }
    }, (error) => {
      console.error("[FIREBASE] Erro ao sincronizar eventos para o admin:", error);
    });

    const qLogs = query(
      collection(db, "activity_logs"),
      where("photographer_id", "==", uid),
      limit(300)
    );
    const unsubscribeLogs = onSnapshot(qLogs, (snapshot) => {
      const docs = [];
      snapshot.forEach((docSnap) => {
        docs.push({ id: docSnap.id, ...docSnap.data() });
      });
      docs.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
      setActivityLogs(docs);
    }, (error) => {
      console.error("[FIREBASE] Erro ao sincronizar histórico de atividades:", error);
    });

    return () => {
      unsubscribeClientes();
      unsubscribeEventos();
      unsubscribeLogs();
    };
  }, [db, isAdminAuthenticated, currentUser?.uid]);

  // Registra acesso do cliente à galeria (uma vez por sessão por galeria/cliente)
  useEffect(() => {
    if (activeTab !== 'magic-client' || !magicEvent || !magicClient) return;
    if (magicEvent.acesso_restrito && !authenticatedGalleries[magicEvent.id]) return;

    const sessionKey = `logged_access_${magicEvent.id}_${magicClient.id}`;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
      sessionStorage.setItem(sessionKey, String(Date.now()));
    } catch (e) {}

    recordActivity({
      type: ACTIVITY_TYPES.GALLERY_ACCESS,
      actorType: 'client',
      clientId: magicClient.id,
      clientName: magicClient.nome,
      clientEmail: magicClient.email,
      eventId: magicEvent.id,
      eventTitle: magicEvent.titulo,
      message: `${magicClient.nome} acessou a galeria ${magicEvent.titulo}`
    });
  }, [activeTab, magicEvent?.id, magicClient?.id, authenticatedGalleries]);

  // Sincroniza activeClient com sessionStorage de acordo com a galeria ativa
  useEffect(() => {
    if (selectedGalleryToken && magicEvent) {
      const savedClientId = sessionStorage.getItem(`active_client_${magicEvent.id}`);
      if (savedClientId && magicClient) {
        setActiveClient(magicClient);
        return;
      }
    }
    setActiveClient(null);
  }, [selectedGalleryToken, magicEvent, magicClient]);
  // Sincroniza dados da Galeria e Cliente ativos via Link Mágico (?gallery=token)
  useEffect(() => {
    if (!selectedGalleryToken || !db) {
      setMagicEvent(null);
      setMagicClient(null);
      return;
    }

    console.log(`[FIREBASE] Buscando galeria do link mágico: ${selectedGalleryToken}`);
    const q = query(collection(db, "eventos"), where("token", "==", selectedGalleryToken));
    
    const unsubscribeEvent = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        const docSnap = snapshot.docs[0];
        const data = docSnap.data();
        const normalizedPhotos = (data.fotos || []).map((p, idx) => normalizePhotoItem(p, idx));
        const eventObj = { id: docSnap.id, ...data, fotos: normalizedPhotos };

        if (data.fotos_em_lotes) {
          setMagicEvent((prev) => {
            const keptFotos =
              prev && prev.id === docSnap.id && Array.isArray(prev.fotos) && prev.fotos.length > 0
                ? prev.fotos
                : eventObj.fotos;
            const mergedSelecoes =
              prev && prev.id === docSnap.id && prev._visiveisFromChunks
                ? mergeVisiveisIntoSelecoes(eventObj.selecoes_clientes, prev._visiveisFromChunks)
                : eventObj.selecoes_clientes;
            return {
              ...eventObj,
              fotos: keptFotos,
              selecoes_clientes: mergedSelecoes,
              ...(prev?._visiveisFromChunks ? { _visiveisFromChunks: prev._visiveisFromChunks } : {})
            };
          });
          loadEventChunkedPhotosWithVisiveis(db, docSnap.id)
            .then(({ photos: chunkPhotos, visiveisByClient }) => {
              setMagicEvent((prev) => {
                if (!prev || prev.id !== docSnap.id) return prev;
                return {
                  ...prev,
                  fotos: prev.fotos_em_lotes ? chunkPhotos : prev.fotos,
                  selecoes_clientes: mergeVisiveisIntoSelecoes(prev.selecoes_clientes, visiveisByClient),
                  _visiveisFromChunks: visiveisByClient
                };
              });
            })
            .catch((err) => console.error("[FIREBASE] Erro ao carregar lotes da galeria mágica:", err));
        } else {
          setMagicEvent(eventObj);
        }
      } else {
        setMagicEvent(null);
      }
    }, (error) => {
      console.error("[FIREBASE] Erro ao sincronizar galeria mágica:", error);
    });

    return () => unsubscribeEvent();
  }, [selectedGalleryToken, db]);

  // Sincroniza o cliente da galeria ativa caso ele já tenha se identificado anteriormente ou venha via URL (?c=id)
  useEffect(() => {
    if (!magicEvent || !db) {
      setMagicClient(null);
      return;
    }

    const clientIdsSet = new Set(magicEvent.clientes_permitidos || []);
    if (magicEvent.id_cliente) {
      clientIdsSet.add(magicEvent.id_cliente);
    }
    const hasMultipleClients = clientIdsSet.size > 1;

    let targetClientId = null;

    // 1. Se veio parâmetro de cliente na URL (?c=ID ou ?cliente=ID) e é permitido para esta galeria
    if (selectedGalleryClientParam && clientIdsSet.has(selectedGalleryClientParam)) {
      targetClientId = selectedGalleryClientParam;
      sessionStorage.setItem(`active_client_${magicEvent.id}`, targetClientId);
    }

    // 2. Se não veio na URL, tenta recuperar da sessão ativa salva no navegador
    if (!targetClientId) {
      const savedClientId = sessionStorage.getItem(`active_client_${magicEvent.id}`);
      const allowAutoRegister = magicEvent.permitir_auto_cadastro !== false;
      targetClientId = savedClientId || ((hasMultipleClients || allowAutoRegister) ? null : magicEvent.id_cliente);
    }

    if (!targetClientId) {
      setMagicClient(null);
      return;
    }

    console.log(`[FIREBASE] Buscando dados do cliente da galeria: ${targetClientId}`);
    const unsubscribeClient = onSnapshot(doc(db, "clientes", targetClientId), (docSnap) => {
      if (docSnap.exists()) {
        const clientData = { id: docSnap.id, ...docSnap.data() };
        setMagicClient(clientData);
        // Se a galeria NÃO for restrita por senha, autentica o acesso imediatamente
        if (!magicEvent.acesso_restrito) {
          setAuthenticatedGalleries((prev) => ({ ...prev, [magicEvent.id]: true }));
        }
      } else {
        // Evita expulsar cliente recém-cadastrado (autocadastro) enquanto o setDoc ainda propaga no Firestore
        setMagicClient((prev) => (prev && prev.id === targetClientId ? prev : null));
      }
    }, (error) => {
      console.error("[FIREBASE] Erro ao carregar cliente da galeria:", error);
    });

    return () => unsubscribeClient();
  }, [
    magicEvent?.id,
    magicEvent?.id_cliente,
    magicEvent?.permitir_auto_cadastro,
    magicEvent?.acesso_restrito,
    (magicEvent?.clientes_permitidos || []).length,
    selectedGalleryClientParam,
    db
  ]);

  // Controla contagem de visualizações do evento para estimativa de banda de tráfego
  useEffect(() => {
    if (activeTab === 'magic-client' && selectedGalleryToken && magicEvent) {
      // Se acesso for restrito, conta apenas quando estiver autenticado
      const isAuth = !magicEvent.acesso_restrito || authenticatedGalleries[magicEvent.id];
      if (isAuth) {
        const viewedSessionKey = `viewed_${magicEvent.id}`;
        if (!sessionStorage.getItem(viewedSessionKey)) {
          sessionStorage.setItem(viewedSessionKey, 'true');
          if (db) {
            const todayStr = new Date().toISOString().split('T')[0];
            const currentViews = magicEvent.views || 0;
            let currentViewsDiarias = magicEvent.views_diarias || 0;
            if (magicEvent.ultima_visualizacao_data !== todayStr) {
              currentViewsDiarias = 0;
            }
            updateDoc(doc(db, "eventos", magicEvent.id), { 
              views: currentViews + 1,
              views_diarias: currentViewsDiarias + 1,
              ultima_visualizacao_data: todayStr
            })
              .then(() => console.log("[FIREBASE] Visualização diária incrementada:", magicEvent.id))
              .catch(err => console.error("[FIREBASE] Erro ao incrementar views:", err));
          }
        }
      }
    }
  }, [activeTab, selectedGalleryToken, authenticatedGalleries, magicEvent, db]);

  // Helper para normalizar telefone (apenas dígitos, removendo DDI 55 para comparação consistente)
  const normalizePhoneDigits = (phone = '') => {
    const digits = String(phone || '').replace(/\D/g, '');
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
      return digits.slice(2);
    }
    return digits;
  };

  // Função auxiliar para verificar cliente existente por e-mail (case-insensitive) ou telefone
  const handleCheckClientEmail = async (email, phone = '') => {
    const normEmail = String(email || '').trim().toLowerCase();
    const normPhone = normalizePhoneDigits(phone);

    // 1. Tenta primeiro no estado local se já estiver carregado
    if (clientes && clientes.length > 0) {
      const localMatch = clientes.find((c) => {
        const cEmail = String(c.email || '').trim().toLowerCase();
        const cPhone = normalizePhoneDigits(c.telefone);
        if (normEmail && cEmail && cEmail === normEmail) return true;
        if (normPhone.length >= 10 && cPhone.length >= 10 && cPhone === normPhone) return true;
        return false;
      });
      if (localMatch) return localMatch;
    }

    if (!db) return null;
    try {
      // 2. Busca direta por e-mail exato normalizado (mais rápida)
      if (normEmail) {
        console.log(`[FIREBASE] Verificando e-mail do cliente: ${normEmail}`);
        const q = query(collection(db, "clientes"), where("email", "==", normEmail));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const docSnap = snap.docs[0];
          return { id: docSnap.id, ...docSnap.data() };
        }
      }

      // 3. Fallback case-insensitive + checagem por telefone (evita duplicados antigos com maiúsculas ou outro e-mail)
      if (normEmail || normPhone.length >= 10) {
        const allSnap = await getDocs(collection(db, "clientes"));
        let found = null;
        allSnap.forEach((docSnap) => {
          if (found) return;
          const data = docSnap.data() || {};
          const cEmail = String(data.email || '').trim().toLowerCase();
          const cPhone = normalizePhoneDigits(data.telefone);
          if ((normEmail && cEmail && cEmail === normEmail) || (normPhone.length >= 10 && cPhone.length >= 10 && cPhone === normPhone)) {
            found = { id: docSnap.id, ...data };
          }
        });
        if (found) return found;
      }
    } catch (err) {
      console.error("[FIREBASE] Erro ao buscar cliente existente:", err);
    }
    return null;
  };

  // Handlers para Clientes (Retorna o cliente recém criado ou reaproveita existente se já cadastrado)
  const handleAddCliente = (newClientData) => {
    const normEmail = (newClientData.email || '').trim().toLowerCase();
    const normPhone = normalizePhoneDigits(newClientData.telefone);

    // Se for cadastro novo (sem id explícito), evita duplicar cliente já existente por e-mail ou telefone
    if (!newClientData.id && (normEmail || normPhone.length >= 10)) {
      const existing = (clientes || []).find((c) => {
        const cEmail = (c.email || '').trim().toLowerCase();
        const cPhone = normalizePhoneDigits(c.telefone);
        if (normEmail && cEmail && cEmail === normEmail) return true;
        if (normPhone.length >= 10 && cPhone.length >= 10 && cPhone === normPhone) return true;
        return false;
      });
      if (existing) {
        const mergedExisting = {
          ...existing,
          nome: existing.nome || (newClientData.nome || '').trim(),
          email: existing.email ? existing.email.trim().toLowerCase() : normEmail,
          telefone: existing.telefone || (newClientData.telefone || '').trim(),
          telefone_normalizado: normalizePhoneDigits(existing.telefone || newClientData.telefone)
        };
        if (db) {
          setDoc(doc(db, "clientes", mergedExisting.id), mergedExisting, { merge: true })
            .catch(err => console.error("[FIREBASE] Erro ao atualizar cliente existente:", err));
        }
        console.log("[ADMIN] Cliente já existente reaproveitado (evitou duplicado):", mergedExisting.id);
        return mergedExisting;
      }
    }

    const newClient = {
      id: newClientData.id || `cli_${Date.now()}`,
      photographer_id: newClientData.photographer_id || currentUser?.uid || magicEvent?.photographer_id || null,
      origem: newClientData.origem || 'admin',
      createdAt: newClientData.createdAt || new Date().toISOString(),
      ...newClientData,
      email: normEmail,
      telefone_normalizado: normPhone
    };
    
    if (db) {
      setDoc(doc(db, "clientes", newClient.id), newClient)
        .then(() => console.log("[FIREBASE] Cliente salvo:", newClient.id))
        .catch(err => console.error("[FIREBASE] Erro ao salvar cliente:", err));
    }
    
    setClientes((prev) => {
      const exists = prev.some((c) => c.id === newClient.id);
      if (exists) {
        return prev.map((c) => (c.id === newClient.id ? newClient : c));
      }
      return [...prev, newClient];
    });
    
    console.log("[ADMIN] Cadastro de cliente processado:", newClient);
    return newClient;
  };

  // Excluir cliente
  const handleDeleteCliente = (clientId) => {
    if (!clientId) return;
    if (db) {
      deleteDoc(doc(db, "clientes", clientId))
        .then(() => console.log("[FIREBASE] Cliente excluído:", clientId))
        .catch(err => console.error("[FIREBASE] Erro ao excluir cliente:", err));
    }
    setClientes((prev) => prev.filter((c) => c.id !== clientId));
  };

  // Mesclar grupos de clientes duplicados preservando todas as seleções, comentários e pagamentos
  const handleMergeDuplicateClients = async (duplicateGroups = []) => {
    if (!Array.isArray(duplicateGroups) || duplicateGroups.length === 0) {
      return { mergedGroups: 0, removedClients: 0 };
    }

    let removedClients = 0;

    for (const group of duplicateGroups) {
      if (!group || !group.primary || !Array.isArray(group.duplicates) || group.duplicates.length === 0) continue;

      const primary = group.primary;
      const dupList = group.duplicates;
      const dupIds = dupList.map((d) => d.id);

      // 1. Consolida os melhores dados cadastrais no cliente principal
      const bestEmail =
        (primary.email || '').trim().toLowerCase() ||
        dupList.map((d) => (d.email || '').trim().toLowerCase()).find(Boolean) ||
        '';
      const bestPhone =
        (primary.telefone || '').trim() ||
        dupList.map((d) => (d.telefone || '').trim()).find(Boolean) ||
        '';
      const bestPass =
        (primary.senha || '').trim() ||
        dupList.map((d) => (d.senha || '').trim()).find(Boolean) ||
        '';

      const mergedPrimary = {
        ...primary,
        email: bestEmail,
        telefone: bestPhone,
        telefone_normalizado: normalizePhoneDigits(bestPhone),
        ...(bestPass ? { senha: bestPass } : {})
      };

      if (db) {
        await setDoc(doc(db, "clientes", primary.id), mergedPrimary, { merge: true });
      }

      // 2. Atualiza todos os eventos que referenciam algum dos IDs duplicados
      for (const evt of eventos) {
        const permitted = Array.isArray(evt.clientes_permitidos) ? evt.clientes_permitidos : [];
        const sc = evt.selecoes_clientes || {};
        const hasDupInPermitted = dupIds.some((id) => permitted.includes(id));
        const hasDupInSelections = dupIds.some((id) => !!sc[id]);
        const isPrimaryOwnerDup = dupIds.includes(evt.id_cliente);

        if (!hasDupInPermitted && !hasDupInSelections && !isPrimaryOwnerDup) continue;

        // Mescla seleções de primary + todos os duplicados nesta galeria
        const allIdsInGroup = [primary.id, ...dupIds];
        const selectionsToMerge = allIdsInGroup.map((id) => sc[id]).filter(Boolean);

        const mergedFotos = Array.from(
          new Set(selectionsToMerge.flatMap((s) => s.fotos_selecionadas || []))
        );
        const mergedTravadas = Array.from(
          new Set(selectionsToMerge.flatMap((s) => s.fotos_travadas || []))
        );
        const mergedTalvez = Array.from(
          new Set(selectionsToMerge.flatMap((s) => s.fotos_talvez || []))
        );
        const mergedComments = Object.assign(
          {},
          ...selectionsToMerge.map((s) => s.comentarios_fotos || {})
        );
        const anyFinalized = selectionsToMerge.some((s) => s.status === 'finalizada');
        const anyPaid = selectionsToMerge.some((s) => !!s.pagamento_extras_confirmado);
        const anyDownloaded = selectionsToMerge.some((s) => !!s.download_realizado);
        const totalDownloadVezes = selectionsToMerge.reduce((sum, s) => sum + (Number(s.download_vezes) || (s.download_realizado ? 1 : 0)), 0);
        const totalDownloadFotos = selectionsToMerge.reduce((sum, s) => sum + (Number(s.download_fotos_count) || 0), 0);
        const latestDownloadAt = selectionsToMerge
          .map((s) => s.ultimo_download_em)
          .filter(Boolean)
          .sort()
          .pop() || null;
        const mergedVisiveis = Array.from(
          new Set(selectionsToMerge.flatMap((s) => s.fotos_visiveis || []))
        );
        const firstRefFace = selectionsToMerge.map((s) => s.foto_referencia_url).find(Boolean) || null;
        const firstPixTx = selectionsToMerge.map((s) => s.transacao_pix).find(Boolean) || null;
        const firstDateFin = selectionsToMerge.map((s) => s.data_finalizacao).find(Boolean) || null;
        const customLimit = selectionsToMerge
          .map((s) => s.limite_fotos)
          .find((v) => v !== undefined && v !== null);
        const customExtras = selectionsToMerge
          .map((s) => s.permitir_extras)
          .find((v) => v !== undefined && v !== null);

        const mergedSelection = {
          fotos_selecionadas: mergedFotos,
          fotos_travadas: mergedTravadas,
          ...(mergedTalvez.length > 0 ? { fotos_talvez: mergedTalvez } : {}),
          ...(Object.keys(mergedComments).length > 0 ? { comentarios_fotos: mergedComments } : {}),
          ...(mergedVisiveis.length > 0 ? { fotos_visiveis: mergedVisiveis } : {}),
          ...(firstRefFace ? { foto_referencia_url: firstRefFace } : {}),
          status: anyFinalized ? 'finalizada' : (mergedFotos.length > 0 ? 'em_progresso' : 'em_progresso'),
          data_finalizacao: firstDateFin,
          ...(anyPaid ? { pagamento_extras_confirmado: true } : {}),
          ...(anyDownloaded ? {
            download_realizado: true,
            download_vezes: totalDownloadVezes || 1,
            download_fotos_count: totalDownloadFotos,
            ...(latestDownloadAt ? { ultimo_download_em: latestDownloadAt } : {})
          } : {}),
          ...(firstPixTx ? { transacao_pix: firstPixTx } : {}),
          ...(customLimit !== undefined ? { limite_fotos: customLimit } : {}),
          ...(customExtras !== undefined ? { permitir_extras: customExtras } : {})
        };

        const cleanedPermitted = Array.from(
          new Set([
            ...permitted.filter((id) => !dupIds.includes(id)),
            primary.id
          ])
        );

        const eventUpdate = {
          clientes_permitidos: cleanedPermitted,
          ...(isPrimaryOwnerDup ? { id_cliente: primary.id } : {})
        };

        if (selectionsToMerge.length > 0) {
          eventUpdate[`selecoes_clientes.${primary.id}`] = mergedSelection;
        }
        dupIds.forEach((dupId) => {
          if (sc[dupId]) {
            eventUpdate[`selecoes_clientes.${dupId}`] = deleteField();
          }
        });

        if (db) {
          await updateDoc(doc(db, "eventos", evt.id), eventUpdate);
        }
      }

      // 3. Remove os documentos duplicados da coleção `clientes`
      for (const dupId of dupIds) {
        if (db) {
          await deleteDoc(doc(db, "clientes", dupId));
        }
        removedClients += 1;
      }
    }

    return { mergedGroups: duplicateGroups.length, removedClients };
  };

  // Handlers para Eventos/Galerias
  const handleAddEvento = (newEventData, clientObj = null) => {
    const activeCount = (eventos || []).filter((e) => e.status !== 'finalizada').length;
    if (effectivePlan?.maxActiveGalleries && activeCount >= effectivePlan.maxActiveGalleries) {
      alert(
        `Seu plano ${effectivePlan.name} permite até ${effectivePlan.maxActiveGalleries} galerias ativas simultâneas. Finalize uma galeria existente ou faça upgrade do seu plano.`
      );
      return;
    }

    if (newEventData.modo_turma && !effectivePlan?.features?.turmaMode) {
      alert('O Modo Turma / Formatura está disponível no plano Studio. Faça upgrade para ativar este recurso.');
      return;
    }

    const slug = newEventData.titulo
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // remove acentos
      .replace(/[^a-z0-9\s-]/g, '') // remove caracteres especiais
      .replace(/\s+/g, '-') // substitui espaços por hifens
      .replace(/-+/g, '-'); // colapsa hifens repetidos

    const defaultWatermark =
      photographerProfile?.watermark_text ||
      photographerProfile?.studio_name?.toUpperCase() ||
      'FOTO SELEÇÃO';

    const newEvent = {
      id: `evt_${Date.now()}`,
      photographer_id: currentUser?.uid || null,
      status: 'ativa',
      token: `${slug}-${Math.floor(1000 + Math.random() * 9000)}`, // token único de URL
      marca_dagua_texto: defaultWatermark,
      fotos: [],
      fotos_em_lotes: true,
      fotos_count: 0,
      fotos_lotes_count: 0,
      createdAt: new Date().toISOString(),
      ...newEventData
    };
    
    if (db) {
      setDoc(doc(db, "eventos", newEvent.id), newEvent)
        .then(() => console.log("[FIREBASE] Evento salvo:", newEvent.id))
        .catch(err => console.error("[FIREBASE] Erro ao salvar evento:", err));
    } else {
      setEventos((prev) => [newEvent, ...prev]);
    }
    console.log("[ADMIN] Nova galeria de evento criada:", newEvent);

    // Enviar e-mail de credenciais ao cliente
    const client = clientObj || clientes.find((c) => c.id === newEvent.id_cliente);

    recordActivity({
      type: ACTIVITY_TYPES.GALLERY_CREATED,
      actorType: 'admin',
      clientId: client?.id || null,
      clientName: client?.nome || null,
      clientEmail: client?.email || null,
      eventId: newEvent.id,
      eventTitle: newEvent.titulo,
      message: `Nova galeria criada: ${newEvent.titulo}`,
      details: client ? `Cliente vinculado: ${client.nome}` : 'Sem cliente vinculado inicialmente'
    });
    if (client && effectivePlan?.features?.emailNotifications) {
      sendClientCredentialsEmail({
        email: client.email,
        name: client.nome,
        galleryTitle: newEvent.titulo,
        galleryToken: newEvent.token,
        password: client.senha
      }).then((res) => {
        if (res.success) {
          console.log(`[EMAIL] E-mail de credenciais enviado com sucesso para ${client.email}`);
        } else {
          console.error(`[EMAIL] Falha ao enviar e-mail de credenciais: ${res.error}`);
        }
      });
    }
  };

  const handleUpdateEvento = (eventId, updatedEventData) => {
    const payloadWithTimestamp = {
      ...updatedEventData,
      updatedAt: new Date().toISOString()
    };
    if (db) {
      updateDoc(doc(db, "eventos", eventId), payloadWithTimestamp)
        .then(() => console.log("[FIREBASE] Evento atualizado com sucesso:", eventId))
        .catch(err => console.error("[FIREBASE] Erro ao atualizar evento no Firebase:", err));
    } else {
      setEventos((prev) =>
        prev.map((evt) => (evt.id === eventId ? { ...evt, ...payloadWithTimestamp } : evt))
      );
    }
    console.log("[ADMIN] Galeria de evento atualizada:", eventId, payloadWithTimestamp);
  };

  // Vincular upload de fotos ao evento selecionado no painel
  const handleUploadSuccess = (uploadedFileData) => {
    console.log(`[UPLOAD] Vinculando foto enviada (${uploadedFileData.name}) ao evento: ${activeEventId}`);
    
    const targetEvent = eventos.find(e => e.id === activeEventId);
    if (!targetEvent) return;

    if (!uploadedFileData.forceDuplicate) {
      const normalizedNewName = (uploadedFileData.name || '').trim().toLowerCase();
      const normalizedNewCat = (uploadedFileData.cena || '').trim().toLowerCase();
      const isAlreadyInGallery = (targetEvent.fotos || []).some((p) => {
        // Se ambas têm hash SHA-256, decide exclusivamente pelo conteúdo real do arquivo (permite fotos diferentes de outros dias com mesmo nome!)
        if (uploadedFileData.hash && p.hash) {
          return p.hash === uploadedFileData.hash;
        }
        // Fallback apenas para fotos antigas sem hash: só bloqueia se for mesmo nome NA MESMA categoria
        if (
          normalizedNewName &&
          (p.name || '').trim().toLowerCase() === normalizedNewName &&
          (p.cena || '').trim().toLowerCase() === normalizedNewCat
        ) {
          return true;
        }
        return false;
      });
      if (isAlreadyInGallery) {
        console.warn(`[UPLOAD] Foto duplicada ignorada ao salvar na galeria: ${uploadedFileData.name}`);
        return;
      }
    }

    const newPhoto = {
      id: uploadedFileData.id,
      name: uploadedFileData.name,
      url_storage: uploadedFileData.url,
      ...(uploadedFileData.thumbUrl ? { url_thumb: uploadedFileData.thumbUrl } : {}),
      ...(uploadedFileData.storagePath ? { storagePath: uploadedFileData.storagePath } : {}),
      ...(uploadedFileData.thumbStoragePath ? { thumbStoragePath: uploadedFileData.thumbStoragePath } : {}),
      size: uploadedFileData.size || 150 * 1024, // 150KB default fallback
      ...(uploadedFileData.originalSize ? { originalSize: uploadedFileData.originalSize } : {}),
      ...(uploadedFileData.hash ? { hash: uploadedFileData.hash } : {}),
      selecionada: false,
      cena: uploadedFileData.cena || '',
      destaque: !!uploadedFileData.destaque
    };

    // Debita 1 crédito do saldo do fotógrafo quando o envio consumiu crédito (modo Créditos ou Híbrido)
    if (uploadedFileData.consumedCredit && db && currentUser?.uid) {
      updateDoc(doc(db, 'photographers', currentUser.uid), {
        photo_credits_balance: increment(-1),
        photo_credits_used: increment(1),
        updated_at: new Date().toISOString()
      }).catch((err) => console.error('[CREDITS] Erro ao debitar crédito de foto:', err));
    }

    if (db) {
      if (targetEvent.fotos_em_lotes) {
        const currentCount = (targetEvent.fotos || []).length;
        appendPhotoToChunkedEvent(db, activeEventId, newPhoto, currentCount)
          .then(() => console.log("[FIREBASE] Foto salva em lote na subcoleção:", activeEventId))
          .catch(err => console.error("[FIREBASE] Erro ao salvar foto em lote:", err));
        setEventos((prevEventos) =>
          prevEventos.map((evt) =>
            evt.id === activeEventId
              ? { ...evt, fotos: [...(evt.fotos || []), newPhoto], fotos_count: currentCount + 1 }
              : evt
          )
        );
      } else {
        updateDoc(doc(db, "eventos", activeEventId), { fotos: arrayUnion(newPhoto) })
          .then(() => console.log("[FIREBASE] Foto vinculada ao evento via arrayUnion:", activeEventId))
          .catch(err => console.error("[FIREBASE] Erro ao vincular foto:", err));
      }
    } else {
      setEventos((prevEventos) =>
        prevEventos.map((evt) => {
          if (evt.id === activeEventId) {
            return {
              ...evt,
              fotos: [...(evt.fotos || []), newPhoto]
            };
          }
          return evt;
        })
      );
    }
  };

  // Toggles de seleção na galeria do cliente
  const handleToggleSelection = (eventId, photoId, isSelected, clientId) => {
    if (!clientId) return;
    let targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent && magicEvent && magicEvent.id === eventId) {
      targetEvent = magicEvent;
    }
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {
      fotos_selecionadas: [],
      status: 'em_progresso',
      data_finalizacao: null
    };

    let currentSelected = clientSelection.fotos_selecionadas || [];
    let updatedSelected = [];
    if (isSelected) {
      if (!currentSelected.includes(photoId)) {
        updatedSelected = [...currentSelected, photoId];
      } else {
        updatedSelected = currentSelected;
      }
    } else {
      // GUARD: Se a foto estiver travada, impede o cliente de desmarcar
      const lockedPhotos = clientSelection.fotos_travadas || [];
      if (lockedPhotos.includes(photoId)) {
        console.warn(`[SELECAO] Tentativa de desmarcar foto travada ignorada: ${photoId}`);
        return;
      }
      updatedSelected = currentSelected.filter(id => id !== photoId);
    }

    // Registra quando o cliente inicia a seleção (primeira foto selecionada)
    if (isSelected && currentSelected.length === 0 && updatedSelected.length === 1) {
      let clientObj = clientes.find((c) => c.id === clientId);
      if (!clientObj && magicClient && magicClient.id === clientId) {
        clientObj = magicClient;
      }
      recordActivity({
        type: ACTIVITY_TYPES.SELECTION_STARTED,
        actorType: 'client',
        clientId: clientId,
        clientName: clientObj?.nome || 'Cliente',
        clientEmail: clientObj?.email || null,
        eventId: targetEvent.id,
        eventTitle: targetEvent.titulo,
        message: `${clientObj?.nome || 'Cliente'} iniciou a seleção de fotos na galeria ${targetEvent.titulo}`
      });
    }

    const updatedClientSelection = {
      ...clientSelection,
      fotos_selecionadas: updatedSelected,
      status: clientSelection.status || 'em_progresso',
      data_finalizacao: clientSelection.data_finalizacao || null
    };

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.fotos_selecionadas`]: updatedSelected,
        [`selecoes_clientes.${clientId}.status`]: clientSelection.status || 'em_progresso'
      })
        .then(() => console.log("[FIREBASE] Seleção individual atualizada para o cliente:", clientId))
        .catch(err => console.error("[FIREBASE] Erro ao atualizar seleção:", err));
    } else {
      setEventos(prev => prev.map(e => {
        if (e.id === eventId) {
          return {
            ...e,
            selecoes_clientes: {
              ...(e.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        }
        return e;
      }));
      if (magicEvent && magicEvent.id === eventId) {
        setMagicEvent(prev => {
          if (!prev) return null;
          return {
            ...prev,
            selecoes_clientes: {
              ...(prev.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        });
      }
    }
  };

  // Alternar marcação "Talvez" (pré-seleção / triagem) de uma foto para um cliente
  const handleToggleMaybe = (eventId, photoId, isMaybe, clientId) => {
    if (!clientId) return;
    let targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent && magicEvent && magicEvent.id === eventId) {
      targetEvent = magicEvent;
    }
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {
      fotos_selecionadas: [],
      status: 'em_progresso',
      data_finalizacao: null
    };

    const currentMaybe = clientSelection.fotos_talvez || [];
    const updatedMaybe = isMaybe
      ? (currentMaybe.includes(photoId) ? currentMaybe : [...currentMaybe, photoId])
      : currentMaybe.filter(id => id !== photoId);

    const updatedClientSelection = {
      ...clientSelection,
      fotos_talvez: updatedMaybe
    };

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.fotos_talvez`]: updatedMaybe
      }).catch(err => console.error("[FIREBASE] Erro ao atualizar fotos Talvez:", err));
    } else {
      setEventos(prev => prev.map(e => e.id === eventId ? {
        ...e,
        selecoes_clientes: { ...(e.selecoes_clientes || {}), [clientId]: updatedClientSelection }
      } : e));
      if (magicEvent && magicEvent.id === eventId) {
        setMagicEvent(prev => prev ? {
          ...prev,
          selecoes_clientes: { ...(prev.selecoes_clientes || {}), [clientId]: updatedClientSelection }
        } : null);
      }
    }
  };

  // Salvar comentário / observação do cliente em uma foto específica
  const handleSavePhotoComment = (eventId, photoId, commentText, clientId) => {
    if (!clientId) return;
    let targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent && magicEvent && magicEvent.id === eventId) {
      targetEvent = magicEvent;
    }
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {
      fotos_selecionadas: [],
      status: 'em_progresso',
      data_finalizacao: null
    };

    const trimmed = String(commentText || '').trim().slice(0, 300);
    const updatedComments = { ...(clientSelection.comentarios_fotos || {}) };
    if (trimmed) {
      updatedComments[photoId] = trimmed;
    } else {
      delete updatedComments[photoId];
    }

    const updatedClientSelection = {
      ...clientSelection,
      comentarios_fotos: updatedComments
    };

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.comentarios_fotos`]: updatedComments
      }).catch(err => console.error("[FIREBASE] Erro ao salvar comentário da foto:", err));
    } else {
      setEventos(prev => prev.map(e => e.id === eventId ? {
        ...e,
        selecoes_clientes: { ...(e.selecoes_clientes || {}), [clientId]: updatedClientSelection }
      } : e));
      if (magicEvent && magicEvent.id === eventId) {
        setMagicEvent(prev => prev ? {
          ...prev,
          selecoes_clientes: { ...(prev.selecoes_clientes || {}), [clientId]: updatedClientSelection }
        } : null);
      }
    }
  };

  // Marcar / desmarcar foto para o Álbum (apenas dentro das fotos selecionadas após finalização)
  const handleToggleAlbumPhoto = (eventId, photoId, isInAlbum, clientId) => {
    if (!clientId || !eventId || !photoId) return;
    let targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent && magicEvent && magicEvent.id === eventId) {
      targetEvent = magicEvent;
    }
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {};
    const currentAlbum = Array.isArray(clientSelection.fotos_album) ? clientSelection.fotos_album : [];
    const updatedAlbum = isInAlbum
      ? (currentAlbum.includes(photoId) ? currentAlbum : [...currentAlbum, photoId])
      : currentAlbum.filter((id) => id !== photoId);

    const nextStatusAlbum = clientSelection.status_album === 'finalizada' ? 'finalizada' : 'em_progresso';

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.fotos_album`]: updatedAlbum,
        [`selecoes_clientes.${clientId}.status_album`]: nextStatusAlbum
      }).catch((err) => console.error("[FIREBASE] Erro ao atualizar fotos do álbum:", err));
    } else {
      const applyLocal = (e) => {
        if (e.id !== eventId) return e;
        return {
          ...e,
          selecoes_clientes: {
            ...(e.selecoes_clientes || {}),
            [clientId]: {
              ...(e.selecoes_clientes?.[clientId] || {}),
              fotos_album: updatedAlbum,
              status_album: nextStatusAlbum
            }
          }
        };
      };
      setEventos((prev) => prev.map(applyLocal));
      if (magicEvent && magicEvent.id === eventId) {
        setMagicEvent((prev) => (prev ? applyLocal(prev) : null));
      }
    }
  };

  // Finalizar escolha de fotos do Álbum
  const handleFinalizeAlbum = (eventId, clientId) => {
    if (!clientId || !eventId) return;
    let targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent && magicEvent && magicEvent.id === eventId) {
      targetEvent = magicEvent;
    }
    if (!targetEvent) return;

    const dateStr = new Date().toISOString();
    const clientSelection = (targetEvent.selecoes_clientes || {})[clientId] || {};
    const albumCount = (clientSelection.fotos_album || []).length;

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.status_album`]: 'finalizada',
        [`selecoes_clientes.${clientId}.data_finalizacao_album`]: dateStr
      }).catch((err) => console.error("[FIREBASE] Erro ao finalizar escolha do álbum:", err));
    } else {
      const applyLocal = (e) => {
        if (e.id !== eventId) return e;
        return {
          ...e,
          selecoes_clientes: {
            ...(e.selecoes_clientes || {}),
            [clientId]: {
              ...(e.selecoes_clientes?.[clientId] || {}),
              status_album: 'finalizada',
              data_finalizacao_album: dateStr
            }
          }
        };
      };
      setEventos((prev) => prev.map(applyLocal));
      if (magicEvent && magicEvent.id === eventId) {
        setMagicEvent((prev) => (prev ? applyLocal(prev) : null));
      }
    }

    let finalizedClient = clientes.find((c) => c.id === clientId);
    if (!finalizedClient && magicClient && magicClient.id === clientId) {
      finalizedClient = magicClient;
    }
    recordActivity({
      type: ACTIVITY_TYPES.GALLERY_FINALIZED,
      actorType: 'client',
      clientId,
      clientName: finalizedClient?.nome || 'Cliente',
      clientEmail: finalizedClient?.email || null,
      eventId: targetEvent.id,
      eventTitle: targetEvent.titulo,
      message: `${finalizedClient?.nome || 'Cliente'} finalizou a escolha do ÁLBUM na galeria ${targetEvent.titulo}`,
      details: `${albumCount} fotos escolhidas para o álbum`,
      meta: { albumCount }
    });
  };

  // Reabrir apenas a escolha de fotos do Álbum (Admin)
  const handleReopenAlbum = (eventId, clientId) => {
    if (!eventId || !clientId) return;
    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.status_album`]: 'em_progresso',
        [`selecoes_clientes.${clientId}.data_finalizacao_album`]: null
      }).catch((err) => console.error("[FIREBASE] Erro ao reabrir escolha do álbum:", err));
    } else {
      setEventos((prev) =>
        prev.map((e) => {
          if (e.id !== eventId) return e;
          return {
            ...e,
            selecoes_clientes: {
              ...(e.selecoes_clientes || {}),
              [clientId]: {
                ...(e.selecoes_clientes?.[clientId] || {}),
                status_album: 'em_progresso',
                data_finalizacao_album: null
              }
            }
          };
        })
      );
    }
  };

  // Registrar pagamento PIX aprovado para fotos extras do Álbum
  const handleAlbumPaymentSuccess = (eventId, clientId, paymentData) => {
    if (!eventId || !clientId) return;
    const evtObj = eventos.find((e) => e.id === eventId) || (magicEvent && magicEvent.id === eventId ? magicEvent : null);
    const cliObj = clientes.find((c) => c.id === clientId) || (magicClient && magicClient.id === clientId ? magicClient : null);
    const amountVal = Number(paymentData?.amount || 0);
    const amountStr = amountVal > 0 ? `R$ ${amountVal.toFixed(2).replace('.', ',')}` : '';

    recordActivity({
      type: ACTIVITY_TYPES.PAYMENT_PIX,
      actorType: 'client',
      clientId,
      clientName: cliObj?.nome || 'Cliente',
      clientEmail: cliObj?.email || null,
      eventId,
      eventTitle: evtObj?.titulo || null,
      message: `${cliObj?.nome || 'Cliente'} pagou fotos extras do ÁLBUM via PIX${amountStr ? ` (${amountStr})` : ''} na galeria ${evtObj?.titulo || ''}`,
      details: paymentData?.paymentId ? `PIX Álbum ID: ${paymentData.paymentId}` : 'Mercado Pago PIX Álbum aprovado',
      meta: { amount: amountVal, paymentId: paymentData?.paymentId || null, isAlbum: true }
    });

    const pixPayload = {
      paymentId: paymentData?.paymentId || null,
      amount: paymentData?.amount || null,
      dateApproved: paymentData?.dateApproved || new Date().toISOString(),
      metodo: 'pix_album'
    };

    const applyLocal = (e) => {
      if (e.id !== eventId) return e;
      const sc = { ...(e.selecoes_clientes || {}) };
      sc[clientId] = {
        ...(sc[clientId] || {}),
        pagamento_extras_album_confirmado: true,
        transacao_pix_album: pixPayload
      };
      return { ...e, selecoes_clientes: sc };
    };
    setEventos((prev) => prev.map(applyLocal));
    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) => (prev ? applyLocal(prev) : null));
    }

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.pagamento_extras_album_confirmado`]: true,
        [`selecoes_clientes.${clientId}.transacao_pix_album`]: pixPayload
      }).catch((err) => console.error("[FIREBASE] Erro ao salvar PIX do álbum:", err));
    }
  };

  // Finalizar evento / seleção
  const handleFinalizeEvent = (eventId, clientId) => {
    if (!clientId) return;
    let targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent && magicEvent && magicEvent.id === eventId) {
      targetEvent = magicEvent;
    }
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {
      fotos_selecionadas: [],
      status: 'em_progresso',
      data_finalizacao: null
    };
    const dateStr = new Date().toISOString();
    const shouldLock = targetEvent.travar_fotos_finalizadas !== false;
    const lockedPhotos = shouldLock
      ? [...(clientSelection.fotos_selecionadas || [])]
      : (clientSelection.fotos_travadas || []);

    const updatedClientSelection = {
      ...clientSelection,
      status: "finalizada",
      data_finalizacao: dateStr,
      fotos_travadas: lockedPhotos
    };

    if (db) {
      // Usa dot-notation para não sobrescrever pagamento_extras_confirmado / transacao_pix gravados em paralelo
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.status`]: "finalizada",
        [`selecoes_clientes.${clientId}.data_finalizacao`]: dateStr,
        [`selecoes_clientes.${clientId}.fotos_travadas`]: lockedPhotos
      })
        .then(() => {
          console.log("[FIREBASE] Seleção finalizada para o cliente:", clientId);
          let client = clientes.find((c) => c.id === clientId);
          if (!client && magicClient && magicClient.id === clientId) {
            client = magicClient;
          }
          if (client && targetEvent) {
            const selectedCount = updatedClientSelection.fotos_selecionadas.length;
            const totalCount = (targetEvent.fotos || []).length;

            sendSelectionFinalizedEmails({
              clientName: client.nome,
              clientEmail: client.email,
              galleryTitle: targetEvent.titulo,
              selectedCount: selectedCount,
              totalCount: totalCount
            }).then((res) => {
              console.log(`[EMAIL] Notificações de finalização enviadas para ${client.email}`);
            });

            notifyOfficialWhatsAppEvent({
              contato,
              eventType: 'selection_finalized',
              clientPhone: client.telefone,
              clientName: client.nome,
              galleryTitle: targetEvent.titulo,
              selectedCount,
            });
          }
        })
        .catch((err) => console.error("[FIREBASE] Erro ao finalizar seleção:", err));
    } else {
      setEventos(prev => prev.map(e => {
        if (e.id === eventId) {
          return {
            ...e,
            selecoes_clientes: {
              ...(e.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        }
        return e;
      }));
      if (magicEvent && magicEvent.id === eventId) {
        setMagicEvent(prev => {
          if (!prev) return null;
          return {
            ...prev,
            selecoes_clientes: {
              ...(prev.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        });
      }

      let client = clientes.find((c) => c.id === clientId);
      if (!client && magicClient && magicClient.id === clientId) {
        client = magicClient;
      }
      if (client && targetEvent) {
        const selectedCount = updatedClientSelection.fotos_selecionadas.length;
        const totalCount = (targetEvent.fotos || []).length;
        sendSelectionFinalizedEmails({
          clientName: client.nome,
          clientEmail: client.email,
          galleryTitle: targetEvent.titulo,
          selectedCount: selectedCount,
          totalCount: totalCount
        });

        notifyOfficialWhatsAppEvent({
          contato,
          eventType: 'selection_finalized',
          clientPhone: client.telefone,
          clientName: client.nome,
          galleryTitle: targetEvent.titulo,
          selectedCount,
        });
      }
    }
    console.log(`[EVENT] Seleção do cliente ${clientId} finalizada e travada.`);

    let finalizedClient = clientes.find((c) => c.id === clientId);
    if (!finalizedClient && magicClient && magicClient.id === clientId) {
      finalizedClient = magicClient;
    }
    const selCount = (updatedClientSelection.fotos_selecionadas || []).length;
    const effLimit = (updatedClientSelection.limite_fotos !== undefined && updatedClientSelection.limite_fotos !== null)
      ? updatedClientSelection.limite_fotos
      : targetEvent.limite_fotos;
    const extrasCount = (!targetEvent.selecao_livre && effLimit !== null && effLimit !== undefined)
      ? Math.max(0, selCount - effLimit)
      : 0;

    recordActivity({
      type: ACTIVITY_TYPES.GALLERY_FINALIZED,
      actorType: 'client',
      clientId: clientId,
      clientName: finalizedClient?.nome || 'Cliente',
      clientEmail: finalizedClient?.email || null,
      eventId: targetEvent.id,
      eventTitle: targetEvent.titulo,
      message: `${finalizedClient?.nome || 'Cliente'} finalizou a galeria ${targetEvent.titulo}`,
      details: extrasCount > 0
        ? `${selCount} fotos selecionadas (${extrasCount} extras)`
        : `${selCount} fotos selecionadas`,
      meta: { selectedCount: selCount, extrasCount }
    });
  };

  // Reabrir evento / seleção
  const handleReopenEvento = (eventId, clientId = null, lockPreviousPhotos = true) => {
    if (clientId) {
      const targetEvent = eventos.find(e => e.id === eventId);
      if (!targetEvent) return;

      const eventSelections = targetEvent.selecoes_clientes || {};
      const clientSelection = eventSelections[clientId] || {
        fotos_selecionadas: [],
        status: 'em_progresso',
        data_finalizacao: null
      };

      const lockedPhotos = lockPreviousPhotos
        ? (clientSelection.fotos_travadas && clientSelection.fotos_travadas.length > 0
            ? clientSelection.fotos_travadas
            : [...(clientSelection.fotos_selecionadas || [])])
        : [];

      const updatedClientSelection = {
        ...clientSelection,
        status: "em_progresso",
        data_finalizacao: null,
        fotos_travadas: lockedPhotos
      };

      if (db) {
        updateDoc(doc(db, "eventos", eventId), {
          [`selecoes_clientes.${clientId}`]: updatedClientSelection
        })
          .then(() => console.log("[FIREBASE] Seleção reaberta para cliente:", clientId, "Fotos travadas:", lockedPhotos.length))
          .catch(err => console.error("[FIREBASE] Erro ao reabrir seleção:", err));
      } else {
        setEventos(prev => prev.map(e => {
          if (e.id === eventId) {
            return {
              ...e,
              selecoes_clientes: {
                ...(e.selecoes_clientes || {}),
                [clientId]: updatedClientSelection
              }
            };
          }
          return e;
        }));
      }

      const reopenedClient = clientes.find((c) => c.id === clientId);
      recordActivity({
        type: ACTIVITY_TYPES.GALLERY_REOPENED,
        actorType: 'admin',
        clientId: clientId,
        clientName: reopenedClient?.nome || null,
        clientEmail: reopenedClient?.email || null,
        eventId: targetEvent.id,
        eventTitle: targetEvent.titulo,
        message: `Seleção de ${reopenedClient?.nome || 'Cliente'} reaberta na galeria ${targetEvent.titulo} (${lockedPhotos.length} fotos travadas)`
      });
    } else {
      if (db) {
        updateDoc(doc(db, "eventos", eventId), { status: "ativa" })
          .then(() => console.log("[FIREBASE] Evento reaberto globalmente:", eventId))
          .catch(err => console.error("[FIREBASE] Erro ao reabrir evento:", err));
      } else {
        setEventos((prev) =>
          prev.map(evt => evt.id === eventId ? { ...evt, status: 'ativa' } : evt)
        );
      }

      const targetEvent = eventos.find(e => e.id === eventId);
      recordActivity({
        type: ACTIVITY_TYPES.GALLERY_REOPENED,
        actorType: 'admin',
        eventId: eventId,
        eventTitle: targetEvent?.titulo || null,
        message: `Galeria ${targetEvent?.titulo || ''} reaberta pelo fotógrafo`
      });
    }
  };

  // Travar ou destravar diretamente as fotos selecionadas de um cliente
  const handleToggleClientLockedPhotos = (eventId, clientId, shouldLock) => {
    if (!eventId || !clientId) return;
    let targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent && magicEvent && magicEvent.id === eventId) {
      targetEvent = magicEvent;
    }
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {
      fotos_selecionadas: [],
      status: 'em_progresso',
      data_finalizacao: null
    };

    const lockedPhotos = shouldLock ? [...(clientSelection.fotos_selecionadas || [])] : [];

    const updatedClientSelection = {
      ...clientSelection,
      fotos_travadas: lockedPhotos
    };

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}`]: updatedClientSelection
      })
        .then(() => console.log(`[FIREBASE] Fotos ${shouldLock ? 'travadas' : 'destravadas'} para cliente:`, clientId))
        .catch(err => console.error("[FIREBASE] Erro ao alterar trava de fotos:", err));
    } else {
      setEventos(prev => prev.map(e => {
        if (e.id === eventId) {
          return {
            ...e,
            selecoes_clientes: {
              ...(e.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        }
        return e;
      }));
      if (magicEvent && magicEvent.id === eventId) {
        setMagicEvent(prev => {
          if (!prev) return null;
          return {
            ...prev,
            selecoes_clientes: {
              ...(prev.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        });
      }
    }
  };

  // Vincular cliente à lista de clientes_permitidos do evento
  const handleAssociateClientToEvent = (eventId, clientId) => {
    if (!eventId || !clientId) return;

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        clientes_permitidos: arrayUnion(clientId)
      })
        .then(() => console.log("[FIREBASE] Cliente associado ao evento com arrayUnion:", clientId))
        .catch(err => console.error("[FIREBASE] Erro ao associar cliente ao evento:", err));
    }

    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent(prev => {
        if (!prev) return null;
        const currentPermitted = prev.clientes_permitidos || [];
        if (!currentPermitted.includes(clientId)) {
          return { ...prev, clientes_permitidos: [...currentPermitted, clientId] };
        }
        return prev;
      });
    }

    setEventos(prev => prev.map(e => {
      if (e.id === eventId) {
        const currentPermitted = e.clientes_permitidos || [];
        if (!currentPermitted.includes(clientId)) {
          return { ...e, clientes_permitidos: [...currentPermitted, clientId] };
        }
      }
      return e;
    }));
  };

  // Importação em lote de pais/alunos vindos do Formatura Pro (cria/reaproveita sem duplicar e vincula à turma)
  const handleBatchImportFormaturaClients = async (eventId, studentsList = [], options = {}) => {
    if (!Array.isArray(studentsList) || studentsList.length === 0) {
      return { createdCount: 0, reusedCount: 0, linkedCount: 0, clientIds: [] };
    }
    const { updateExistingName = true } = options || {};

    const normName = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');

    const phoneKeys = (val) => {
      let d = normalizePhoneDigits(val);
      if ((d.length === 13 || d.length === 12) && d.startsWith('55')) d = d.slice(2);
      const keys = [];
      if (d.length >= 10) {
        keys.push(d);
        if (d.length === 11 && d[2] === '9') keys.push(d.slice(0, 2) + d.slice(3));
        else if (d.length === 10) keys.push(d.slice(0, 2) + '9' + d.slice(2));
      }
      return keys;
    };

    const workingClients = [...(clientes || [])];
    const upsertedClients = [];
    const targetClientIds = [];
    const limitByClientId = {};
    let createdCount = 0;
    let reusedCount = 0;

    const baseTs = Date.now();

    for (let idx = 0; idx < studentsList.length; idx += 1) {
      const item = studentsList[idx];
      const normEmail = String(item.email || '').trim().toLowerCase();
      const normPhone = normalizePhoneDigits(item.telefone);
      const itemPhoneKeys = phoneKeys(item.telefone);
      const itemNormName = normName(item.nome);
      const itemAlunoNormName = normName(item.aluno_nome);
      const itemRespNormName = normName(item.responsavel_nome);

      const existing = workingClients.find((c) => {
        if (item.formatura_aluno_id && c.formatura_aluno_id === item.formatura_aluno_id) return true;

        // Se o cliente já tem outro aluno_nome diferente (caso de irmãos com mesmo WhatsApp), NÃO mescla!
        const cNormAluno = normName(c.aluno_nome);
        const isDifferentSibling =
          Boolean(itemAlunoNormName) &&
          Boolean(cNormAluno) &&
          cNormAluno !== itemAlunoNormName &&
          !cNormAluno.includes(itemAlunoNormName) &&
          !itemAlunoNormName.includes(cNormAluno);
        if (isDifferentSibling) return false;

        const cEmail = String(c.email || '').trim().toLowerCase();
        if (normEmail && cEmail && cEmail === normEmail) return true;
        if (itemPhoneKeys.length > 0) {
          const cKeys = phoneKeys(c.telefone || c.telefone_normalizado);
          if (cKeys.some((ck) => itemPhoneKeys.includes(ck))) return true;
        }
        const cNormName = normName(c.nome);
        const cNormResp = normName(c.responsavel_nome);
        if (itemRespNormName && (cNormName === itemRespNormName || cNormResp === itemRespNormName)) return true;
        if (itemNormName && cNormName === itemNormName) return true;
        if (itemAlunoNormName && (cNormName === itemAlunoNormName || cNormAluno === itemAlunoNormName)) return true;
        return false;
      });

      if (existing) {
        const incomingAluno = String(item.aluno_nome || '').trim();
        const incomingResp = String(item.responsavel_nome || '').trim();
        const prevAluno = String(existing.aluno_nome || '').trim();
        let mergedAluno = prevAluno || incomingAluno;
        if (
          prevAluno &&
          incomingAluno &&
          !normName(prevAluno).includes(normName(incomingAluno))
        ) {
          mergedAluno = `${prevAluno} / ${incomingAluno}`;
        }
        const mergedResp = incomingResp || String(existing.responsavel_nome || '').trim();
        const desiredName = String(item.nome || '').trim();
        const merged = {
          ...existing,
          nome: updateExistingName && desiredName ? desiredName : (existing.nome || desiredName),
          email: existing.email ? existing.email.trim().toLowerCase() : normEmail,
          telefone: existing.telefone || String(item.telefone || '').trim(),
          telefone_normalizado: normalizePhoneDigits(existing.telefone || item.telefone),
          aluno_nome: mergedAluno,
          responsavel_nome: mergedResp,
          formatura_aluno_id: existing.formatura_aluno_id || item.formatura_aluno_id || '',
          formatura_turma_id: item.formatura_turma_id || existing.formatura_turma_id || '',
          formatura_turma_nome: item.formatura_turma_nome || existing.formatura_turma_nome || ''
        };
        const existingIdx = workingClients.findIndex((c) => c.id === existing.id);
        if (existingIdx >= 0) workingClients[existingIdx] = merged;
        upsertedClients.push(merged);
        targetClientIds.push(merged.id);
        reusedCount += 1;
        if (item.limite_fotos !== null && item.limite_fotos !== undefined) {
          limitByClientId[merged.id] = Number(item.limite_fotos);
        }
      } else {
        const uniqueId = `cli_${baseTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
        const newClient = {
          id: uniqueId,
          nome: String(item.nome || '').trim() || 'Aluno Formatura',
          email: normEmail,
          telefone: String(item.telefone || '').trim(),
          telefone_normalizado: normPhone,
          senha: '',
          origem: 'formatura_pro',
          aluno_nome: String(item.aluno_nome || '').trim(),
          responsavel_nome: String(item.responsavel_nome || '').trim(),
          formatura_aluno_id: item.formatura_aluno_id || '',
          formatura_turma_id: item.formatura_turma_id || '',
          formatura_turma_nome: item.formatura_turma_nome || '',
          tem_contrato_formatura: Boolean(item.tem_contrato_formatura),
          createdAt: new Date().toISOString()
        };
        workingClients.push(newClient);
        upsertedClients.push(newClient);
        targetClientIds.push(newClient.id);
        createdCount += 1;
        if (item.limite_fotos !== null && item.limite_fotos !== undefined) {
          limitByClientId[newClient.id] = Number(item.limite_fotos);
        }
      }
    }

    if (db) {
      await Promise.all(
        upsertedClients.map((cli) =>
          setDoc(doc(db, "clientes", cli.id), cli, { merge: true }).catch((err) =>
            console.error("[FIREBASE] Erro ao salvar cliente do Formatura Pro:", cli.id, err)
          )
        )
      );
    }

    setClientes((prev) => {
      const map = new Map(prev.map((c) => [c.id, c]));
      upsertedClients.forEach((cli) => map.set(cli.id, cli));
      return Array.from(map.values());
    });

    let linkedCount = 0;
    const uniqueTargetIds = Array.from(new Set(targetClientIds));

    if (eventId && uniqueTargetIds.length > 0) {
      const evtObj = (eventos || []).find((e) => e.id === eventId);
      const currentPermitted = new Set(evtObj?.clientes_permitidos || []);
      const newlyLinkedIds = uniqueTargetIds.filter((id) => !currentPermitted.has(id));
      linkedCount = newlyLinkedIds.length;

      const eventUpdatePayload = {
        clientes_permitidos: arrayUnion(...uniqueTargetIds)
      };

      Object.entries(limitByClientId).forEach(([cid, lim]) => {
        if (!Number.isNaN(lim) && lim > 0) {
          eventUpdatePayload[`selecoes_clientes.${cid}.limite_fotos`] = lim;
        }
      });

      if (db) {
        await updateDoc(doc(db, "eventos", eventId), eventUpdatePayload).catch((err) =>
          console.error("[FIREBASE] Erro ao vincular turma do Formatura Pro:", err)
        );
      }

      setEventos((prev) =>
        prev.map((e) => {
          if (e.id !== eventId) return e;
          const mergedPermitted = Array.from(
            new Set([...(e.clientes_permitidos || []), ...uniqueTargetIds])
          );
          const nextSelecoes = { ...(e.selecoes_clientes || {}) };
          Object.entries(limitByClientId).forEach(([cid, lim]) => {
            if (!Number.isNaN(lim) && lim > 0) {
              nextSelecoes[cid] = { ...(nextSelecoes[cid] || {}), limite_fotos: lim };
            }
          });
          return {
            ...e,
            clientes_permitidos: mergedPermitted,
            selecoes_clientes: nextSelecoes
          };
        })
      );
    }

    return { createdCount, reusedCount, linkedCount, clientIds: uniqueTargetIds };
  };

  // Separar cadastros que tiveram irmãos mesclados (aluno_nome com " / ") em 1 cadastro por filho
  const handleSplitMergedSiblingsInTurma = async (eventId, mergedClientsList = []) => {
    if (!eventId || !Array.isArray(mergedClientsList) || mergedClientsList.length === 0) {
      return { splitCount: 0, createdCount: 0 };
    }

    const updatedClients = [];
    const newClientIds = [];
    const baseTs = Date.now();
    let splitCount = 0;

    for (let i = 0; i < mergedClientsList.length; i += 1) {
      const cli = mergedClientsList[i];
      const parts = String(cli.aluno_nome || '')
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length < 2) continue;

      let respLabel = String(cli.responsavel_nome || '').trim();
      if (respLabel.toLowerCase().includes('mariana') && respLabel.toLowerCase().includes('milhomem')) {
        respLabel = 'Mariana Milhomem';
      }

      // Mantém o cadastro original para o último filho (ou o que já aparece no nome atual)
      const currentNameLower = String(cli.nome || '').toLowerCase();
      let keepIdx = parts.findIndex((p) => currentNameLower.includes(p.toLowerCase()));
      if (keepIdx < 0) keepIdx = 0;

      const keepAluno = parts[keepIdx];
      const keepNome = respLabel ? `${respLabel} — ${keepAluno}` : keepAluno;

      const updatedOrig = {
        ...cli,
        nome: keepNome,
        aluno_nome: keepAluno,
        responsavel_nome: respLabel || cli.responsavel_nome || ''
      };
      updatedClients.push(updatedOrig);

      for (let j = 0; j < parts.length; j += 1) {
        if (j === keepIdx) continue;
        const sibAluno = parts[j];
        const sibId = `cli_${baseTs}_${i}_${j}_${Math.random().toString(36).slice(2, 6)}`;
        const sibNome = respLabel ? `${respLabel} — ${sibAluno}` : sibAluno;
        const sibClient = {
          ...cli,
          id: sibId,
          nome: sibNome,
          aluno_nome: sibAluno,
          responsavel_nome: respLabel || cli.responsavel_nome || '',
          formatura_aluno_id: '',
          createdAt: new Date().toISOString()
        };
        delete sibClient.sel;
        delete sibClient.visibleIds;
        delete sibClient.selectedIds;
        delete sibClient.refUrl;
        delete sibClient.limite;

        updatedClients.push(sibClient);
        newClientIds.push(sibId);
      }

      // Limpa campos derivados do TurmaManagerModal antes de salvar o original
      delete updatedOrig.sel;
      delete updatedOrig.visibleIds;
      delete updatedOrig.selectedIds;
      delete updatedOrig.refUrl;
      delete updatedOrig.limite;

      splitCount += 1;
    }

    if (db && updatedClients.length > 0) {
      await Promise.all(
        updatedClients.map((c) =>
          setDoc(doc(db, "clientes", c.id), c, { merge: true }).catch((err) =>
            console.error("[FIREBASE] Erro ao separar irmãos:", c.id, err)
          )
        )
      );
    }

    setClientes((prev) => {
      const map = new Map(prev.map((c) => [c.id, c]));
      updatedClients.forEach((c) => map.set(c.id, c));
      return Array.from(map.values());
    });

    if (newClientIds.length > 0) {
      if (db) {
        await updateDoc(doc(db, "eventos", eventId), {
          clientes_permitidos: arrayUnion(...newClientIds)
        }).catch((err) => console.error("[FIREBASE] Erro ao vincular irmãos separados:", err));
      }
      setEventos((prev) =>
        prev.map((e) => {
          if (e.id !== eventId) return e;
          return {
            ...e,
            clientes_permitidos: Array.from(
              new Set([...(e.clientes_permitidos || []), ...newClientIds])
            )
          };
        })
      );
    }

    return { splitCount, createdCount: newClientIds.length };
  };

  // Desvincular cliente da lista de clientes_permitidos do evento e remover a seleção correspondente
  const handleUnassociateClient = (eventId, clientId) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return;

    const updatedPermitted = (targetEvent.clientes_permitidos || []).filter(id => id !== clientId);
    const updatedIdCliente = targetEvent.id_cliente === clientId ? null : targetEvent.id_cliente;

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        clientes_permitidos: updatedPermitted,
        id_cliente: updatedIdCliente,
        [`selecoes_clientes.${clientId}`]: deleteField()
      })
        .then(() => console.log(`[FIREBASE] Cliente ${clientId} desvinculado do evento ${eventId}`))
        .catch(err => console.error("[FIREBASE] Erro ao desvincular cliente:", err));
    } else {
      setEventos(prev => prev.map(e => {
        if (e.id === eventId) {
          const updatedSelections = { ...(e.selecoes_clientes || {}) };
          delete updatedSelections[clientId];
          return {
            ...e,
            clientes_permitidos: updatedPermitted,
            id_cliente: updatedIdCliente,
            selecoes_clientes: updatedSelections
          };
        }
        return e;
      }));
    }
  };

  // Atualizar o limite de fotos individual de um cliente na coleção de seleções
  const handleUpdateClientSelectionLimit = (eventId, clientId, limit) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {
      fotos_selecionadas: [],
      status: 'em_progresso',
      data_finalizacao: null
    };
    const numericLimit = limit === '' || limit === null ? null : parseInt(limit, 10);

    const updatedClientSelection = {
      ...clientSelection,
      limite_fotos: numericLimit
    };

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}`]: updatedClientSelection
      })
        .then(() => console.log(`[FIREBASE] Limite de fotos atualizado para o cliente ${clientId}`))
        .catch(err => console.error("[FIREBASE] Erro ao atualizar limite:", err));
    } else {
      setEventos(prev => prev.map(e => {
        if (e.id === eventId) {
          return {
            ...e,
            selecoes_clientes: {
              ...(e.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        }
        return e;
      }));
    }
  };

  // Atualizar o limite de fotos do ÁLBUM individual de um cliente (null = herda padrão da galeria, 0 = sem álbum, >0 = limite individual)
  const handleUpdateClientAlbumLimit = (eventId, clientId, limit) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent || !clientId) return;
    const numericLimit = (limit === '' || limit === null || limit === undefined) ? null : Math.max(0, parseInt(limit, 10) || 0);

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.limite_fotos_album`]: numericLimit
      })
        .then(() => console.log(`[FIREBASE] Limite de álbum atualizado para o cliente ${clientId}:`, numericLimit))
        .catch(err => console.error("[FIREBASE] Erro ao atualizar limite de álbum:", err));
    }
    setEventos(prev => prev.map(e => {
      if (e.id !== eventId) return e;
      const curSel = (e.selecoes_clientes && e.selecoes_clientes[clientId]) || { fotos_selecionadas: [], status: 'em_progresso' };
      return {
        ...e,
        selecoes_clientes: {
          ...(e.selecoes_clientes || {}),
          [clientId]: {
            ...curSel,
            limite_fotos_album: numericLimit
          }
        }
      };
    }));
  };

  // Atualizar a permissão de fotos extras individual de um cliente na coleção de seleções
  const handleUpdateClientSelectionExtras = (eventId, clientId, permitirExtrasVal) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return;

    const eventSelections = targetEvent.selecoes_clientes || {};
    const clientSelection = eventSelections[clientId] || {
      fotos_selecionadas: [],
      status: 'em_progresso',
      data_finalizacao: null
    };

    const updatedClientSelection = {
      ...clientSelection,
      permitir_extras: permitirExtrasVal
    };

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}`]: updatedClientSelection
      })
        .then(() => console.log(`[FIREBASE] Fotos extras atualizadas para o cliente ${clientId}:`, permitirExtrasVal))
        .catch(err => console.error("[FIREBASE] Erro ao atualizar permitir_extras:", err));
    } else {
      setEventos(prev => prev.map(e => {
        if (e.id === eventId) {
          return {
            ...e,
            selecoes_clientes: {
              ...(e.selecoes_clientes || {}),
              [clientId]: updatedClientSelection
            }
          };
        }
        return e;
      }));
    }
  };

  // Confirmar pagamento das fotos extras (manual pelo fotógrafo ou automático via PIX)
  const handleConfirmPayment = (eventId, clientId = null, source = 'manual') => {
    const evtObjRef = eventos.find((e) => e.id === eventId) || (magicEvent?.id === eventId ? magicEvent : null);
    const curSelRef = clientId && evtObjRef?.selecoes_clientes ? evtObjRef.selecoes_clientes[clientId] : null;
    const curSelCount = (curSelRef?.fotos_selecionadas || []).length;
    const prevPaidTotal = Number(curSelRef?.fotos_pagas_total || 0);
    const nextPaidTotal = Math.max(prevPaidTotal, curSelCount);

    const updatePayload = {};
    if (clientId) {
      updatePayload[`selecoes_clientes.${clientId}.pagamento_extras_confirmado`] = true;
      updatePayload[`selecoes_clientes.${clientId}.fotos_pagas_total`] = nextPaidTotal;
      updatePayload[`selecoes_clientes.${clientId}.transacao_pix`] = { metodo: 'manual', dateApproved: new Date().toISOString(), confirmado_por: 'fotografo', fotosPagasTotal: nextPaidTotal };
    } else {
      updatePayload.pagamento_extras_confirmado = true;
    }

    if (db) {
      updateDoc(doc(db, "eventos", eventId), updatePayload)
        .then(() => console.log("[FIREBASE] Pagamento extras confirmado:", eventId, clientId, "fotos_pagas_total:", nextPaidTotal))
        .catch(err => console.error("[FIREBASE] Erro ao confirmar pagamento:", err));
    }

    setEventos((prevEventos) =>
      prevEventos.map((evt) => {
        if (evt.id === eventId) {
          const updatedSelections = { ...(evt.selecoes_clientes || {}) };
          if (clientId && updatedSelections[clientId]) {
            updatedSelections[clientId] = {
              ...updatedSelections[clientId],
              pagamento_extras_confirmado: true,
              fotos_pagas_total: nextPaidTotal,
              transacao_pix: updatedSelections[clientId].transacao_pix || { metodo: 'manual', dateApproved: new Date().toISOString(), confirmado_por: 'fotografo', fotosPagasTotal: nextPaidTotal }
            };
          }
          return {
            ...evt,
            ...(clientId ? {} : { pagamento_extras_confirmado: true }),
            selecoes_clientes: updatedSelections
          };
        }
        return evt;
      })
    );

    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) => {
        if (!prev) return null;
        const updatedSelections = { ...(prev.selecoes_clientes || {}) };
        if (clientId && updatedSelections[clientId]) {
          updatedSelections[clientId] = {
            ...updatedSelections[clientId],
            pagamento_extras_confirmado: true,
            fotos_pagas_total: nextPaidTotal
          };
        }
        return {
          ...prev,
          ...(clientId ? {} : { pagamento_extras_confirmado: true }),
          selecoes_clientes: updatedSelections
        };
      });
    }

    console.log(`[PAYMENT] Pagamento das fotos extras confirmado para o evento: ${eventId}, cliente: ${clientId}`);

    if (source === 'manual') {
      const evtObj = eventos.find((e) => e.id === eventId) || (magicEvent?.id === eventId ? magicEvent : null);
      const cliObj = clientes.find((c) => c.id === clientId) || (magicClient?.id === clientId ? magicClient : null);
      recordActivity({
        type: ACTIVITY_TYPES.PAYMENT_MANUAL,
        actorType: 'admin',
        clientId: clientId || null,
        clientName: cliObj?.nome || null,
        clientEmail: cliObj?.email || null,
        eventId: eventId,
        eventTitle: evtObj?.titulo || null,
        message: `Pagamento manual confirmado${cliObj?.nome ? ` para ${cliObj.nome}` : ''} na galeria ${evtObj?.titulo || ''}`,
        details: 'Confirmado pelo fotógrafo'
      });
    }
  };

  // Callback acionado quando o Mercado Pago confirma o PIX em tempo real
  const handlePaymentSuccess = (eventId, clientId, paymentData) => {
    console.log("[PAYMENT] Pagamento PIX aprovado via Mercado Pago:", paymentData);
    const evtObj = eventos.find((e) => e.id === eventId) || (magicEvent?.id === eventId ? magicEvent : null);
    const cliObj = clientes.find((c) => c.id === clientId) || (magicClient?.id === clientId ? magicClient : null);
    const amountVal = paymentData?.amount ? Number(paymentData.amount) : null;
    const amountStr = amountVal && !isNaN(amountVal)
      ? amountVal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : '';
    recordActivity({
      type: ACTIVITY_TYPES.PAYMENT_PIX,
      actorType: 'client',
      clientId: clientId || null,
      clientName: cliObj?.nome || 'Cliente',
      clientEmail: cliObj?.email || null,
      eventId: eventId,
      eventTitle: evtObj?.titulo || null,
      message: `${cliObj?.nome || 'Cliente'} pagou fotos extras via PIX${amountStr ? ` (${amountStr})` : ''} na galeria ${evtObj?.titulo || ''}`,
      details: paymentData?.paymentId ? `PIX ID: ${paymentData.paymentId}` : 'Mercado Pago PIX aprovado',
      meta: { amount: amountVal, paymentId: paymentData?.paymentId || null }
    });
    notifyOfficialWhatsAppEvent({
      contato,
      eventType: 'pix_approved',
      clientPhone: cliObj?.telefone || '',
      clientName: cliObj?.nome || 'Cliente',
      galleryTitle: evtObj?.titulo || 'Galeria',
      amountLabel: amountStr || 'PIX aprovado',
    });
    const curSelObj = clientId && evtObj?.selecoes_clientes ? evtObj.selecoes_clientes[clientId] : null;
    const curSelectedCount = (curSelObj?.fotos_selecionadas || []).length;
    const prevPaidTotal = Number(curSelObj?.fotos_pagas_total || 0);
    const nextPaidTotal = Math.max(prevPaidTotal, curSelectedCount);
    const pixPayload = {
      paymentId: paymentData?.paymentId || null,
      amount: paymentData?.amount || null,
      dateApproved: paymentData?.dateApproved || new Date().toISOString(),
      metodo: 'pix',
      fotosPagasTotal: nextPaidTotal
    };
    setEventos((prev) =>
      prev.map((e) => {
        if (e.id === eventId) {
          const sc = { ...(e.selecoes_clientes || {}) };
          if (clientId) {
            sc[clientId] = { ...(sc[clientId] || {}), pagamento_extras_confirmado: true, fotos_pagas_total: nextPaidTotal, transacao_pix: pixPayload, pix_pendente: null };
          }
          return {
            ...e,
            ...(clientId ? {} : { pagamento_extras_confirmado: true, transacao_pix: pixPayload }),
            selecoes_clientes: sc
          };
        }
        return e;
      })
    );

    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) => {
        if (!prev) return null;
        const sc = { ...(prev.selecoes_clientes || {}) };
        if (clientId) {
          sc[clientId] = { ...(sc[clientId] || {}), pagamento_extras_confirmado: true, fotos_pagas_total: nextPaidTotal, transacao_pix: pixPayload, pix_pendente: null };
        }
        return {
          ...prev,
          ...(clientId ? {} : { pagamento_extras_confirmado: true, transacao_pix: pixPayload }),
          selecoes_clientes: sc
        };
      });
    }

    if (db && clientId) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.pagamento_extras_confirmado`]: true,
        [`selecoes_clientes.${clientId}.fotos_pagas_total`]: nextPaidTotal,
        [`selecoes_clientes.${clientId}.transacao_pix`]: pixPayload,
        [`selecoes_clientes.${clientId}.pix_pendente`]: null
      })
        .then(() => console.log("[FIREBASE] Transação PIX salva com sucesso:", eventId, "fotos_pagas_total:", nextPaidTotal))
        .catch((err) => console.error("[FIREBASE] Erro ao salvar dados do PIX:", err));
    }
  };

  // Salva o ID do PIX pendente assim que o QR Code é gerado (garante recuperação mesmo se o cliente sair do navegador no celular)
  const handlePixCreated = (eventId, clientId, pixRes) => {
    if (!eventId || !clientId || !pixRes?.paymentId) return;
    const pendingPayload = {
      paymentId: pixRes.paymentId,
      amount: pixRes.amount || null,
      createdAt: new Date().toISOString()
    };
    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.pix_pendente`]: pendingPayload
      }).catch((err) => console.warn("[FIREBASE] Aviso ao salvar PIX pendente:", err));
    }
  };

  // Registra no Firestore e no estado local que o cliente realizou download das fotos no site
  const handleDownloadPhotos = (eventId, clientId, count = 1, clientObj = null, eventObj = null) => {
    const safeCount = Math.max(1, Number(count) || 1);
    const nowIso = new Date().toISOString();
    const targetEvent = eventObj || eventos.find((e) => e.id === eventId) || (magicEvent?.id === eventId ? magicEvent : null);
    const targetClient = clientObj || clientes.find((c) => c.id === clientId) || (magicClient?.id === clientId ? magicClient : null);

    recordActivity({
      type: ACTIVITY_TYPES.GALLERY_DOWNLOAD,
      actorType: 'client',
      clientId: clientId || null,
      clientName: targetClient?.nome || 'Cliente',
      clientEmail: targetClient?.email || null,
      eventId,
      eventTitle: targetEvent?.titulo || '',
      message: `${targetClient?.nome || 'Cliente'} baixou ${safeCount} ${safeCount === 1 ? 'foto' : 'fotos'} da galeria ${targetEvent?.titulo || ''}`,
      meta: { count: safeCount }
    });

    if (!eventId || !clientId) return;

    const prevSel = targetEvent?.selecoes_clientes?.[clientId] || {};
    const nextVezes = (Number(prevSel.download_vezes) || (prevSel.download_realizado ? 1 : 0)) + 1;
    const nextFotosCount = (Number(prevSel.download_fotos_count) || 0) + safeCount;

    const applyDownloadUpdate = (evt) => {
      if (!evt || evt.id !== eventId) return evt;
      const sc = { ...(evt.selecoes_clientes || {}) };
      const cur = sc[clientId] || {};
      sc[clientId] = {
        ...cur,
        download_realizado: true,
        download_vezes: (Number(cur.download_vezes) || (cur.download_realizado ? 1 : 0)) + 1,
        download_fotos_count: (Number(cur.download_fotos_count) || 0) + safeCount,
        ultimo_download_em: nowIso
      };
      return { ...evt, selecoes_clientes: sc };
    };

    setEventos((prev) => prev.map(applyDownloadUpdate));
    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) => applyDownloadUpdate(prev));
    }

    if (db) {
      updateDoc(doc(db, "eventos", eventId), {
        [`selecoes_clientes.${clientId}.download_realizado`]: true,
        [`selecoes_clientes.${clientId}.download_vezes`]: nextVezes,
        [`selecoes_clientes.${clientId}.download_fotos_count`]: nextFotosCount,
        [`selecoes_clientes.${clientId}.ultimo_download_em`]: nowIso
      }).catch((err) => console.warn("[FIREBASE] Aviso ao registrar download do cliente:", err));
    }
  };

  // ================= MODO TURMA / FORMATURA (FASE 2) =================

  // Sobe a foto de referência recortada do rosto do aluno para o Cloudflare R2 (JPEG leve) e salva a URL no aluno
  const handleUploadClientReferenceFace = async (eventId, clientId, imageDataUrl) => {
    if (!eventId || !clientId || !imageDataUrl) return null;
    let finalUrl = imageDataUrl;

    if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:')) {
      const resp = await fetch(imageDataUrl);
      const blob = await resp.blob();
      const refPath = `referencias_turma/${eventId}/${clientId}_${Date.now()}.jpg`;
      const uploaded = await uploadBlobToR2(blob, {
        relativePath: refPath,
        contentType: 'image/jpeg'
      });
      finalUrl = uploaded.publicUrl;
    }

    await handleUpdateTurmaClientData(eventId, clientId, { foto_referencia_url: finalUrl });
    return finalUrl;
  };

  // Atualiza dados de turma de um aluno específico (foto_referencia_url, fotos_visiveis, etc.)
  const handleUpdateTurmaClientData = async (eventId, clientId, patch = {}) => {
    if (!eventId || !clientId) return;
    const hasVisiveisPatch = Object.prototype.hasOwnProperty.call(patch, 'fotos_visiveis');
    const cleanVisiveis = hasVisiveisPatch ? Array.from(new Set((patch.fotos_visiveis || []).filter(Boolean))) : null;

    setEventos((prev) =>
      prev.map((evt) => {
        if (evt.id !== eventId) return evt;
        const sc = { ...(evt.selecoes_clientes || {}) };
        sc[clientId] = {
          ...(sc[clientId] || {}),
          ...patch,
          ...(hasVisiveisPatch ? { fotos_visiveis: cleanVisiveis } : {})
        };
        const nextVisMap = hasVisiveisPatch
          ? { ...(evt._visiveisFromChunks || {}), [clientId]: cleanVisiveis }
          : evt._visiveisFromChunks;
        return {
          ...evt,
          selecoes_clientes: sc,
          ...(nextVisMap ? { _visiveisFromChunks: nextVisMap } : {})
        };
      })
    );
    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) => {
        if (!prev) return null;
        const sc = { ...(prev.selecoes_clientes || {}) };
        sc[clientId] = {
          ...(sc[clientId] || {}),
          ...patch,
          ...(hasVisiveisPatch ? { fotos_visiveis: cleanVisiveis } : {})
        };
        const nextVisMap = hasVisiveisPatch
          ? { ...(prev._visiveisFromChunks || {}), [clientId]: cleanVisiveis }
          : prev._visiveisFromChunks;
        return {
          ...prev,
          selecoes_clientes: sc,
          ...(nextVisMap ? { _visiveisFromChunks: nextVisMap } : {})
        };
      });
    }
    if (db) {
      if (hasVisiveisPatch) {
        await saveClientVisiveisChunk(db, eventId, clientId, cleanVisiveis);
      }
      const updatePayload = {};
      Object.entries(patch).forEach(([k, v]) => {
        if (k === 'fotos_visiveis') {
          // Limpa campo inline antigo do doc principal para nunca bater no limite de 1 MB
          updatePayload[`selecoes_clientes.${clientId}.fotos_visiveis`] = deleteField();
        } else {
          updatePayload[`selecoes_clientes.${clientId}.${k}`] = v;
        }
      });
      if (Object.keys(updatePayload).length > 0) {
        await updateDoc(doc(db, 'eventos', eventId), updatePayload);
      }
    }
  };

  // Atualiza a lista de fotos gerais da turma (visíveis para todos os alunos da turma)
  const handleUpdateTurmaGeneralPhotos = async (eventId, generalPhotoIds = []) => {
    if (!eventId) return;
    const uniqueIds = Array.from(new Set(generalPhotoIds));
    setEventos((prev) =>
      prev.map((evt) => (evt.id === eventId ? { ...evt, fotos_gerais_turma: uniqueIds } : evt))
    );
    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) => (prev ? { ...prev, fotos_gerais_turma: uniqueIds } : null));
    }
    if (db) {
      await updateDoc(doc(db, 'eventos', eventId), { fotos_gerais_turma: uniqueIds });
    }
  };

  // Salva em lote a distribuição de fotos por aluno (usado após reconhecimento facial em lote ou conferência manual)
  const handleSaveTurmaDistribution = async (eventId, clientPhotoIdsMap = {}, generalPhotoIds = null) => {
    if (!eventId) return;
    const updatePayload = {};
    const normalizedEntries = Object.entries(clientPhotoIdsMap).map(([cid, ids]) => [
      cid,
      Array.from(new Set((ids || []).filter(Boolean)))
    ]);

    normalizedEntries.forEach(([cid]) => {
      updatePayload[`selecoes_clientes.${cid}.fotos_visiveis`] = deleteField();
    });
    if (Array.isArray(generalPhotoIds)) {
      updatePayload.fotos_gerais_turma = Array.from(new Set(generalPhotoIds));
    }

    setEventos((prev) =>
      prev.map((evt) => {
        if (evt.id !== eventId) return evt;
        const sc = { ...(evt.selecoes_clientes || {}) };
        const nextVisMap = { ...(evt._visiveisFromChunks || {}) };
        normalizedEntries.forEach(([cid, uniqueIds]) => {
          sc[cid] = { ...(sc[cid] || {}), fotos_visiveis: uniqueIds };
          nextVisMap[cid] = uniqueIds;
        });
        return {
          ...evt,
          selecoes_clientes: sc,
          _visiveisFromChunks: nextVisMap,
          ...(Array.isArray(generalPhotoIds) ? { fotos_gerais_turma: Array.from(new Set(generalPhotoIds)) } : {})
        };
      })
    );

    if (db) {
      await Promise.all(
        normalizedEntries.map(([cid, uniqueIds]) =>
          saveClientVisiveisChunk(db, eventId, cid, uniqueIds)
        )
      );
      if (Object.keys(updatePayload).length > 0) {
        await updateDoc(doc(db, 'eventos', eventId), updatePayload);
      }
    }
  };

  // Acrescenta em lote (sem sobrescrever) vínculos de alunos, fotos_visiveis e fotos_gerais_turma durante upload por pasta
  // Se resetClientIds for passado (Modo Verificação/Espelho), limpa antes as fotos individuais antigas daqueles alunos (preservando ❤️ fotos_selecionadas e fotos_gerais_turma!)
  const handleAssignTurmaPhotosBatch = async (
    eventId,
    { clientPhotoIdsMap = {}, generalPhotoIds = [], linkClientIds = [], resetClientIds = [] } = {}
  ) => {
    if (!eventId) return;

    const cleanResetIds = Array.from(new Set((Array.isArray(resetClientIds) ? resetClientIds : []).filter(Boolean)));
    const cleanLinkIds = Array.from(
      new Set([
        ...(Array.isArray(linkClientIds) ? linkClientIds : []),
        ...cleanResetIds,
        ...Object.keys(clientPhotoIdsMap || {})
      ].filter(Boolean))
    );
    const cleanGeneralIds = Array.from(new Set((generalPhotoIds || []).filter(Boolean)));
    const cleanClientEntries = Object.entries(clientPhotoIdsMap || {})
      .map(([cid, ids]) => [cid, Array.from(new Set((ids || []).filter(Boolean)))])
      .filter(([cid, ids]) => Boolean(cid) && ids.length > 0);

    if (
      cleanResetIds.length === 0 &&
      cleanLinkIds.length === 0 &&
      cleanGeneralIds.length === 0 &&
      cleanClientEntries.length === 0
    ) {
      return;
    }

    const currentEvt = (eventos || []).find((e) => e.id === eventId);
    const preservedSelectedByResetId = {};
    cleanResetIds.forEach((cid) => {
      const selObj = currentEvt?.selecoes_clientes?.[cid] || {};
      preservedSelectedByResetId[cid] = Array.from(
        new Set((Array.isArray(selObj.fotos_selecionadas) ? selObj.fotos_selecionadas : []).filter(Boolean))
      );
    });

    const applyPatchToEvent = (evt) => {
      if (!evt || evt.id !== eventId) return evt;
      const nextPermitted = Array.from(
        new Set([...(evt.clientes_permitidos || []), ...cleanLinkIds])
      );
      const nextSelections = { ...(evt.selecoes_clientes || {}) };
      const nextVisFromChunks = { ...(evt._visiveisFromChunks || {}) };

      cleanResetIds.forEach((cid) => {
        const prevClient = nextSelections[cid] || {};
        const preserved = preservedSelectedByResetId[cid] || [];
        nextSelections[cid] = {
          ...prevClient,
          fotos_visiveis: preserved
        };
        nextVisFromChunks[cid] = preserved;
      });

      cleanClientEntries.forEach(([cid, ids]) => {
        const prevClient = nextSelections[cid] || {};
        const mergedVis = Array.from(new Set([...(prevClient.fotos_visiveis || []), ...ids]));
        nextSelections[cid] = {
          ...prevClient,
          fotos_visiveis: mergedVis
        };
        nextVisFromChunks[cid] = mergedVis;
      });
      const nextGeneral =
        cleanGeneralIds.length > 0
          ? Array.from(new Set([...(evt.fotos_gerais_turma || []), ...cleanGeneralIds]))
          : evt.fotos_gerais_turma;

      return {
        ...evt,
        clientes_permitidos: nextPermitted,
        selecoes_clientes: nextSelections,
        _visiveisFromChunks: nextVisFromChunks,
        ...(cleanGeneralIds.length > 0 ? { fotos_gerais_turma: nextGeneral } : {})
      };
    };

    setEventos((prev) => prev.map(applyPatchToEvent));
    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) => applyPatchToEvent(prev));
    }

    if (db) {
      // 1. Se Modo Verificação/Espelho: substitui visiveis_{cid} mantendo apenas fotos já escolhidas ❤️
      if (cleanResetIds.length > 0) {
        await Promise.all(
          cleanResetIds.map((cid) =>
            saveClientVisiveisChunk(db, eventId, cid, preservedSelectedByResetId[cid] || [])
          )
        );
      }
      // 2. Grava fotos_visiveis novas de cada aluno na subcoleção dedicada (nunca estoura limite de 1 MB do doc pai!)
      if (cleanClientEntries.length > 0) {
        await Promise.all(
          cleanClientEntries.map(([cid, ids]) =>
            appendClientVisiveisChunk(db, eventId, cid, ids)
          )
        );
      }
      const firestorePayload = {};
      if (cleanLinkIds.length > 0) {
        firestorePayload.clientes_permitidos = arrayUnion(...cleanLinkIds);
      }
      cleanResetIds.forEach((cid) => {
        firestorePayload[`selecoes_clientes.${cid}.fotos_visiveis`] = deleteField();
      });
      if (cleanGeneralIds.length > 0) {
        firestorePayload.fotos_gerais_turma = arrayUnion(...cleanGeneralIds);
      }
      if (Object.keys(firestorePayload).length > 0) {
        await updateDoc(doc(db, 'eventos', eventId), firestorePayload);
      }
    }
  };

  // Migra fotos_visiveis inline do doc principal da turma para a subcoleção fotos_lotes/visiveis_{cid} (desbloqueia limite de 1 MB!)
  const handleMigrateTurmaVisiveisToChunks = async (eventId) => {
    if (!db || !eventId) return { migratedClients: 0, totalPhotoRefs: 0 };
    const evt = eventos.find((e) => e.id === eventId);
    if (!evt) return { migratedClients: 0, totalPhotoRefs: 0 };

    const sel = evt.selecoes_clientes || {};
    const entries = Object.entries(sel).filter(
      ([, s]) => Array.isArray(s?.fotos_visiveis) && s.fotos_visiveis.length > 0
    );
    if (entries.length === 0) return { migratedClients: 0, totalPhotoRefs: 0 };

    let totalPhotoRefs = 0;
    const nextVisMap = { ...(evt._visiveisFromChunks || {}) };
    const deletePayload = {};

    for (const [cid, s] of entries) {
      const mergedIds = Array.from(
        new Set([...(nextVisMap[cid] || []), ...(s.fotos_visiveis || [])].filter(Boolean))
      );
      await saveClientVisiveisChunk(db, eventId, cid, mergedIds);
      nextVisMap[cid] = mergedIds;
      totalPhotoRefs += mergedIds.length;
      deletePayload[`selecoes_clientes.${cid}.fotos_visiveis`] = deleteField();
    }

    if (Object.keys(deletePayload).length > 0) {
      await updateDoc(doc(db, 'eventos', eventId), deletePayload);
    }

    setEventos((prev) =>
      prev.map((e) =>
        e.id === eventId
          ? {
              ...e,
              _visiveisFromChunks: nextVisMap,
              selecoes_clientes: mergeVisiveisIntoSelecoes(e.selecoes_clientes, nextVisMap)
            }
          : e
      )
    );

    return { migratedClients: entries.length, totalPhotoRefs };
  };

  // Importa/Agrega galerias individuais existentes para dentro da Galeria da Turma SEM apagar nem modificar as galerias originais (backup intacto)
  const handleImportGalleriesIntoTurma = async (targetEventId, sourceEventIds = [], targetCategory = '') => {
    const targetEvent = eventos.find((e) => e.id === targetEventId);
    if (!targetEvent || !Array.isArray(sourceEventIds) || sourceEventIds.length === 0) {
      return { importedGalleries: 0, importedPhotos: 0, importedClients: 0, preservedSelections: 0 };
    }

    // 1. Carrega todas as fotos atuais da galeria da turma (suportando fotos_em_lotes)
    let existingTargetPhotos = [];
    if (db && targetEvent.fotos_em_lotes) {
      existingTargetPhotos = await loadEventChunkedPhotos(db, targetEventId);
    } else {
      existingTargetPhotos = (targetEvent.fotos || []).map((p, idx) => normalizePhotoItem(p, idx));
    }

    const photoMapById = new Map();
    const photoMapByUrl = new Map();
    existingTargetPhotos.forEach((p) => {
      photoMapById.set(p.id, p);
      if (p.url_storage) photoMapByUrl.set(p.url_storage, p);
    });

    const mergedPhotos = [...existingTargetPhotos];
    const nextPermitted = new Set(targetEvent.clientes_permitidos || []);
    if (targetEvent.id_cliente) nextPermitted.add(targetEvent.id_cliente);

    const nextSelections = {};
    Object.entries(targetEvent.selecoes_clientes || {}).forEach(([cid, sel]) => {
      nextSelections[cid] = { ...sel };
    });

    const nextCategories = new Set(targetEvent.categorias_fotos || []);
    const cleanCat = String(targetCategory || '').trim();
    if (cleanCat) nextCategories.add(cleanCat);

    let importedGalleries = 0;
    let importedPhotos = 0;
    let importedClients = 0;
    let preservedSelections = 0;

    for (const srcId of sourceEventIds) {
      if (!srcId || srcId === targetEventId) continue;
      const srcEvt = eventos.find((e) => e.id === srcId);
      if (!srcEvt) continue;

      // Leitura SOMENTE (nunca altera nem apaga srcEvt!)
      let srcPhotos = [];
      if (db && srcEvt.fotos_em_lotes) {
        srcPhotos = await loadEventChunkedPhotos(db, srcId);
      } else {
        srcPhotos = (srcEvt.fotos || []).map((p, idx) => normalizePhotoItem(p, idx));
      }

      const importedPhotoIdsForSource = [];
      const idRemap = new Map(); // Mapeia oldId -> finalId caso haja colisão de ID ou deduplicação por URL

      srcPhotos.forEach((p, idx) => {
        const norm = normalizePhotoItem(p, idx);
        const existingById = photoMapById.get(norm.id);
        const existingByUrl = norm.url_storage ? photoMapByUrl.get(norm.url_storage) : null;

        // Só considera o mesmo ID como duplicata se for realmente a mesma foto (mesma URL)
        const samePhotoById = existingById && (!norm.url_storage || existingById.url_storage === norm.url_storage);
        const already = samePhotoById ? existingById : existingByUrl;

        if (already) {
          idRemap.set(norm.id, already.id);
          importedPhotoIdsForSource.push(already.id);
        } else {
          // Se o ID já existia com OUTRA URL (ex.: photo_0 em duas galerias diferentes), gera ID único e remapeia seleções
          const finalId = existingById ? `${srcId}_${norm.id}` : norm.id;
          idRemap.set(norm.id, finalId);

          const importedPhotoObj = {
            id: finalId,
            url_storage: norm.url_storage,
            url_thumb: norm.url_thumb || '',
            name: norm.name,
            size: norm.size || 150 * 1024,
            ...(norm.hash ? { hash: norm.hash } : {}),
            selecionada: false,
            destaque: !!norm.destaque,
            cena: cleanCat || norm.cena || ''
          };
          if (importedPhotoObj.cena) nextCategories.add(importedPhotoObj.cena);
          mergedPhotos.push(importedPhotoObj);
          photoMapById.set(importedPhotoObj.id, importedPhotoObj);
          if (importedPhotoObj.url_storage) photoMapByUrl.set(importedPhotoObj.url_storage, importedPhotoObj);
          importedPhotoIdsForSource.push(importedPhotoObj.id);
          importedPhotos += 1;
        }
      });

      const remapId = (pid) => idRemap.get(pid) || pid;

      // Identifica todos os clientes vinculados à galeria de origem
      const srcClientIds = new Set(srcEvt.clientes_permitidos || []);
      if (srcEvt.id_cliente) srcClientIds.add(srcEvt.id_cliente);
      if (srcEvt.selecoes_clientes) {
        Object.keys(srcEvt.selecoes_clientes).forEach((cid) => srcClientIds.add(cid));
      }

      srcClientIds.forEach((cid) => {
        if (!cid) return;
        const wasAlreadyInTurma = nextPermitted.has(cid);
        nextPermitted.add(cid);
        if (!wasAlreadyInTurma) importedClients += 1;

        const srcSel = (srcEvt.selecoes_clientes && srcEvt.selecoes_clientes[cid]) || {};
        const prevSel = nextSelections[cid] || {};

        const remappedSrcSelected = (srcSel.fotos_selecionadas || []).map(remapId);
        const remappedSrcLocked = (srcSel.fotos_travadas || []).map(remapId);
        const remappedSrcMaybe = (srcSel.fotos_talvez || []).map(remapId);
        const remappedSrcComments = {};
        Object.entries(srcSel.comentarios_fotos || {}).forEach(([pid, comment]) => {
          remappedSrcComments[remapId(pid)] = comment;
        });

        const mergedSelected = Array.from(
          new Set([...(prevSel.fotos_selecionadas || []), ...remappedSrcSelected])
        );
        const mergedLocked = Array.from(
          new Set([...(prevSel.fotos_travadas || []), ...remappedSrcLocked])
        );
        const mergedMaybe = Array.from(
          new Set([...(prevSel.fotos_talvez || []), ...remappedSrcMaybe])
        );
        const mergedComments = {
          ...remappedSrcComments,
          ...(prevSel.comentarios_fotos || {})
        };
        const mergedVisible = Array.from(
          new Set([...(prevSel.fotos_visiveis || []), ...importedPhotoIdsForSource, ...mergedSelected])
        );

        const effectiveLimit =
          prevSel.limite_fotos !== undefined && prevSel.limite_fotos !== null
            ? prevSel.limite_fotos
            : (srcSel.limite_fotos !== undefined && srcSel.limite_fotos !== null
                ? srcSel.limite_fotos
                : (srcEvt.limite_fotos !== undefined && srcEvt.limite_fotos !== null ? srcEvt.limite_fotos : undefined));

        const effectiveExtras =
          prevSel.permitir_extras !== undefined && prevSel.permitir_extras !== null
            ? prevSel.permitir_extras
            : (srcSel.permitir_extras !== undefined && srcSel.permitir_extras !== null
                ? srcSel.permitir_extras
                : (srcEvt.permitir_extras !== undefined ? srcEvt.permitir_extras : undefined));

        const isFinalized = prevSel.status === 'finalizada' || srcSel.status === 'finalizada';
        const hasPaid = Boolean(prevSel.pagamento_extras_confirmado || srcSel.pagamento_extras_confirmado);
        const hasDownloaded = Boolean(prevSel.download_realizado || srcSel.download_realizado);

        preservedSelections += (srcSel.fotos_selecionadas || []).length;

        nextSelections[cid] = {
          ...prevSel,
          fotos_selecionadas: mergedSelected,
          fotos_travadas: mergedLocked,
          ...(mergedMaybe.length > 0 ? { fotos_talvez: mergedMaybe } : {}),
          ...(Object.keys(mergedComments).length > 0 ? { comentarios_fotos: mergedComments } : {}),
          fotos_visiveis: mergedVisible,
          status: isFinalized ? 'finalizada' : (mergedSelected.length > 0 ? 'em_progresso' : (prevSel.status || srcSel.status || 'em_progresso')),
          ...(prevSel.data_finalizacao || srcSel.data_finalizacao ? { data_finalizacao: prevSel.data_finalizacao || srcSel.data_finalizacao } : {}),
          ...(effectiveLimit !== undefined ? { limite_fotos: effectiveLimit } : {}),
          ...(effectiveExtras !== undefined ? { permitir_extras: effectiveExtras } : {}),
          ...(hasPaid ? { pagamento_extras_confirmado: true } : {}),
          ...(prevSel.transacao_pix || srcSel.transacao_pix ? { transacao_pix: prevSel.transacao_pix || srcSel.transacao_pix } : {}),
          ...(hasDownloaded ? {
            download_realizado: true,
            download_vezes: Math.max(Number(prevSel.download_vezes || 0), Number(srcSel.download_vezes || 0), 1),
            download_fotos_count: Math.max(Number(prevSel.download_fotos_count || 0), Number(srcSel.download_fotos_count || 0)),
            ...(prevSel.ultimo_download_em || srcSel.ultimo_download_em ? { ultimo_download_em: prevSel.ultimo_download_em || srcSel.ultimo_download_em } : {})
          } : {})
        };
      });

      importedGalleries += 1;
    }

    const finalPermittedArr = Array.from(nextPermitted);
    const finalCategoriesArr = Array.from(nextCategories);

    if (db) {
      const totalChunks = await saveEventChunkedPhotos(db, targetEventId, mergedPhotos);
      await updateDoc(doc(db, 'eventos', targetEventId), {
        fotos: [],
        fotos_em_lotes: true,
        fotos_count: mergedPhotos.length,
        fotos_lotes_count: totalChunks,
        modo_turma: true,
        clientes_permitidos: finalPermittedArr,
        selecoes_clientes: nextSelections,
        categorias_fotos: finalCategoriesArr
      });
    }

    setEventos((prev) =>
      prev.map((evt) =>
        evt.id === targetEventId
          ? {
              ...evt,
              fotos: mergedPhotos,
              fotos_em_lotes: true,
              fotos_count: mergedPhotos.length,
              modo_turma: true,
              clientes_permitidos: finalPermittedArr,
              selecoes_clientes: nextSelections,
              categorias_fotos: finalCategoriesArr
            }
          : evt
      )
    );

    return { importedGalleries, importedPhotos, importedClients, preservedSelections };
  };

  // Reconciliação automática de pagamentos PIX aprovados direto na API do Mercado Pago
  const handleSyncMercadoPagoPayments = async () => {
    if (!db) return { synced: 0, checked: 0 };
    const { searchApprovedPixPayments } = await import('./lib/mercadopago');
    const mpToken = (contato?.mercado_pago_token || (typeof window !== 'undefined' ? localStorage.getItem('mercado_pago_token') : '') || '').trim();
    const res = await searchApprovedPixPayments({ accessToken: mpToken, limit: 100 });
    if (!res.success) {
      throw new Error(res.error || 'Não foi possível consultar o Mercado Pago.');
    }

    const approvedList = res.results || [];
    let synced = 0;

    for (const p of approvedList) {
      const extRef = String(p.externalReference || '');
      if (!extRef) continue;

      const matchedEvt = eventos.find((e) => e?.id && extRef.startsWith(`${e.id}_`));
      if (!matchedEvt) continue;

      const rest = extRef.slice(matchedEvt.id.length + 1);
      let matchedClientId = rest.replace(/_\d{10,14}$/, '');
      if (!matchedClientId || matchedClientId === 'cli') continue;

      // Verifica se este paymentId específico já foi contabilizado
      const existingSel = matchedEvt.selecoes_clientes?.[matchedClientId];
      if (existingSel?.transacao_pix?.paymentId && String(existingSel.transacao_pix.paymentId) === String(p.paymentId)) continue;
      if (existingSel?.pagamento_extras_confirmado && !existingSel?.pix_pendente) {
        const curSelLen = (existingSel?.fotos_selecionadas || []).length;
        const paidTot = Number(existingSel?.fotos_pagas_total || 0);
        if (paidTot >= curSelLen) continue;
      }

      const curSelLen = (existingSel?.fotos_selecionadas || []).length;
      const nextPaidTot = Math.max(Number(existingSel?.fotos_pagas_total || 0), curSelLen);

      const pixPayload = {
        paymentId: p.paymentId || null,
        amount: p.amount || null,
        dateApproved: p.dateApproved || new Date().toISOString(),
        metodo: 'pix',
        fotosPagasTotal: nextPaidTot
      };

      const updateFields = {
        [`selecoes_clientes.${matchedClientId}.pagamento_extras_confirmado`]: true,
        [`selecoes_clientes.${matchedClientId}.fotos_pagas_total`]: nextPaidTot,
        [`selecoes_clientes.${matchedClientId}.transacao_pix`]: pixPayload,
        [`selecoes_clientes.${matchedClientId}.pix_pendente`]: null
      };
      if (existingSel?.status !== 'finalizada') {
        updateFields[`selecoes_clientes.${matchedClientId}.status`] = 'finalizada';
        updateFields[`selecoes_clientes.${matchedClientId}.data_finalizacao`] = p.dateApproved || new Date().toISOString();
      }

      try {
        await updateDoc(doc(db, "eventos", matchedEvt.id), updateFields);
        synced += 1;
      } catch (err) {
        console.warn(`[SYNC PIX] Falha ao atualizar ${matchedEvt.id} / ${matchedClientId}:`, err);
      }
    }

    return { synced, checked: approvedList.length };
  };

  // Dispara 1 sincronização silenciosa de PIX ao abrir o Painel Admin
  const didAutoSyncPixRef = React.useRef(false);
  useEffect(() => {
    if (!isAdminAuthenticated || !db || eventos.length === 0 || didAutoSyncPixRef.current) return;
    didAutoSyncPixRef.current = true;
    handleSyncMercadoPagoPayments()
      .then(({ synced }) => {
        if (synced > 0) {
          console.log(`[SYNC PIX] ${synced} pagamento(s) PIX reconciliado(s) automaticamente do Mercado Pago!`);
        }
      })
      .catch((err) => console.warn('[SYNC PIX] Sincronização silenciosa ignorada:', err?.message || err));
  }, [isAdminAuthenticated, eventos.length]);

  // Se o cliente voltar/recarregar a galeria com um PIX pendente salvo, verifica automaticamente no Mercado Pago
  const checkedPendingPixKeyRef = React.useRef('');
  useEffect(() => {
    if (!magicEvent?.id || !magicClient?.id || !db) return;
    const sel = magicEvent.selecoes_clientes?.[magicClient.id];
    const pendingId = sel?.pix_pendente?.paymentId;
    if (!pendingId) return;
    const checkKey = `${magicEvent.id}_${magicClient.id}_${pendingId}`;
    if (checkedPendingPixKeyRef.current === checkKey) return;
    checkedPendingPixKeyRef.current = checkKey;

    (async () => {
      try {
        const { checkPixPaymentStatus } = await import('./lib/mercadopago');
        const mpToken = (contato?.mercado_pago_token || '').trim();
        const res = await checkPixPaymentStatus({ paymentId: pendingId, accessToken: mpToken });
        if (res.success && res.isApproved) {
          handlePaymentSuccess(magicEvent.id, magicClient.id, res);
          handleFinalizeEvent(magicEvent.id, magicClient.id);
        }
      } catch (err) {
        console.warn('[PIX RECOVERY] Falha ao checar PIX pendente:', err);
      }
    })();
  }, [magicEvent?.id, magicClient?.id, magicEvent?.selecoes_clientes]);

  // Helper para extrair a key do Cloudflare R2 a partir da URL
  const extractStoragePathFromUrl = (url) => extractR2KeyFromUrl(url);

  const deletePhotoFileFromStorage = async (photo) => {
    if (!photo) return { status: 'skipped' };
    const paths = [];
    const mainPath = photo.storagePath || extractStoragePathFromUrl(photo.url_storage || photo.url);
    const thumbPath = photo.thumbStoragePath || extractStoragePathFromUrl(photo.url_thumb);
    if (mainPath) paths.push(mainPath);
    if (thumbPath && thumbPath !== mainPath) paths.push(thumbPath);

    if (paths.length === 0) return { status: 'skipped' };

    try {
      await deleteKeysFromR2(paths);
      return { status: 'deleted' };
    } catch (err) {
      console.error('[R2 STORAGE] Erro ao deletar arquivos da foto:', err);
      return { status: 'error', error: err };
    }
  };

  // Liberar Storage da galeria: apaga os arquivos de imagem do Cloudflare R2 mantendo todo o histórico e nomes das fotos no banco
  const handlePurgeEventStorage = async (eventId, onProgress = null) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return { deleted: 0, total: 0, errors: 0 };

    const photos = targetEvent.fotos || [];
    const photosWithStorage = photos.filter(p => p && (p.storagePath || p.url_storage || p.url));
    const total = photosWithStorage.length;

    let deleted = 0;
    let errors = 0;
    let processed = 0;

    // Deleta em lotes de 25 fotos (até 50 keys contando thumbs) direto na API do R2
    const BATCH_SIZE = 25;
    for (let i = 0; i < photosWithStorage.length; i += BATCH_SIZE) {
      const batch = photosWithStorage.slice(i, i + BATCH_SIZE);
      const keysToDelete = [];
      batch.forEach((photo) => {
        const mainPath = photo.storagePath || extractStoragePathFromUrl(photo.url_storage || photo.url);
        const thumbPath = photo.thumbStoragePath || extractStoragePathFromUrl(photo.url_thumb);
        if (mainPath) keysToDelete.push(mainPath);
        if (thumbPath && thumbPath !== mainPath) keysToDelete.push(thumbPath);
      });

      try {
        if (keysToDelete.length > 0) {
          await deleteKeysFromR2(keysToDelete);
        }
        deleted += batch.length;
      } catch (err) {
        console.error('[R2 STORAGE] Erro ao limpar lote de fotos:', err);
        errors += batch.length;
      }
      processed += batch.length;
      if (onProgress) {
        onProgress({ processed, total, deleted, errors });
      }
    }

    // Mantém todos os metadados das fotos (id, name, cena, selecionada, destaque, hash), removendo apenas o link do Storage
    const updatedPhotos = photos.map((p) => {
      if (!p || typeof p === 'string') {
        return {
          id: p || `photo_${Date.now()}`,
          name: 'Foto arquivada',
          url_storage: '',
          storage_removido: true
        };
      }
      return {
        ...p,
        url_storage: '',
        ...(p.url !== undefined ? { url: '' } : {}),
        ...(p.url_thumb !== undefined ? { url_thumb: '' } : {}),
        storagePath: '',
        ...(p.thumbStoragePath !== undefined ? { thumbStoragePath: '' } : {}),
        storage_removido: true
      };
    });

    const cleanedAt = new Date().toISOString();

    if (db) {
      if (targetEvent.fotos_em_lotes) {
        await saveEventChunkedPhotos(db, eventId, updatedPhotos);
        await updateDoc(doc(db, "eventos", eventId), {
          storage_limpo: true,
          storage_limpo_em: cleanedAt
        });
        setEventos((prevEventos) =>
          prevEventos.map((evt) =>
            evt.id === eventId
              ? { ...evt, fotos: updatedPhotos, storage_limpo: true, storage_limpo_em: cleanedAt }
              : evt
          )
        );
      } else {
        await updateDoc(doc(db, "eventos", eventId), {
          fotos: updatedPhotos,
          storage_limpo: true,
          storage_limpo_em: cleanedAt
        });
      }
    } else {
      setEventos((prevEventos) =>
        prevEventos.map((evt) =>
          evt.id === eventId
            ? { ...evt, fotos: updatedPhotos, storage_limpo: true, storage_limpo_em: cleanedAt }
            : evt
        )
      );
    }

    // Remove também eventuais vetores faciais (LGPD) ao liberar o Storage
    if (db && (targetEvent.reconhecimento_facial_ativo || (targetEvent.rostos_indexados_count || 0) > 0)) {
      faceMod
        .clearEventFaceIndex(db, eventId)
        .catch((err) => console.warn('[FACE] Erro ao limpar índice facial na purga:', err));
    }

    logActivity({
      type: ACTIVITY_TYPES.GALLERY_UPDATED || 'gallery_updated',
      eventId: targetEvent.id,
      eventTitle: targetEvent.titulo,
      message: `Storage liberado na galeria ${targetEvent.titulo} (${deleted} imagens removidas; histórico e nomes mantidos)`
    });

    return { deleted, total, errors };
  };

  // Helper para debitar cota de Reconhecimento Facial (usa cortesia primeiro, depois saldo de Créditos Faciais)
  const consumeFaceRecognitionQuota = (count) => {
    const qty = Math.max(0, Math.floor(Number(count) || 0));
    if (qty <= 0 || !db || !currentUser?.uid) return;
    const courtesyRem = effectivePlan.courtesyFaceRemaining || 0;
    const fromCourtesy = Math.min(qty, courtesyRem);
    const fromPaidFaceCredits = Math.min(qty - fromCourtesy, effectivePlan.faceCreditsBalance || 0);
    const updates = { updated_at: new Date().toISOString() };
    if (fromCourtesy > 0) {
      updates.courtesy_face_used = increment(fromCourtesy);
    }
    if (fromPaidFaceCredits > 0) {
      updates.face_credits_balance = increment(-fromPaidFaceCredits);
      updates.face_credits_used = increment(fromPaidFaceCredits);
    }
    if (fromCourtesy > 0 || fromPaidFaceCredits > 0) {
      updateDoc(doc(db, 'photographers', currentUser.uid), updates).catch((err) =>
        console.warn('[FACE CREDITS] Erro ao debitar créditos faciais:', err)
      );
    }
  };

  // Salvar lote de contagens de rostos indexados na AWS Rekognition durante o upload
  const handleSaveFaceDescriptorsBatch = async (eventId, newCountsMap = {}) => {
    if (!db || !eventId || !newCountsMap || Object.keys(newCountsMap).length === 0) return;
    try {
      const existing = await faceMod.loadIndexedFaceMeta(db, eventId);
      const newlyAddedCount = Object.keys(newCountsMap).filter((pid) => existing[pid] === undefined).length;
      const merged = { ...existing, ...newCountsMap };
      await faceMod.saveIndexedFaceMeta(db, eventId, merged);

      if (newlyAddedCount > 0) {
        consumeFaceRecognitionQuota(newlyAddedCount);
      }
    } catch (err) {
      console.warn('[FACE AWS] Erro ao salvar resumo de indexação do upload:', err);
    }
  };

  // Indexar rostos de uma galeria já existente via AWS Rekognition (paralelo 4x, retomável, checkpoint a cada 24 fotos)
  const handleIndexEventFaces = async (eventId, { onProgress, shouldCancelRef, forceReindex = false } = {}) => {
    const targetEvent = eventos.find((e) => e.id === eventId);
    if (!targetEvent || !db) return { indexed: 0, total: 0, facesFound: 0, cancelled: false };

    if (onProgress) onProgress({ processed: 0, total: 0, facesFound: 0, statusText: 'Preparando reconhecimento facial...' });

    const status = await faceMod.checkRekognitionStatus();
    if (!status?.configured) {
      throw new Error(
        'AWS Rekognition ainda não configurado na Vercel. Adicione as variáveis AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY e AWS_REGION (ex.: us-east-1) nas configurações do projeto na Vercel e faça Redeploy.'
      );
    }

    if (forceReindex) {
      if (onProgress) onProgress({ processed: 0, total: 0, facesFound: 0, statusText: 'Limpando índice anterior na AWS...' });
      await faceMod.clearEventFaceIndex(db, eventId);
    }

    if (onProgress) onProgress({ processed: 0, total: 0, facesFound: 0, statusText: 'Preparando coleção na AWS Rekognition...' });
    await faceMod.ensureEventCollection(eventId);

    const existingMap = forceReindex ? {} : await faceMod.loadIndexedFaceMeta(db, eventId);
    const activePhotos = (targetEvent.fotos || []).filter((p) => p && p.url_storage && !p.storage_removido);
    const total = activePhotos.length;

    let processed = Object.keys(existingMap).filter((pid) => activePhotos.some((p) => p.id === pid)).length;
    let facesFound = Object.values(existingMap).reduce((acc, count) => acc + (Number(count) || 0), 0);
    let pendingPhotos = activePhotos.filter((p) => existingMap[p.id] === undefined);
    let courtesyCapReached = false;

    // Respeita saldo de Créditos Faciais (+ eventual cota de cortesia) antes de indexar na AWS Rekognition
    const remainingFaceQuota = effectivePlan.effectiveFaceQuotaRemaining ?? 0;
    if (remainingFaceQuota <= 0 && pendingPhotos.length > 0) {
      throw new Error(
        'Saldo de Créditos de Reconhecimento Facial insuficiente (0 fotos restantes). Adquira um pacote de Créditos Faciais em "Meu Plano" para indexar esta galeria.'
      );
    }
    if (pendingPhotos.length > remainingFaceQuota) {
      pendingPhotos = pendingPhotos.slice(0, remainingFaceQuota);
      courtesyCapReached = true;
    }

    if (onProgress) {
      onProgress({
        processed,
        total,
        facesFound,
        statusText:
          pendingPhotos.length === 0
            ? 'Todas as fotos já estão indexadas na AWS!'
            : courtesyCapReached
            ? `Indexando ${pendingPhotos.length} fotos (limite restante da cortesia)...`
            : `Indexando ${pendingPhotos.length} fotos via AWS Rekognition...`
      });
    }

    const updatedMap = { ...existingMap };
    let unsavedCount = 0;
    let newlyIndexedCount = 0;
    let cancelled = false;
    let nextIdx = 0;
    let fatalError = null;
    const CONCURRENCY = 4;

    const worker = async () => {
      while (nextIdx < pendingPhotos.length) {
        if (fatalError || (shouldCancelRef && shouldCancelRef.current)) {
          if (shouldCancelRef && shouldCancelRef.current) cancelled = true;
          break;
        }
        const photo = pendingPhotos[nextIdx++];
        try {
          const res = await faceMod.indexPhotoFaceAws(eventId, photo.id, photo.url_storage, { maxDim: 1600 });
          updatedMap[photo.id] = res.facesCount;
          facesFound += res.facesCount;
          newlyIndexedCount += 1;
        } catch (err) {
          if (err?.code === 'AWS_NOT_CONFIGURED' || err?.status === 403 || err?.status === 401) {
            fatalError = err;
            break;
          }
          console.warn(`[FACE AWS] Falha ao indexar foto ${photo.name}:`, err);
          updatedMap[photo.id] = 0;
        }

        processed += 1;
        unsavedCount += 1;

        if (onProgress) {
          onProgress({
            processed,
            total,
            facesFound,
            statusText: `AWS Rekognition: ${processed} de ${total} fotos (${facesFound} rostos encontrados)...`
          });
        }

        if (unsavedCount >= 24) {
          unsavedCount = 0;
          await faceMod.saveIndexedFaceMeta(db, eventId, updatedMap);
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, pendingPhotos.length)) }, () => worker()));

    if (Object.keys(updatedMap).length > 0) {
      await faceMod.saveIndexedFaceMeta(db, eventId, updatedMap);
    }

    if (newlyIndexedCount > 0) {
      consumeFaceRecognitionQuota(newlyIndexedCount);
    }

    if (fatalError) {
      throw fatalError;
    }

    return { indexed: processed, total, facesFound, cancelled, courtesyCapReached };
  };

  // Limpar índice facial de uma galeria (LGPD)
  const handleClearEventFaces = async (eventId) => {
    if (!db || !eventId) return;
    await faceMod.clearEventFaceIndex(db, eventId);
  };

  // Migrar galeria grande para subcoleção de lotes (libera limite de 1 MB do Firestore)
  const handleMigrateEventToChunks = async (eventId) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return { totalPhotos: 0, totalChunks: 0 };
    if (!db) return { totalPhotos: (targetEvent.fotos || []).length, totalChunks: 1 };

    const photosToMigrate = targetEvent.fotos || [];
    const result = await migrateEventToChunks(db, eventId, photosToMigrate);
    setEventos((prev) =>
      prev.map((evt) =>
        evt.id === eventId
          ? {
              ...evt,
              fotos: photosToMigrate,
              fotos_em_lotes: true,
              fotos_count: result.totalPhotos,
              fotos_lotes_count: result.totalChunks
            }
          : evt
      )
    );
    return result;
  };

  // Excluir galeria/evento
  const handleDeleteEvento = (eventId) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (db) {
      if (targetEvent?.fotos_em_lotes) {
        deleteEventChunkedPhotos(db, eventId).catch((err) =>
          console.error("[FIREBASE] Erro ao excluir lotes da galeria:", err)
        );
      }
      deleteDoc(doc(db, "eventos", eventId))
        .then(() => console.log("[FIREBASE] Evento deletado:", eventId))
        .catch(err => console.error("[FIREBASE] Erro ao deletar evento:", err));
    } else {
      setEventos((prevEventos) => prevEventos.filter((evt) => evt.id !== eventId));
    }
    console.log(`[EVENT] Evento ${eventId} excluído com sucesso.`);
  };

  // Adicionar foto ao portfólio
  const handleAddPortfolioPhoto = (photoData) => {
    const newPhoto = {
      id: photoData.id || `port_${Date.now()}`,
      name: photoData.name,
      url: photoData.url,
      category: photoData.category,
      size: photoData.size || 150 * 1024
    };

    if (db) {
      setDoc(doc(db, "portfolio", newPhoto.id), newPhoto)
        .then(() => console.log("[FIREBASE] Foto do portfólio salva:", newPhoto.id))
        .catch(err => console.error("[FIREBASE] Erro ao salvar foto no portfólio:", err));
    } else {
      setPortfolio((prev) => [...prev, newPhoto]);
    }
  };

  // Excluir foto do portfólio
  const handleDeletePortfolioPhoto = (photoId) => {
    console.log("[PORTFOLIO] Tentando excluir foto do banco de dados com ID:", photoId);
    if (db) {
      deleteDoc(doc(db, "portfolio", photoId))
        .then(() => {
          console.log("[FIREBASE] Foto do portfólio deletada do Firestore:", photoId);
        })
        .catch(err => {
          console.error("[FIREBASE] Erro ao deletar foto do portfólio no Firestore:", err);
          alert(`Erro ao excluir foto do Firestore: ${err.message}`);
        });
    } else {
      setPortfolio((prev) => prev.filter((p) => p.id !== photoId));
    }
  };

  // Alternar destaque da foto do portfólio na página principal (Toggle)
  const handleSetPortfolioCover = (photoId) => {
    console.log("[PORTFOLIO] Alternando destaque da foto:", photoId);
    const targetPhoto = portfolio.find(p => p.id === photoId);
    if (!targetPhoto) return;

    const newDestaque = !targetPhoto.destaque;

    if (db) {
      updateDoc(doc(db, "portfolio", photoId), { destaque: newDestaque })
        .then(() => console.log(`[FIREBASE] Foto do portfólio ${photoId} destaque = ${newDestaque}`))
        .catch(err => console.error("[FIREBASE] Erro ao alternar destaque no Firestore:", err));
    } else {
      setPortfolio((prev) => prev.map(p => p.id === photoId ? { ...p, destaque: newDestaque } : p));
    }
  };

  // Definir foto como banner principal do topo (Hero)
  const handleSetPortfolioBanner = (photoId) => {
    console.log("[PORTFOLIO] Definindo foto de banner principal:", photoId);
    if (db) {
      portfolio.forEach((photo) => {
        const isTarget = photo.id === photoId;
        if (photo.banner !== isTarget) {
          updateDoc(doc(db, "portfolio", photo.id), { banner: isTarget })
            .then(() => console.log(`[FIREBASE] Foto do portfólio ${photo.id} banner = ${isTarget}`))
            .catch(err => console.error("[FIREBASE] Erro ao atualizar banner no Firestore:", err));
        }
      });
    } else {
      setPortfolio((prev) => prev.map(p => ({ ...p, banner: p.id === photoId })));
    }
  };

  // Helper de compressão de imagens para Casamentos e Blog
  const compressImageToBlob = (file, maxDimension = 1200, quality = 0.75) => {
    return new Promise((resolve) => {
      if (!file.type.startsWith('image/')) {
        resolve(file);
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > maxDimension) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            }
          } else {
            if (height > maxDimension) {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          canvas.toBlob((blob) => {
            if (blob) {
              resolve(new File([blob], file.name, { type: 'image/jpeg' }));
            } else {
              resolve(file);
            }
          }, 'image/jpeg', quality);
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  // Handlers do site pessoal removidos no FOTOSELECAO (somente Prova de Fotos)
  const handleAddRealWedding = async () => {};
  const handleDeleteRealWedding = async () => {};
  const handleAddBlogPost = async () => {};
  const handleDeleteBlogPost = async () => {};

  // Adicionar Categoria de Fornecedores
  const handleAddCategoryFornecedor = async (nome, explicacao) => {
    const cleanId = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "");
    const newCat = {
      id: `${cleanId}_${Date.now()}`,
      nome: nome.trim(),
      explicacao: explicacao ? explicacao.trim() : ''
    };
    console.log("[FIREBASE] Adicionando nova categoria de fornecedores:", newCat.nome);
    const updatedCats = [...categoriasFornecedores, newCat];

    if (db) {
      await setDoc(doc(db, "eventos", "config_fornecedores"), {
        categorias: updatedCats,
        fornecedores: fornecedores
      }, { merge: true });
    } else {
      setCategoriasFornecedores(updatedCats);
    }
  };

  // Excluir Categoria de Fornecedores
  const handleDeleteCategoryFornecedor = async (categoryId) => {
    console.log("[FIREBASE] Excluindo categoria de fornecedores:", categoryId);
    const updatedCats = categoriasFornecedores.filter(c => c.id !== categoryId);

    if (db) {
      await setDoc(doc(db, "eventos", "config_fornecedores"), {
        categorias: updatedCats,
        fornecedores: fornecedores
      }, { merge: true });
    } else {
      setCategoriasFornecedores(updatedCats);
    }
  };

  // Salvar/Editar texto explicativo da Categoria
  const handleSaveCategoryExplanation = async (categoryId, explanationText) => {
    console.log("[FIREBASE] Salvando explicação da categoria:", categoryId);
    const updatedCats = categoriasFornecedores.map(c => {
      if (c.id === categoryId) {
        return { ...c, explicacao: explanationText };
      }
      return c;
    });

    if (db) {
      await setDoc(doc(db, "eventos", "config_fornecedores"), {
        categorias: updatedCats,
        fornecedores: fornecedores
      }, { merge: true });
    } else {
      setCategoriasFornecedores(updatedCats);
    }
  };

  // Cadastrar/Adicionar Fornecedor
  const handleAddVendor = async (vendorData) => {
    const newVendor = {
      id: `forn_${Date.now()}`,
      ...vendorData
    };
    console.log("[FIREBASE] Cadastrando novo fornecedor:", newVendor.nome);
    const updatedFornecedores = [...fornecedores, newVendor];

    if (db) {
      await setDoc(doc(db, "eventos", "config_fornecedores"), {
        categorias: categoriasFornecedores,
        fornecedores: updatedFornecedores
      }, { merge: true });
    } else {
      setFornecedores(updatedFornecedores);
    }
  };

  // Editar/Atualizar Fornecedor
  const handleUpdateVendor = async (vendorId, vendorData) => {
    console.log("[FIREBASE] Atualizando fornecedor:", vendorId);
    const updatedVendor = {
      id: vendorId,
      ...vendorData
    };
    const updatedFornecedores = fornecedores.map(f => f.id === vendorId ? updatedVendor : f);

    if (db) {
      await setDoc(doc(db, "eventos", "config_fornecedores"), {
        categorias: categoriasFornecedores,
        fornecedores: updatedFornecedores
      }, { merge: true });
    } else {
      setFornecedores(updatedFornecedores);
    }
  };

  // Excluir/Deletar Fornecedor
  const handleDeleteVendor = async (vendorId) => {
    console.log("[FIREBASE] Excluindo fornecedor:", vendorId);
    const updatedFornecedores = fornecedores.filter(f => f.id !== vendorId);

    if (db) {
      await setDoc(doc(db, "eventos", "config_fornecedores"), {
        categorias: categoriasFornecedores,
        fornecedores: updatedFornecedores
      }, { merge: true });
    } else {
      setFornecedores(updatedFornecedores);
    }
  };

  // Salva personalização completa do perfil do fotógrafo (`photographers/{uid}`)
  const handleSavePhotographerProfile = async (profilePatch) => {
    if (!db || !currentUser?.uid) return;
    await setDoc(
      doc(db, "photographers", currentUser.uid),
      { ...profilePatch, updated_at: new Date().toISOString() },
      { merge: true }
    );
  };

  // Callback para salvar dados de Contato e Mercado Pago (token salvo exclusivamente na subcoleção privada!)
  const handleSaveContato = async (contatoData) => {
    const cleanToken = String(contatoData?.mercado_pago_token || '').trim();
    const publicContato = {
      telefone: contatoData?.telefone || '',
      whatsapp: contatoData?.whatsapp || '',
      instagram: contatoData?.instagram || '',
      email: contatoData?.email || '',
      endereco: contatoData?.endereco || '',
      mercado_pago_configured: Boolean(cleanToken),
      mercado_pago_ativo: contatoData?.mercado_pago_ativo !== false,
      mercado_pago_token: deleteField(),
      updated_at: new Date().toISOString()
    };

    setContato({
      ...contatoData,
      mercado_pago_token: cleanToken,
      mercado_pago_configured: Boolean(cleanToken)
    });

    if (db && currentUser?.uid) {
      try {
        await Promise.all([
          setDoc(
            doc(db, "photographers", currentUser.uid, "private", "integrations"),
            { mercado_pago_token: cleanToken, updated_at: new Date().toISOString() },
            { merge: true }
          ),
          setDoc(
            doc(db, "photographers", currentUser.uid),
            publicContato,
            { merge: true }
          )
        ]);
      } catch (err) {
        console.error("[FIREBASE] Erro ao salvar contato/integrações do fotógrafo:", err);
      }
    }
  };

  // Callback para salvar o template de mensagem personalizada do fotógrafo
  const handleSaveTemplateMensagem = async (novoTexto) => {
    setTemplateMensagem(novoTexto);
    if (db && currentUser?.uid) {
      await setDoc(
        doc(db, "photographers", currentUser.uid),
        { template_mensagem: novoTexto, updated_at: new Date().toISOString() },
        { merge: true }
      );
    }
  };

  // Callback para salvar o template de mensagem padrão do link de autocadastro
  const handleSaveTemplateAutocadastro = async (novoTexto) => {
    setTemplateAutocadastro(novoTexto);
    if (db && currentUser?.uid) {
      await setDoc(
        doc(db, "photographers", currentUser.uid),
        { template_autocadastro: novoTexto, updated_at: new Date().toISOString() },
        { merge: true }
      );
    }
  };

  // Callback para salvar a lista dinâmica de categorias de galeria do fotógrafo
  const handleSaveCategoriasGaleria = async (novasCategorias) => {
    setCategoriasGaleria(novasCategorias);
    if (db && currentUser?.uid) {
      await setDoc(
        doc(db, "photographers", currentUser.uid),
        { categorias_galeria: novasCategorias, updated_at: new Date().toISOString() },
        { merge: true }
      );
    }
  };

  // Definir foto como capa/destaque da galeria do cliente
  const handleSetEventCover = (eventId, photoId) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return;

    const updatedPhotos = (targetEvent.fotos || []).map(p => ({
      ...p,
      destaque: p.id === photoId
    }));

    if (db) {
      if (targetEvent.fotos_em_lotes) {
        saveEventChunkedPhotos(db, eventId, updatedPhotos)
          .then(() => console.log("[FIREBASE] Capa atualizada nos lotes:", eventId))
          .catch(err => console.error("[FIREBASE] Erro ao definir capa nos lotes:", err));
        setEventos((prev) => prev.map(evt => evt.id === eventId ? { ...evt, fotos: updatedPhotos } : evt));
      } else {
        updateDoc(doc(db, "eventos", eventId), { fotos: updatedPhotos })
          .then(() => console.log("[FIREBASE] Foto de destaque definida para o evento:", eventId))
          .catch(err => console.error("[FIREBASE] Erro ao definir foto de destaque:", err));
      }
    } else {
      setEventos((prev) => prev.map(evt => evt.id === eventId ? { ...evt, fotos: updatedPhotos } : evt));
    }
  };

  // Excluir foto individual de uma galeria do cliente
  const handleDeleteEventPhoto = (eventId, photoId) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return;

    const photoToDelete = (targetEvent.fotos || []).find(p => p.id === photoId);
    if (photoToDelete) {
      deletePhotoFileFromStorage(photoToDelete);
    }

    const updatedPhotos = (targetEvent.fotos || []).filter(p => p.id !== photoId);

    if (db) {
      if (targetEvent.fotos_em_lotes) {
        saveEventChunkedPhotos(db, eventId, updatedPhotos)
          .then((chunksCount) => updateDoc(doc(db, "eventos", eventId), { fotos_count: updatedPhotos.length, fotos_lotes_count: chunksCount }))
          .then(() => console.log("[FIREBASE] Foto removida dos lotes:", eventId))
          .catch(err => console.error("[FIREBASE] Erro ao remover foto dos lotes:", err));
        setEventos((prev) => prev.map(evt => evt.id === eventId ? { ...evt, fotos: updatedPhotos, fotos_count: updatedPhotos.length } : evt));
      } else {
        updateDoc(doc(db, "eventos", eventId), { fotos: updatedPhotos })
          .then(() => console.log("[FIREBASE] Foto removida do evento:", eventId))
          .catch(err => console.error("[FIREBASE] Erro ao remover foto:", err));
      }
    } else {
      setEventos((prev) => prev.map(evt => evt.id === eventId ? { ...evt, fotos: updatedPhotos } : evt));
    }
  };

  // Atualizar a categoria de uma foto específica da galeria
  const handleUpdatePhotoCategory = (eventId, photoId, newCategory) => {
    const targetEvent = eventos.find(e => e.id === eventId);
    if (!targetEvent) return;

    const updatedPhotos = (targetEvent.fotos || []).map(p => {
      if (p.id === photoId) {
        return { ...p, cena: newCategory };
      }
      return p;
    });

    if (db) {
      if (targetEvent.fotos_em_lotes) {
        saveEventChunkedPhotos(db, eventId, updatedPhotos)
          .then(() => console.log("[FIREBASE] Categoria atualizada nos lotes:", eventId))
          .catch(err => console.error("[FIREBASE] Erro ao atualizar categoria nos lotes:", err));
        setEventos((prev) => prev.map(evt => evt.id === eventId ? { ...evt, fotos: updatedPhotos } : evt));
      } else {
        updateDoc(doc(db, "eventos", eventId), { fotos: updatedPhotos })
          .then(() => console.log("[FIREBASE] Categoria da foto atualizada no evento:", eventId))
          .catch(err => console.error("[FIREBASE] Erro ao atualizar categoria da foto:", err));
      }
    } else {
      setEventos((prev) => prev.map(evt => evt.id === eventId ? { ...evt, fotos: updatedPhotos } : evt));
    }
  };

  // Atualiza a categoria (cena) de várias fotos em lote preservando 100% os IDs e seleções dos pais
  const handleBulkUpdatePhotosCategory = async (eventId, photoIds = [], newCategory = '') => {
    const targetEvent = eventos.find((e) => e.id === eventId);
    if (!targetEvent || !Array.isArray(photoIds) || photoIds.length === 0) return;

    const idSet = new Set(photoIds);
    const cleanCat = String(newCategory || '').trim();
    const updatedPhotos = (targetEvent.fotos || []).map((p) => {
      if (idSet.has(p.id)) {
        return { ...p, cena: cleanCat };
      }
      return p;
    });

    const nextCategories = Array.from(
      new Set([
        ...(targetEvent.categorias_fotos || []),
        ...(cleanCat ? [cleanCat] : [])
      ])
    );

    if (db) {
      if (targetEvent.fotos_em_lotes) {
        await saveEventChunkedPhotos(db, eventId, updatedPhotos);
        await updateDoc(doc(db, 'eventos', eventId), { categorias_fotos: nextCategories });
      } else {
        await updateDoc(doc(db, 'eventos', eventId), {
          fotos: updatedPhotos,
          categorias_fotos: nextCategories
        });
      }
    }

    setEventos((prev) =>
      prev.map((evt) =>
        evt.id === eventId
          ? { ...evt, fotos: updatedPhotos, categorias_fotos: nextCategories }
          : evt
      )
    );
    if (magicEvent && magicEvent.id === eventId) {
      setMagicEvent((prev) =>
        prev ? { ...prev, fotos: updatedPhotos, categorias_fotos: nextCategories } : null
      );
    }
  };

  // Redirecionamento da ação "Fazer Upload" no Dashboard
  const triggerEventUpload = (eventId) => {
    setActiveEventId(eventId);
    setActiveTab('uploader');
  };

  // Redirecionamento da ação "Ver Galeria" no Dashboard (Simula clique no link)
  const triggerEventView = (token) => {
    setSelectedGalleryToken(token);
    setActiveTab('magic-client');
    window.history.pushState({}, '', `/?gallery=${token}`);
  };

  // Autenticação geral na área do cliente (quando não usam link mágico)
  const handleGeneralLogin = async (e) => {
    e.preventDefault();
    setLoginError('');

    try {
      // 1. Procurar o cliente pelo e-mail usando uma query no Firestore
      const clientQuery = query(
        collection(db, "clientes"), 
        where("email", "==", loginEmail.toLowerCase().trim())
      );
      const clientSnap = await getDocs(clientQuery);
      
      if (clientSnap.empty) {
        setLoginError('E-mail ou senha incorretos.');
        return;
      }
      
      const clientDoc = clientSnap.docs[0];
      const client = { id: clientDoc.id, ...clientDoc.data() };
      
      // 2. Verificar a senha (se cadastrada)
      if (client.senha && String(client.senha || '').trim() !== String(loginPassword || '').trim()) {
        setLoginError('E-mail ou senha incorretos.');
        return;
      }
      
      // 3. Procurar a galeria vinculada a este cliente usando uma query no Firestore
      const eventQuery = query(
        collection(db, "eventos"),
        where("id_cliente", "==", client.id)
      );
      let eventSnap = await getDocs(eventQuery);

      if (eventSnap.empty) {
        // Tenta buscar onde o cliente está na lista de clientes_permitidos (autocadastrado)
        const eventQueryPermitted = query(
          collection(db, "eventos"),
          where("clientes_permitidos", "array-contains", client.id)
        );
        eventSnap = await getDocs(eventQueryPermitted);
      }
      
      if (eventSnap.empty) {
        setLoginError('Nenhuma galeria ativa vinculada a este e-mail. Solicite o link ao fotógrafo.');
        return;
      }
      
      const eventDoc = eventSnap.docs[0];
      const matchedEvent = { id: eventDoc.id, ...eventDoc.data() };
      
      // 4. Autenticar e redirecionar
      setAuthenticatedGalleries((prev) => ({ ...prev, [matchedEvent.id]: true }));
      
      // Salva o ID do cliente logado no sessionStorage para persistência
      sessionStorage.setItem(`active_client_${matchedEvent.id}`, client.id);
      
      // Preencher os estados locais de visualização mágica
      setMagicEvent({
        ...matchedEvent,
        fotos: (matchedEvent.fotos || []).map((p, idx) => {
          if (typeof p === 'string') {
            return {
              id: p,
              url_storage: p,
              name: `Foto ${idx + 1}`,
              selecionada: false,
              destaque: false,
              cena: ''
            };
          }
          return {
            id: p.id || p.url_storage || `photo_${idx}`,
            url_storage: p.url_storage || p.url || '',
            name: p.name || `Foto ${idx + 1}`,
            selecionada: !!p.selecionada,
            destaque: !!p.destaque,
            cena: p.cena || ''
          };
        })
      });
      setMagicClient(client);
      
      setSelectedGalleryToken(matchedEvent.token);
      setActiveTab('magic-client');
      window.history.pushState({}, '', `/?gallery=${matchedEvent.token}`);
      setShowClientLogin(false);
      setLoginEmail('');
      setLoginPassword('');
      console.log(`[CLIENT LOGIN] Sucesso para o cliente ${client.nome}. Acessando galeria: ${matchedEvent.titulo}`);
    } catch (err) {
      console.error("[CLIENT LOGIN ERROR]", err);
      setLoginError('Erro ao realizar o acesso: ' + err.message);
    }
  };

  // Autocadastro a partir da modal geral "Área do Cliente"
  const handleGeneralRegister = async (e) => {
    e.preventDefault();
    setLoginError('');

    if (!registerNome.trim() || !registerEmail.trim() || !registerTelefone.trim() || !registerGalleryToken.trim()) {
      setLoginError('Por favor, preencha todos os campos obrigatórios.');
      return;
    }

    try {
      const cleanToken = registerGalleryToken.trim().toLowerCase();
      // 1. Procurar a galeria pelo token ou ID
      const eventQ = query(collection(db, "eventos"), where("token", "==", cleanToken));
      let eventSnap = await getDocs(eventQ);

      let eventDoc = null;
      if (!eventSnap.empty) {
        eventDoc = eventSnap.docs[0];
      } else {
        const idQ = query(collection(db, "eventos"), where("__name__", "==", registerGalleryToken.trim()));
        const idSnap = await getDocs(idQ);
        if (!idSnap.empty) {
          eventDoc = idSnap.docs[0];
        }
      }

      if (!eventDoc) {
        setLoginError('Galeria/Evento não encontrado. Verifique o código fornecido.');
        return;
      }

      const matchedEvent = { id: eventDoc.id, ...eventDoc.data() };

      if (matchedEvent.permitir_auto_cadastro === false) {
        setLoginError('Esta galeria não permite autocadastro de clientes. Solicite acesso ao fotógrafo.');
        return;
      }

      const trimmedEmail = registerEmail.trim().toLowerCase();

      // 2. Verificar se o cliente já existe pelo e-mail
      const clientQ = query(collection(db, "clientes"), where("email", "==", trimmedEmail));
      const clientSnap = await getDocs(clientQ);

      let targetClient = null;
      if (!clientSnap.empty) {
        const cDoc = clientSnap.docs[0];
        targetClient = { id: cDoc.id, ...cDoc.data() };
      } else {
        targetClient = handleAddCliente({
          nome: registerNome.trim(),
          email: trimmedEmail,
          telefone: registerTelefone.trim(),
          origem: 'autocadastro',
          createdAt: new Date().toISOString()
        });
        recordActivity({
          type: ACTIVITY_TYPES.CLIENT_REGISTER,
          actorType: 'client',
          clientId: targetClient?.id || null,
          clientName: targetClient?.nome || registerNome.trim(),
          clientEmail: trimmedEmail,
          eventId: matchedEvent.id,
          eventTitle: matchedEvent.titulo,
          message: `${targetClient?.nome || registerNome.trim()} realizou autocadastro na galeria ${matchedEvent.titulo}`,
          details: registerTelefone.trim() ? `Telefone: ${registerTelefone.trim()}` : ''
        });
      }

      // 3. Associar cliente ao evento via arrayUnion
      handleAssociateClientToEvent(matchedEvent.id, targetClient.id);

      // 4. Salvar sessão e entrar na galeria
      sessionStorage.setItem(`active_client_${matchedEvent.id}`, targetClient.id);
      setAuthenticatedGalleries((prev) => ({ ...prev, [matchedEvent.id]: true }));

      setMagicEvent({
        ...matchedEvent,
        fotos: (matchedEvent.fotos || []).map((p, idx) => {
          if (typeof p === 'string') {
            return {
              id: p,
              url_storage: p,
              name: `Foto ${idx + 1}`,
              selecionada: false,
              destaque: false,
              cena: ''
            };
          }
          return {
            id: p.id || p.url_storage || `photo_${idx}`,
            url_storage: p.url_storage || p.url || '',
            name: p.name || `Foto ${idx + 1}`,
            selecionada: !!p.selecionada,
            destaque: !!p.destaque,
            cena: p.cena || ''
          };
        })
      });
      setMagicClient(targetClient);

      setSelectedGalleryToken(matchedEvent.token);
      setActiveTab('magic-client');
      window.history.pushState({}, '', `/?gallery=${matchedEvent.token}`);
      setShowClientLogin(false);
      setRegisterNome('');
      setRegisterEmail('');
      setRegisterTelefone('');
      setRegisterGalleryToken('');
      console.log(`[CLIENT AUTOCADASTRO] Sucesso para o cliente ${targetClient.nome}. Acessando galeria: ${matchedEvent.titulo}`);
    } catch (err) {
      console.error("[GENERAL REGISTER ERROR]", err);
      setLoginError('Erro ao realizar autocadastro: ' + err.message);
    }
  };

  // Reseta a rota de volta para o ambiente de testes
  const handleBackToWorkspace = () => {
    setSelectedGalleryToken(null);
    setSelectedGalleryClientParam(null);
    setActiveTab('admin');
    window.history.pushState({}, '', '/');
  };

  // Autenticação Multi-Fotógrafo via Firebase Auth
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user || null);
      setIsAdminAuthenticated(!!user);
      setAuthReady(true);
      if (user && activeTab === 'client') {
        setActiveTab('admin');
      }
    });
    return () => unsubscribe();
  }, []);

  const handlePhotographerLogin = async ({ email, password }) => {
    setAdminLoginError('');
    if (!auth) {
      setAdminLoginError('Firebase Auth não configurado. Verifique o arquivo .env.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setActiveTab('admin');
    } catch (err) {
      console.error('[AUTH] Erro ao fazer login:', err.code);
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password') {
        setAdminLoginError('E-mail ou senha incorretos.');
      } else if (err.code === 'auth/too-many-requests') {
        setAdminLoginError('Muitas tentativas. Aguarde alguns minutos.');
      } else {
        setAdminLoginError('Erro ao autenticar. Verifique suas credenciais.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePhotographerRegister = async ({ email, password, nome, studioName, whatsapp, billingMode = 'storage' }) => {
    setAdminLoginError('');
    if (!auth || !db) {
      setAdminLoginError('Firebase não configurado. Verifique o arquivo .env.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const uid = cred.user.uid;
      const normalizedBillingMode = billingMode === 'credits' ? 'credits' : 'storage';
      const requireEmailVerif = dynamicCatalog.site.requireEmailVerification !== false;
      const newProfile = createDefaultPhotographerProfile({
        uid,
        email: email.trim(),
        displayName: nome,
        studioName,
        whatsapp,
        plan: 'starter',
        billingMode: normalizedBillingMode,
        requiresEmailVerification: requireEmailVerif,
        welcomeBonusCredits: dynamicCatalog.welcomeBonusCredits,
        starterStorageLimitBytes: dynamicCatalog.plansMap?.starter?.storageLimitBytes
      });
      await setDoc(doc(db, 'photographers', uid), newProfile, { merge: true });
      setEmailVerifiedOverride(!requireEmailVerif);
      // Envia e-mail nativo de confirmação do Firebase Auth (verificação em 2 etapas)
      if (requireEmailVerif) {
        try {
          await sendEmailVerification(cred.user);
        } catch (verifyErr) {
          console.warn('[AUTH] Não foi possível disparar e-mail de verificação automático:', verifyErr?.code);
        }
      }
      setPhotographerProfile(newProfile);
      setActiveTab('admin');
    } catch (err) {
      console.error('[AUTH] Erro ao cadastrar fotógrafo:', err.code);
      if (err.code === 'auth/email-already-in-use') {
        setAdminLoginError('Este e-mail já está cadastrado. Faça login ou recupere sua senha.');
      } else if (err.code === 'auth/weak-password') {
        setAdminLoginError('A senha precisa ter pelo menos 6 caracteres.');
      } else if (err.code === 'auth/invalid-email') {
        setAdminLoginError('Informe um e-mail válido.');
      } else {
        setAdminLoginError('Não foi possível criar a conta. Tente novamente.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePhotographerResetPassword = async (email) => {
    setAdminLoginError('');
    if (!auth) {
      setAdminLoginError('Firebase Auth não configurado.');
      return { ok: false };
    }
    setAuthSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true };
    } catch (err) {
      console.error('[AUTH] Erro ao enviar reset de senha:', err.code);
      setAdminLoginError('Não foi possível enviar o e-mail de redefinição. Verifique o endereço.');
      return { ok: false };
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleOpenClientGalleryToken = (token) => {
    if (!token) return;
    setSelectedGalleryToken(token);
    setSelectedGalleryClientParam(null);
    setActiveTab('magic-client');
    window.history.pushState({}, '', `/?gallery=${encodeURIComponent(token)}`);
  };

  const handleAdminLogout = async () => {
    if (auth) await signOut(auth);
    setPhotographerProfile(null);
    setEmailVerifiedOverride(false);
    setActiveTab('admin');
  };

  const handleCheckEmailVerified = async () => {
    if (!auth?.currentUser) return false;
    await auth.currentUser.reload();
    if (auth.currentUser.emailVerified) {
      setEmailVerifiedOverride(true);
      if (db) {
        updateDoc(doc(db, 'photographers', auth.currentUser.uid), {
          requires_email_verification: false,
          email_verified_at: new Date().toISOString()
        }).catch(() => {});
      }
      return true;
    }
    return false;
  };

  const handleResendVerificationEmail = async () => {
    if (!auth?.currentUser) throw new Error('Sessão expirada. Faça login novamente.');
    await sendEmailVerification(auth.currentUser);
  };

  const activeEvent = eventos.find((e) => e.id === activeEventId);

  // Filtrar fotos do portfólio pela categoria
  const filteredPortfolio = portfolioCategory === 'todos'
    ? (showAllPortfolio ? portfolio : (portfolio.filter(p => p.destaque === true).length > 0 ? portfolio.filter(p => p.destaque === true) : portfolio.slice(0, 6)))
    : portfolio.filter((p) => p.category === portfolioCategory);

  const coverPortfolioPhoto = portfolio.find((p) => p.banner === true) || portfolio.find((p) => p.destaque === true);
  const coverPortfolioUrl = coverPortfolioPhoto
    ? coverPortfolioPhoto.url
    : (!isLoading ? 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=75&fm=webp' : '');

  // Renderização do Estado de Carregamento Editorial (apenas quando não está na home pública, para não bloquear o First Paint / Speed Index)
  if (isLoading && activeTab !== 'client') {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center font-sans text-stone-900 animate-fade-in">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 bg-stone-900 text-white rounded flex items-center justify-center font-serif text-lg tracking-widest shadow-sm mx-auto animate-spin" style={{ animationDuration: '3s' }}>
            W
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-stone-400">Wilkson Fotografias</p>
          <div className="flex justify-center items-center gap-1.5 pt-2">
            <span className="w-1.5 h-1.5 bg-stone-900 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-1.5 h-1.5 bg-stone-900 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="w-1.5 h-1.5 bg-stone-900 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
          </div>
        </div>
      </div>
    );
  }

  // Renderização específica para link mágico (?gallery=token)
  if (activeTab === 'magic-client' && selectedGalleryToken) {
    const galleryBrandName = magicPhotographerProfile?.studio_name || 'FOTO SELEÇÃO';
    const galleryBrandColor = magicPhotographerProfile?.brand_color || '#1c1917';
    const galleryBrandLogo = magicPhotographerProfile?.logo_url || '';
    const galleryPlan = getPhotographerPlan(magicPhotographerProfile);

    if (!magicEvent) {
      return (
        <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center font-sans text-stone-900 animate-fade-in">
          <div className="text-center space-y-4">
            <div className="w-12 h-12 bg-stone-900 text-white rounded-xl flex items-center justify-center font-serif text-lg tracking-widest shadow-sm mx-auto animate-spin" style={{ animationDuration: '3s' }}>
              FS
            </div>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-stone-400">FOTO SELEÇÃO</p>
            <p className="text-[9px] text-stone-400">Carregando galeria...</p>
          </div>
        </div>
      );
    }

    const matchedEvent = magicEvent;
    const currentClient = magicClient;

    // Se o cliente ainda não se identificou para esta galeria, exibimos a tela de identificação/auto-cadastro
    if (!currentClient) {
      return (
        <ClientAccessPortal
          event={matchedEvent}
          onCheckEmail={handleCheckClientEmail}
          onAccessSuccess={(client) => {
            sessionStorage.setItem(`active_client_${matchedEvent.id}`, client.id);
            setMagicClient(client);
            setAuthenticatedGalleries((prev) => ({ ...prev, [matchedEvent.id]: true }));
          }}
          onBack={handleBackToWorkspace}
          onAddCliente={handleAddCliente}
          onAssociateClientToEvent={handleAssociateClientToEvent}
          onLogRegister={(newCli) => {
            recordActivity({
              type: ACTIVITY_TYPES.CLIENT_REGISTER,
              actorType: 'client',
              clientId: newCli?.id || null,
              clientName: newCli?.nome || 'Cliente',
              clientEmail: newCli?.email || null,
              eventId: matchedEvent.id,
              eventTitle: matchedEvent.titulo,
              message: `${newCli?.nome || 'Cliente'} realizou autocadastro na galeria ${matchedEvent.titulo}`,
              details: newCli?.telefone ? `Telefone: ${newCli.telefone}` : ''
            });
          }}
        />
      );
    }

    // Portão de segurança extra: se for acesso restrito e por algum motivo não estiver autenticado na sessão
    if (matchedEvent.acesso_restrito && !authenticatedGalleries[matchedEvent.id]) {
      return (
        <ClientAccessPortal
          event={matchedEvent}
          initialClient={currentClient}
          onCheckEmail={handleCheckClientEmail}
          onAccessSuccess={(client) => {
            setMagicClient(client);
            sessionStorage.setItem(`active_client_${matchedEvent.id}`, client.id);
            setAuthenticatedGalleries((prev) => ({ ...prev, [matchedEvent.id]: true }));
          }}
          onBack={handleBackToWorkspace}
          onAddCliente={handleAddCliente}
          onAssociateClientToEvent={handleAssociateClientToEvent}
          onLogRegister={(newCli) => {
            recordActivity({
              type: ACTIVITY_TYPES.CLIENT_REGISTER,
              actorType: 'client',
              clientId: newCli?.id || null,
              clientName: newCli?.nome || 'Cliente',
              clientEmail: newCli?.email || null,
              eventId: matchedEvent.id,
              eventTitle: matchedEvent.titulo,
              message: `${newCli?.nome || 'Cliente'} realizou autocadastro na galeria ${matchedEvent.titulo}`,
              details: newCli?.telefone ? `Telefone: ${newCli.telefone}` : ''
            });
          }}
        />
      );
    }

    // Buscar a seleção deste cliente para este evento
    const selectionId = `${matchedEvent.id}_${currentClient.id}`;
    const activeSelection = selecoes.find(s => s.id === selectionId);
    const directClientSel = matchedEvent.selecoes_clientes ? matchedEvent.selecoes_clientes[currentClient.id] : null;
    const selectedPhotoIds = activeSelection ? (activeSelection.fotos_selecionadas || []) : (directClientSel?.fotos_selecionadas || []);
    const lockedPhotoIds = activeSelection ? (activeSelection.fotos_travadas || []) : (directClientSel?.fotos_travadas || []);
    const albumPhotoIds = directClientSel?.fotos_album || activeSelection?.fotos_album || [];
    const statusAlbum = directClientSel?.status_album || activeSelection?.status_album || 'nao_iniciado';
    const pagamentoExtrasAlbumConfirmado = Boolean(
      directClientSel?.pagamento_extras_album_confirmado || activeSelection?.pagamento_extras_album_confirmado
    );
    const clientAlbumLimit =
      directClientSel?.limite_fotos_album !== undefined && directClientSel?.limite_fotos_album !== null
        ? directClientSel.limite_fotos_album
        : (activeSelection?.limite_fotos_album !== undefined && activeSelection?.limite_fotos_album !== null
          ? activeSelection.limite_fotos_album
          : null);
    const effectiveAlbumLimit = clientAlbumLimit !== null
      ? clientAlbumLimit
      : (matchedEvent.limite_fotos_album !== undefined && matchedEvent.limite_fotos_album !== null ? matchedEvent.limite_fotos_album : null);
    const effectiveAlbumEnabled = clientAlbumLimit !== null
      ? clientAlbumLimit > 0
      : Boolean(matchedEvent.album_habilitado);
    const maybePhotoIds = (directClientSel?.fotos_talvez || activeSelection?.fotos_talvez || []);
    const photoCommentsMap = (directClientSel?.comentarios_fotos || activeSelection?.comentarios_fotos || {});

    // Mesclar a propriedade selecionada para cada foto a partir das escolhas deste cliente específico
    const isPrivateTurmaMode = Boolean(matchedEvent.modo_turma);
    const clientVisibleIds = directClientSel?.fotos_visiveis || activeSelection?.fotos_visiveis || [];
    const generalTurmaIds = matchedEvent.fotos_gerais_turma || [];
    const clientVisibleSet = new Set(clientVisibleIds);
    const generalTurmaSet = new Set(generalTurmaIds);
    const allowedTurmaSet = isPrivateTurmaMode
      ? new Set([...clientVisibleIds, ...generalTurmaIds, ...selectedPhotoIds])
      : null;

    const photosWithClientSelection = (matchedEvent.fotos || [])
      .map((p, idx) => {
        let photoObj = typeof p === 'string' ? {
          id: p,
          url_storage: p,
          url_thumb: '',
          name: `Foto ${idx + 1}`,
          destaque: false,
          cena: ''
        } : {
          id: p.id || p.url_storage || `photo_${idx}`,
          url_storage: p.url_storage || p.url || '',
          url_thumb: p.url_thumb || '',
          name: p.name || `Foto ${idx + 1}`,
          destaque: !!p.destaque,
          cena: p.cena || ''
        };
        const isSelected = selectedPhotoIds.includes(photoObj.id);
        return {
          ...photoObj,
          selecionada: isSelected,
          travada: isSelected && lockedPhotoIds.includes(photoObj.id),
          noAlbum: isSelected && albumPhotoIds.includes(photoObj.id),
          talvez: maybePhotoIds.includes(photoObj.id),
          comentario: photoCommentsMap[photoObj.id] || '',
          isTurmaIndividual: isPrivateTurmaMode ? clientVisibleSet.has(photoObj.id) : false,
          isTurmaGeral: isPrivateTurmaMode ? generalTurmaSet.has(photoObj.id) : false
        };
      })
      .filter((photoObj) => !allowedTurmaSet || allowedTurmaSet.has(photoObj.id));

    const visibleCategoriasFotos = isPrivateTurmaMode && Array.isArray(matchedEvent.categorias_fotos)
      ? matchedEvent.categorias_fotos.filter((cat) =>
          photosWithClientSelection.some((p) => p.cena === cat)
        )
      : matchedEvent.categorias_fotos;

    const isFinalized = activeSelection && activeSelection.status === 'finalizada';
    const effectiveLimit = (activeSelection && activeSelection.limite_fotos !== undefined && activeSelection.limite_fotos !== null)
      ? activeSelection.limite_fotos
      : matchedEvent.limite_fotos;

    const effectivePermitirExtras = (activeSelection && activeSelection.permitir_extras !== undefined && activeSelection.permitir_extras !== null)
      ? activeSelection.permitir_extras
      : matchedEvent.permitir_extras;

    console.log("[DEBUG CLIENT LIMIT]", {
      selectionId,
      activeSelectionExists: !!activeSelection,
      activeSelectionLimit: activeSelection?.limite_fotos,
      eventLimit: matchedEvent.limite_fotos,
      effectiveLimit,
      effectivePermitirExtras
    });

    return (
      <div 
        onContextMenu={(e) => e.preventDefault()}
        className="h-screen overflow-hidden flex flex-col bg-[#FAF9F6] select-none"
        style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
      >
        <div
          className="flex border-b border-stone-200 px-4 sm:px-6 py-2 items-center justify-between text-xs font-sans flex-shrink-0"
          style={{ backgroundColor: galleryBrandColor, color: '#ffffff' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {galleryBrandLogo ? (
              <img src={galleryBrandLogo} alt={galleryBrandName} className="h-7 max-w-[120px] object-contain bg-white/95 rounded px-1.5 py-0.5" />
            ) : (
              <span className="font-serif text-sm font-semibold tracking-wide truncate">{galleryBrandName}</span>
            )}
            <span className="hidden sm:inline opacity-80 truncate">
              · Identificado como: <strong>{currentClient.nome}</strong> ({currentClient.email})
            </span>
          </div>
          <button 
            onClick={() => {
              try {
                sessionStorage.removeItem(`logged_access_${matchedEvent.id}_${currentClient.id}`);
              } catch (e) {}
              setActiveClient(null);
              setMagicClient(null);
              sessionStorage.removeItem(`active_client_${matchedEvent.id}`);
              setAuthenticatedGalleries((prev) => ({ ...prev, [matchedEvent.id]: false }));
            }} 
            className="underline opacity-90 hover:opacity-100 font-bold uppercase tracking-wider text-[9px] flex-shrink-0"
          >
            [ Trocar de Cliente / Sair ]
          </button>
        </div>
        <div className="flex-grow flex flex-col min-h-0 relative">
          {isPrivateTurmaMode && photosWithClientSelection.length === 0 ? (
            <div className="flex-grow flex flex-col items-center justify-center p-8 text-center">
              {matchedEvent.fotos_em_lotes && (matchedEvent.fotos_count || 0) > 0 && (!matchedEvent.fotos || matchedEvent.fotos.length === 0) ? (
                <div className="flex flex-col items-center gap-3 text-stone-500">
                  <div className="w-7 h-7 border-2 border-stone-300 border-t-stone-800 rounded-full animate-spin" />
                  <span className="text-xs uppercase tracking-widest font-semibold">Carregando fotos...</span>
                </div>
              ) : (
                <div className="max-w-md bg-white border border-stone-200 rounded-2xl p-6 shadow-sm space-y-2">
                  <div className="text-2xl">🎓</div>
                  <h3 className="text-base font-bold text-stone-900">
                    Fotos em organização
                  </h3>
                  <p className="text-xs text-stone-500 leading-relaxed">
                    As fotos de <strong>{currentClient.nome}</strong> na galeria <strong>{matchedEvent.titulo}</strong> ainda estão sendo separadas pelo fotógrafo. Assim que forem liberadas, elas aparecerão automaticamente aqui!
                  </p>
                </div>
              )}
            </div>
          ) : (
          <Suspense
            fallback={
              <div className="flex-grow flex flex-col items-center justify-center py-20 text-stone-500 gap-3">
                <div className="w-7 h-7 border-2 border-stone-300 border-t-stone-800 rounded-full animate-spin" />
                <span className="text-[11px] uppercase tracking-widest font-semibold">Carregando galeria...</span>
              </div>
            }
          >
            <PhotoVirtualGrid
              key={`${matchedEvent.id}_${currentClient.id}`}
              eventId={matchedEvent.id}
              initialPhotos={photosWithClientSelection}
              categoriasFotos={visibleCategoriasFotos}
              limiteFotos={effectiveLimit}
              statusEvento={isFinalized ? 'finalizada' : matchedEvent.status}
              permitirExtras={effectivePermitirExtras}
              selecaoLivre={matchedEvent.selecao_livre}
              valorFotoExtra={matchedEvent.valor_foto_extra}
              marcaDaguaAtiva={matchedEvent.marca_dagua_ativa}
              marcaDaguaTexto={matchedEvent.marca_dagua_texto}
              marcaDaguaOpacidade={matchedEvent.marca_dagua_opacidade}
              marcaDaguaMiniaturas={matchedEvent.marca_dagua_miniaturas}
              marcaDaguaExpandida={matchedEvent.marca_dagua_expandida}
              marcaDaguaEstilo={matchedEvent.marca_dagua_estilo || 'leve'}
              tipoGaleria={matchedEvent.tipo_galeria}
              permitirDownload={matchedEvent.permitir_download}
              pagamentoExtrasConfirmado={Boolean(
                (matchedEvent.selecoes_clientes && matchedEvent.selecoes_clientes[currentClient.id]?.pagamento_extras_confirmado) ||
                (activeSelection && activeSelection.pagamento_extras_confirmado)
              )}
              fotosPagasTotal={
                matchedEvent.selecoes_clientes?.[currentClient.id]?.fotos_pagas_total ??
                activeSelection?.fotos_pagas_total ??
                null
              }
              tituloEvent={matchedEvent.titulo}
              dataEvent={matchedEvent.data}
              onToggleSelection={(photoId, isSelected) => handleToggleSelection(matchedEvent.id, photoId, isSelected, currentClient.id)}
              onToggleMaybe={(photoId, isMaybe) => handleToggleMaybe(matchedEvent.id, photoId, isMaybe, currentClient.id)}
              onSavePhotoComment={(photoId, commentText) => handleSavePhotoComment(matchedEvent.id, photoId, commentText, currentClient.id)}
              onFinalizeEvent={(eventId) => handleFinalizeEvent(eventId, currentClient.id)}
              onPaymentSuccess={(paymentData) => handlePaymentSuccess(matchedEvent.id, currentClient.id, paymentData)}
              onPixCreated={(pixRes) => handlePixCreated(matchedEvent.id, currentClient.id, pixRes)}
              albumHabilitado={effectiveAlbumEnabled}
              limiteFotosAlbum={effectiveAlbumLimit}
              valorFotoExtraAlbum={
                matchedEvent.valor_foto_extra_album !== undefined && matchedEvent.valor_foto_extra_album !== null
                  ? matchedEvent.valor_foto_extra_album
                  : matchedEvent.valor_foto_extra
              }
              statusAlbum={statusAlbum}
              pagamentoExtrasAlbumConfirmado={pagamentoExtrasAlbumConfirmado}
              onToggleAlbumPhoto={(photoId, isInAlbum) => handleToggleAlbumPhoto(matchedEvent.id, photoId, isInAlbum, currentClient.id)}
              onFinalizeAlbum={(eventId) => handleFinalizeAlbum(eventId, currentClient.id)}
              onAlbumPaymentSuccess={(paymentData) => handleAlbumPaymentSuccess(matchedEvent.id, currentClient.id, paymentData)}
              onDownloadPhotos={(count) => {
                handleDownloadPhotos(matchedEvent.id, currentClient.id, count, currentClient, matchedEvent);
              }}
              clienteObj={currentClient}
              eventoObj={matchedEvent}
              photographerId={matchedEvent.photographer_id || ''}
              hasOnlinePix={Boolean(
                galleryPlan.features.onlinePayment &&
                (magicPhotographerProfile
                  ? (magicPhotographerProfile.mercado_pago_configured || magicPhotographerProfile.mercado_pago_token) &&
                    magicPhotographerProfile.mercado_pago_ativo !== false
                  : (contato?.mercado_pago_configured || contato?.mercado_pago_token) &&
                    contato?.mercado_pago_ativo !== false)
              )}
              photographerWhatsapp={
                magicPhotographerProfile?.whatsapp ||
                magicPhotographerProfile?.telefone ||
                contato?.whatsapp ||
                contato?.telefone ||
                ''
              }
              reconhecimentoFacialAtivo={
                Boolean(
                  matchedEvent.reconhecimento_facial_ativo ||
                  (matchedEvent.rostos_indexados_count || 0) > 0 ||
                  (galleryPlan.features.faceRecognition && isPrivateTurmaMode && generalTurmaIds.length > 0)
                )
              }
              isTurmaMode={isPrivateTurmaMode}
              onSearchFacesByImage={async (faceImageDataUrl, threshold) => {
                return faceMod.searchEventFacesAws(matchedEvent.id, faceImageDataUrl, threshold);
              }}
              isDemo={!isPrivateTurmaMode && (!matchedEvent.fotos || matchedEvent.fotos.length === 0)}
              isAdmin={false}
            />
          </Suspense>
          )}
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center font-sans text-stone-900">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 bg-stone-900 text-white rounded-xl flex items-center justify-center font-serif text-lg font-semibold mx-auto">
            FS
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-stone-400">FOTO SELEÇÃO</p>
        </div>
      </div>
    );
  }

  if (!isAdminAuthenticated) {
    return (
      <PhotographerAuthPortal
        onLogin={handlePhotographerLogin}
        onRegister={handlePhotographerRegister}
        onResetPassword={handlePhotographerResetPassword}
        onOpenClientGalleryToken={handleOpenClientGalleryToken}
        platformConfig={platformConfig}
        authError={adminLoginError}
        isSubmitting={authSubmitting}
      />
    );
  }

  if (isSuperAdminEmail(currentUser?.email)) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-stone-800 flex flex-col font-sans selection:bg-stone-200">
        <header className="sticky top-0 z-[50] bg-white/95 backdrop-blur-md border-b border-stone-200/80 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-stone-900 text-white flex items-center justify-center font-serif text-sm font-semibold shadow-sm">
              FS
            </div>
            <div>
              <h1 className="font-serif text-base sm:text-lg font-semibold text-stone-900 leading-tight">
                FOTO SELEÇÃO
              </h1>
              <p className="text-[10px] text-amber-700 uppercase tracking-widest font-bold leading-none">
                👑 Painel Super Admin
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-stone-500 font-medium">
              {currentUser?.email}
            </span>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition-colors"
            >
              Sair
            </button>
          </div>
        </header>

        <main className="flex-grow flex flex-col w-full">
          <Suspense
            fallback={
              <div className="w-full max-w-5xl mx-auto py-24 flex flex-col items-center justify-center text-stone-500 gap-3">
                <div className="w-7 h-7 border-2 border-stone-300 border-t-stone-800 rounded-full animate-spin" />
                <span className="text-[11px] uppercase tracking-widest font-semibold">Carregando Super Admin...</span>
              </div>
            }
          >
            <SuperAdminPanel currentUser={currentUser} />
          </Suspense>
        </main>
      </div>
    );
  }

  if (
    photographerProfile?.requires_email_verification &&
    !currentUser?.emailVerified &&
    !emailVerifiedOverride
  ) {
    return (
      <EmailVerificationScreen
        email={currentUser?.email || photographerProfile?.email || ''}
        studioName={photographerProfile?.studio_name || photographerProfile?.nome || ''}
        onCheckVerified={handleCheckEmailVerified}
        onResendEmail={handleResendVerificationEmail}
        onLogout={handleAdminLogout}
      />
    );
  }

  const studioDisplayName = photographerProfile?.studio_name || photographerProfile?.nome || 'Meu Estúdio';
  const studioBrandColor = photographerProfile?.brand_color || '#1c1917';
  const storagePct = getStorageUsagePercent(storageUsedBytes, effectivePlan.storageLimitBytes);

  return (
    <div className="min-h-screen bg-[#F1EFEA] text-stone-800 flex flex-col font-sans selection:bg-stone-200">
      {/* Cabeçalho do Painel SaaS FOTOSELECAO */}
      <header className="sticky top-0 z-[50] bg-white/95 backdrop-blur-md border-b border-stone-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div
          onClick={() => setActiveTab('admin')}
          className="flex items-center gap-3 cursor-pointer"
        >
          {photographerProfile?.logo_url ? (
            <img
              src={photographerProfile.logo_url}
              alt={studioDisplayName}
              className="h-9 max-w-[130px] object-contain"
            />
          ) : (
            <div
              className="w-9 h-9 rounded-xl text-white flex items-center justify-center font-serif text-sm font-semibold shadow-sm"
              style={{ backgroundColor: studioBrandColor }}
            >
              FS
            </div>
          )}
          <div>
            <h1 className="font-serif text-base sm:text-lg font-semibold text-stone-900 leading-tight">
              {studioDisplayName}
            </h1>
            <p className="text-[10px] text-stone-400 uppercase tracking-widest leading-none">
              FOTO SELEÇÃO ·{' '}
              {effectivePlan.courtesy?.active
                ? `🎁 Cortesia ${effectivePlan.name} (${effectivePlan.courtesy.daysLeft}d)`
                : effectivePlan.billingMode === 'credits'
                ? 'Modo Créditos'
                : effectivePlan.billingMode === 'hybrid'
                ? `Híbrido · ${effectivePlan.name}`
                : `Plano ${effectivePlan.name}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {/* Medidor de Storage R2 / Saldo de Créditos do Fotógrafo */}
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            title="Ver detalhes do plano, créditos e armazenamento"
            className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-stone-50 border border-stone-200 hover:border-stone-300 transition-colors"
          >
            {effectivePlan.billingMode === 'credits' ? (
              <>
                <div className="text-left">
                  <div className="text-[10px] font-bold text-stone-800 leading-none">
                    🎟️ {effectivePlan.creditsBalance.toLocaleString('pt-BR')} créditos
                  </div>
                  <div className="text-[9px] text-stone-500 mt-1 leading-none">
                    {effectivePlan.creditsUsed.toLocaleString('pt-BR')} fotos enviadas
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-600 text-white">
                  Créditos
                </span>
              </>
            ) : (
              <>
                <div className="text-left">
                  <div className="text-[10px] font-semibold text-stone-700 leading-none">
                    {formatBytes(storageUsedBytes)} / {formatBytes(effectivePlan.storageLimitBytes)}
                  </div>
                  <div className="w-24 h-1.5 bg-stone-200 rounded-full overflow-hidden mt-1">
                    <div
                      className={`h-full rounded-full ${
                        storagePct >= 90 ? 'bg-red-500' : storagePct >= 70 ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ width: `${storagePct}%` }}
                    />
                  </div>
                </div>
                {effectivePlan.billingMode === 'hybrid' && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                    🎟️ {effectivePlan.creditsBalance.toLocaleString('pt-BR')}
                  </span>
                )}
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-900 text-white">
                  {effectivePlan.name}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            title="Abrir guia passo a passo de uso do sistema"
            className="px-3 py-1.5 rounded-xl border border-stone-300 bg-stone-50 hover:bg-stone-100 text-stone-800 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
          >
            <span aria-hidden="true">📖</span>
            <span>Guia de Uso</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSuggestionModal(true)}
            title="Enviar uma sugestão de melhoria para o sistema"
            className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
          >
            <span aria-hidden="true">💡</span>
            <span>Sugerir melhoria</span>
          </button>

          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="px-3 py-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold transition-colors"
          >
            Minha Marca & Plano
          </button>

          <button
            type="button"
            onClick={handleAdminLogout}
            className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold transition-colors"
          >
            Sair
          </button>
        </div>
      </header>

      <main className="flex-grow flex flex-col w-full">
        {photographerProfile?.account_status === 'suspended' ? (
          <div className="w-full max-w-lg mx-auto my-16 px-4">
            <div className="bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm">
              <div className="text-3xl mb-3">⛔</div>
              <h2 className="font-serif text-2xl text-stone-900 font-semibold">Conta Temporariamente Suspensa</h2>
              <p className="text-sm text-stone-600 mt-2">
                O acesso ao seu painel foi pausado pela administração da plataforma. Entre em contato com o suporte para reativar sua conta.
              </p>
              <button
                type="button"
                onClick={handleAdminLogout}
                className="mt-6 px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold"
              >
                Sair da conta
              </button>
            </div>
          </div>
        ) : activeTab === 'uploader' && activeEvent ? (
          <div className="w-full flex flex-col items-center justify-center py-6 px-4 animate-scale-in">
            <div className="w-full max-w-2xl bg-white border border-stone-200 border-b-0 rounded-t-xl px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[9px] uppercase tracking-widest text-stone-400 font-bold">Upload Ativo (Cloudflare R2)</span>
                <h3 className="font-serif text-lg text-stone-900 mt-0.5">{activeEvent.titulo}</h3>
              </div>
              <button
                onClick={() => setActiveTab('admin')}
                className="px-4 py-1.5 border border-stone-200 hover:bg-stone-50 text-stone-600 hover:text-stone-950 rounded text-[9px] font-bold uppercase tracking-widest transition-all"
              >
                Voltar ao Painel
              </button>
            </div>

            <Suspense
              fallback={
                <div className="w-full max-w-2xl bg-white border border-stone-200 rounded-b-xl py-16 flex flex-col items-center justify-center text-stone-500 gap-3">
                  <div className="w-6 h-6 border-2 border-stone-300 border-t-stone-800 rounded-full animate-spin" />
                  <span className="text-[11px] uppercase tracking-widest font-semibold">Carregando módulo de upload...</span>
                </div>
              }
            >
              <UploadQueue
                eventId={activeEvent.id}
                categories={activeEvent.categorias_fotos || ['Destaques', 'Preparativos', 'Cerimônia', 'Recepção']}
                existingPhotos={activeEvent.fotos || []}
                isTurmaMode={Boolean(activeEvent.modo_turma && effectivePlan.features.turmaMode)}
                turmaClients={clientes}
                linkedClientIds={activeEvent.clientes_permitidos || []}
                storageUsedBytes={storageUsedBytes}
                storageLimitBytes={effectivePlan.storageLimitBytes}
                billingMode={effectivePlan.billingMode}
                creditsBalance={effectivePlan.creditsBalance}
                allowFaceRecognition={Boolean(effectivePlan.features.faceRecognition && (effectivePlan.effectiveFaceQuotaRemaining || 0) > 0)}
                faceIndexLimit={effectivePlan.effectiveFaceQuotaLimit}
                faceIndexRemaining={effectivePlan.effectiveFaceQuotaRemaining}
                onOpenPlanModal={() => openProfileModal('plan-face')}
                onCreateClient={handleAddCliente}
                onAssignTurmaPhotosBatch={(payload) => handleAssignTurmaPhotosBatch(activeEvent.id, payload)}
                onUploadSuccess={handleUploadSuccess}
                onSaveFaceDescriptors={(entriesMap) => handleSaveFaceDescriptorsBatch(activeEvent.id, entriesMap)}
                onFinished={() => setActiveTab('admin')}
              />
            </Suspense>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="w-full max-w-5xl mx-auto py-24 flex flex-col items-center justify-center text-stone-500 gap-3">
                <div className="w-7 h-7 border-2 border-stone-300 border-t-stone-800 rounded-full animate-spin" />
                <span className="text-[11px] uppercase tracking-widest font-semibold">Carregando Painel...</span>
              </div>
            }
          >
            <AdminDashboard
              clientes={clientes}
              eventos={eventos}
              selecoes={selecoes}
              photographerProfile={photographerProfile}
              effectivePlan={effectivePlan}
              storageUsedBytes={storageUsedBytes}
              onOpenProfileModal={(tab) => openProfileModal(typeof tab === 'string' ? tab : 'brand')}
              onOpenSuggestionModal={() => setShowSuggestionModal(true)}
              onOpenGuideModal={() => setShowGuideModal(true)}
              externalSubTabRequest={guideSubTabRequest}
              onAddCliente={handleAddCliente}
              onDeleteCliente={handleDeleteCliente}
              onMergeDuplicateClients={handleMergeDuplicateClients}
              onAddEvento={handleAddEvento}
              onUpdateEvento={handleUpdateEvento}
              onAssociateClientToEvent={handleAssociateClientToEvent}
              onBatchImportFormaturaClients={handleBatchImportFormaturaClients}
              onSplitMergedSiblingsInTurma={handleSplitMergedSiblingsInTurma}
              onMigrateTurmaVisiveisToChunks={handleMigrateTurmaVisiveisToChunks}
              onSelectEventUpload={triggerEventUpload}
              onSelectEventView={triggerEventView}
              onConfirmPayment={handleConfirmPayment}
              onSyncMercadoPagoPayments={handleSyncMercadoPagoPayments}
              onDeleteEvento={handleDeleteEvento}
              onPurgeEventStorage={handlePurgeEventStorage}
              onMigrateEventToChunks={handleMigrateEventToChunks}
              onIndexEventFaces={handleIndexEventFaces}
              onClearEventFaces={handleClearEventFaces}
              onImportGalleriesIntoTurma={handleImportGalleriesIntoTurma}
              onUploadClientReferenceFace={handleUploadClientReferenceFace}
              onUpdateTurmaClientData={handleUpdateTurmaClientData}
              onUpdateTurmaGeneralPhotos={handleUpdateTurmaGeneralPhotos}
              onSaveTurmaDistribution={handleSaveTurmaDistribution}
              onReopenEvento={handleReopenEvento}
              onReopenAlbum={handleReopenAlbum}
              onToggleClientLockedPhotos={handleToggleClientLockedPhotos}
              onLogout={handleAdminLogout}
              onSetEventCover={handleSetEventCover}
              onDeleteEventPhoto={handleDeleteEventPhoto}
              onUpdatePhotoCategory={handleUpdatePhotoCategory}
              onBulkUpdatePhotosCategory={handleBulkUpdatePhotosCategory}
              onUnassociateClient={handleUnassociateClient}
              onUpdateClientSelectionLimit={handleUpdateClientSelectionLimit}
              onUpdateClientAlbumLimit={handleUpdateClientAlbumLimit}
              onUpdateClientSelectionExtras={handleUpdateClientSelectionExtras}
              contato={contato}
              onSaveContato={handleSaveContato}
              templateMensagem={templateMensagem}
              onSaveTemplateMensagem={handleSaveTemplateMensagem}
              templateAutocadastro={templateAutocadastro}
              onSaveTemplateAutocadastro={handleSaveTemplateAutocadastro}
              categoriasGaleria={categoriasGaleria}
              onSaveCategoriasGaleria={handleSaveCategoriasGaleria}
              activityLogs={activityLogs}
              onDeleteActivityLog={handleDeleteActivityLog}
              onClearAllActivityLogs={handleClearAllActivityLogs}
            />
          </Suspense>
        )}
      </main>

      {showProfileModal && (
        <PhotographerProfileModal
          profile={photographerProfile}
          storageUsedBytes={storageUsedBytes}
          dynamicPlanList={dynamicCatalog.planList}
          dynamicCreditPacks={dynamicCatalog.creditPacks}
          dynamicFaceCreditPacks={dynamicCatalog.faceCreditPacks}
          initialTab={profileModalInitialTab}
          onSaveProfile={handleSavePhotographerProfile}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showSuggestionModal && (
        <FeatureSuggestionModal
          currentUser={currentUser}
          photographerProfile={photographerProfile}
          planName={effectivePlan.name}
          brandName={platformConfig?.brandName || 'FotoSeleção'}
          onClose={() => setShowSuggestionModal(false)}
        />
      )}

      {showGuideModal && (
        <PhotographerGuideModal
          brandName={platformConfig?.brandName || 'FotoSeleção'}
          photographerProfile={photographerProfile}
          clientesCount={clientes.length}
          eventosCount={eventos.length}
          onNavigateTab={(tab) => {
            setActiveTab('admin');
            setGuideSubTabRequest({ tab, ts: Date.now() });
          }}
          onOpenProfileModal={(tab) => openProfileModal(tab || 'brand')}
          onOpenSuggestionModal={() => setShowSuggestionModal(true)}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </div>
  );
}

function ClientAccessPortal({ event, initialClient = null, onCheckEmail, onAccessSuccess, onBack, onAddCliente, onAssociateClientToEvent, onLogRegister }) {
  const allowAutoRegister = event?.permitir_auto_cadastro !== false;
  const [tab, setTab] = useState(initialClient ? 'login' : (allowAutoRegister ? 'register' : 'login')); // 'register' | 'login'
  const [email, setEmail] = useState(initialClient?.email || '');
  const [name, setName] = useState(initialClient?.nome || '');
  const [phone, setPhone] = useState(initialClient?.telefone || '');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState(initialClient ? 'password' : 'form'); // 'form' | 'password'
  const [matchedClient, setMatchedClient] = useState(initialClient || null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialClient) {
      setEmail(initialClient.email || '');
      setName(initialClient.nome || '');
      setPhone(initialClient.telefone || '');
      setMatchedClient(initialClient);
      setTab('login');
      setStep('password');
    }
  }, [initialClient]);

  // Formatação automática amigável para telefone brasileiro (XX) XXXXX-XXXX
  const handlePhoneChange = (val) => {
    const raw = val.replace(/\D/g, '');
    let formatted = raw;
    if (raw.length > 2 && raw.length <= 6) {
      formatted = `(${raw.slice(0, 2)}) ${raw.slice(2)}`;
    } else if (raw.length > 6 && raw.length <= 10) {
      formatted = `(${raw.slice(0, 2)}) ${raw.slice(2, 6)}-${raw.slice(6)}`;
    } else if (raw.length > 10) {
      formatted = `(${raw.slice(0, 2)}) ${raw.slice(2, 7)}-${raw.slice(7, 11)}`;
    }
    setPhone(formatted);
  };

  // Submissão do Autocadastro Rápido (Nome, E-mail, Telefone)
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!name.trim() || !email.trim() || !phone.trim()) {
      setError('Por favor, preencha todos os campos obrigatórios (Nome, E-mail e Telefone).');
      return;
    }

    if (event.acesso_restrito && !password.trim()) {
      setError('Esta galeria exige uma senha. Por favor, defina sua senha de acesso.');
      return;
    }

    setIsSubmitting(true);
    try {
      const trimmedEmail = email.trim().toLowerCase();

      // 1. Verifica se já existe um cliente com este e-mail OU telefone (evita cadastros repetidos)
      const existingClient = await onCheckEmail(trimmedEmail, phone.trim());
      if (existingClient) {
        // Já possui cadastro no sistema
        onAssociateClientToEvent(event.id, existingClient.id);

        if (event.acesso_restrito) {
          setMatchedClient(existingClient);
          setTab('login');
          setStep('password');
          setError('Seu e-mail já está cadastrado. Digite sua senha de acesso para continuar.');
          return;
        } else {
          onAccessSuccess(existingClient);
          return;
        }
      }

      // 2. Criação do novo cliente
      const newClient = onAddCliente({
        nome: name.trim(),
        email: trimmedEmail,
        telefone: phone.trim(),
        senha: event.acesso_restrito ? password.trim() : '',
        origem: 'autocadastro',
        createdAt: new Date().toISOString()
      });

      if (newClient && newClient.id) {
        onAssociateClientToEvent(event.id, newClient.id);
        if (onLogRegister) onLogRegister(newClient);
        onAccessSuccess(newClient);
      } else {
        setError('Não foi possível concluir o cadastro. Tente novamente.');
      }
    } catch (err) {
      console.error("[PORTAL REGISTER ERROR]", err);
      setError('Erro ao realizar cadastro: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submissão de Login para quem já tem cadastro
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email.trim()) return;

    const trimmedEmail = email.trim().toLowerCase();
    setIsSubmitting(true);

    try {
      const foundClient = await onCheckEmail(trimmedEmail);

      if (foundClient) {
        setMatchedClient(foundClient);
        const isPermitted = (event.clientes_permitidos || []).includes(foundClient.id) || event.id_cliente === foundClient.id;

        if (isPermitted || allowAutoRegister) {
          if (!isPermitted) {
            onAssociateClientToEvent(event.id, foundClient.id);
          }

          if (event.acesso_restrito) {
            setStep('password');
          } else {
            onAccessSuccess(foundClient);
          }
        } else {
          setError('Este e-mail não tem permissão para acessar esta galeria. Solicite liberação ao fotógrafo.');
        }
      } else {
        if (allowAutoRegister) {
          setTab('register');
          setError('E-mail não encontrado. Preencha seus dados para criar seu acesso.');
        } else {
          setError('E-mail não cadastrado para esta galeria. Entre em contato com o fotógrafo.');
        }
      }
    } catch (err) {
      console.error("[PORTAL LOGIN SUBMIT ERROR]", err);
      setError('Erro ao validar acesso. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submissão de Senha (quando o evento é restrito por senha)
  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (!matchedClient) return;

    const passwordMatch = String(matchedClient.senha || '').trim() === String(password || '').trim();

    if (passwordMatch) {
      onAccessSuccess(matchedClient);
    } else {
      setError('Senha de acesso incorreta. Verifique e tente novamente.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col justify-between text-stone-900 font-sans selection:bg-stone-200">
      {/* Top Header Mode indicator */}
      <div className="bg-stone-100 border-b border-stone-200 px-6 py-2.5 flex items-center justify-between text-xs text-stone-500">
        <span className="font-medium">Galeria &bull; <strong className="text-stone-700">{event.titulo}</strong></span>
        <button onClick={onBack} className="underline hover:text-stone-900 font-bold uppercase tracking-wider text-[10px]">
          [ Voltar para Portfólio ]
        </button>
      </div>

      <div className="flex-grow flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-stone-200 shadow-xl rounded-2xl overflow-hidden animate-scale-in">
          {/* Decorative Cover Header */}
          <div className="relative h-28 bg-stone-900 flex flex-col items-center justify-center text-center px-4">
            <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1519741497674-611481863552?q=80&w=600')] bg-cover bg-center brightness-[0.35]" />
            <span className="relative z-10 text-[9px] font-bold uppercase tracking-[0.25em] text-stone-300">Seleção de Fotos</span>
            <h2 className="relative z-10 font-serif-editorial text-lg text-white font-normal mt-0.5 truncate max-w-xs">{event.titulo}</h2>
          </div>

          <div className="p-6 sm:p-8 space-y-4">
            {step === 'password' ? (
              /* Passo de Verificação de Senha */
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div className="text-center">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Segurança</span>
                  <h3 className="font-serif-editorial text-xl font-normal text-stone-850 mt-1">Galeria Restrita</h3>
                  <p className="text-xs text-stone-400 mt-1">
                    Olá, <strong>{matchedClient?.nome}</strong>! Digite sua senha para entrar.
                  </p>
                </div>

                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-650 text-center animate-fade-in">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-[9px] font-bold uppercase tracking-widest text-stone-500 mb-1.5">
                    Senha de Acesso
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full px-4 py-2 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-900 bg-stone-50/30"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => { setStep('form'); setPassword(''); setError(''); }}
                    className="w-1/3 py-2.5 border border-stone-200 hover:bg-stone-50 text-stone-600 rounded-lg text-xs font-bold uppercase tracking-wider transition-all"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    className="w-2/3 py-2.5 bg-stone-900 hover:bg-stone-850 text-white rounded-lg text-xs font-bold uppercase tracking-widest transition-all shadow"
                  >
                    Acessar Galeria
                  </button>
                </div>
              </form>
            ) : (
              /* Formulário Principal: Abas de Autocadastro e Já Sou Cadastrado */
              <>
                {/* Abas Alternáveis se o evento permitir autocadastro */}
                {allowAutoRegister && (
                  <div className="flex border border-stone-200 rounded-xl p-1 bg-stone-100/70 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => { setTab('register'); setError(''); }}
                      className={`flex-1 py-1.5 rounded-lg transition-all text-center text-[10px] font-bold uppercase tracking-wider ${
                        tab === 'register'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      Autocadastro Rápido
                    </button>
                    <button
                      type="button"
                      onClick={() => { setTab('login'); setError(''); }}
                      className={`flex-1 py-1.5 rounded-lg transition-all text-center text-[10px] font-bold uppercase tracking-wider ${
                        tab === 'login'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      Já sou cadastrado
                    </button>
                  </div>
                )}

                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-650 text-center animate-fade-in">
                    {error}
                  </div>
                )}

                {tab === 'register' && allowAutoRegister ? (
                  /* Formulário de Autocadastro Rápido */
                  <form onSubmit={handleRegisterSubmit} className="space-y-3 pt-1">
                    <div className="text-center mb-3">
                      <h3 className="font-serif-editorial text-lg text-stone-900">Cadastre-se para escolher suas fotos</h3>
                      <p className="text-[11px] text-stone-400 mt-1">Preencha seus dados rápidos para salvar suas escolhas de fotos.</p>
                    </div>

                    <div>
                      <label className="block text-[9px] font-bold uppercase tracking-widest text-stone-500 mb-1">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ex: Beatriz Martins"
                        className="w-full px-3.5 py-2 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-900 bg-stone-50/30"
                      />
                    </div>

                    <div>
                      <label className="block text-[9px] font-bold uppercase tracking-widest text-stone-500 mb-1">
                        E-mail *
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu-email@exemplo.com"
                        className="w-full px-3.5 py-2 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-900 bg-stone-50/30"
                      />
                    </div>

                    <div>
                      <label className="block text-[9px] font-bold uppercase tracking-widest text-stone-500 mb-1">
                        Telefone / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        placeholder="(11) 98888-7777"
                        className="w-full px-3.5 py-2 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-900 bg-stone-50/30"
                      />
                    </div>

                    {event.acesso_restrito && (
                      <div>
                        <label className="block text-[9px] font-bold uppercase tracking-widest text-stone-500 mb-1">
                          Definir Senha de Acesso *
                        </label>
                        <input
                          type="password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Crie sua senha"
                          className="w-full px-3.5 py-2 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-900 bg-stone-50/30"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-2.5 bg-stone-900 hover:bg-stone-850 disabled:bg-stone-400 text-white rounded-lg text-xs font-bold uppercase tracking-widest transition-all shadow mt-2 flex items-center justify-center gap-1.5"
                    >
                      {isSubmitting ? 'Cadastrando...' : 'Cadastrar e Escolher Fotos →'}
                    </button>

                    <div className="text-center pt-2">
                      <button
                        type="button"
                        onClick={() => { setTab('login'); setError(''); }}
                        className="text-[10px] text-stone-400 hover:text-stone-700 underline font-medium"
                      >
                        Já possui acesso? Entrar com e-mail
                      </button>
                    </div>
                  </form>
                ) : (
                  /* Formulário de Identificação / Login Existente */
                  <form onSubmit={handleLoginSubmit} className="space-y-3.5 pt-1">
                    <div className="text-center mb-3">
                      <h3 className="font-serif-editorial text-lg text-stone-900">Identifique-se</h3>
                      <p className="text-[11px] text-stone-400 mt-1">Informe seu e-mail para abrir a galeria e continuar suas escolhas.</p>
                    </div>

                    <div>
                      <label className="block text-[9px] font-bold uppercase tracking-widest text-stone-500 mb-1.5">
                        E-mail Cadastrado
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu-email@exemplo.com"
                        className="w-full px-3.5 py-2 border border-stone-200 rounded-lg text-xs focus:outline-none focus:border-stone-900 bg-stone-50/30"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-2.5 bg-stone-900 hover:bg-stone-850 disabled:bg-stone-400 text-white rounded-lg text-xs font-bold uppercase tracking-widest transition-all shadow mt-2 flex items-center justify-center gap-1.5"
                    >
                      {isSubmitting ? 'Verificando...' : 'Acessar Galeria →'}
                    </button>

                    {allowAutoRegister && (
                      <div className="text-center pt-2">
                        <button
                          type="button"
                          onClick={() => { setTab('register'); setError(''); }}
                          className="text-[10px] text-stone-400 hover:text-stone-700 underline font-medium"
                        >
                          Primeira vez aqui? Fazer autocadastro rápido
                        </button>
                      </div>
                    )}
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Footer Branding */}
      <div className="py-3 text-center text-[10px] text-stone-400 font-sans border-t border-stone-200/50">
        Wilkson Fotografias &copy; {new Date().getFullYear()} &bull; Todos os direitos reservados.
      </div>
    </div>
  );
}
