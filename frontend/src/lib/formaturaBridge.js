import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";
import {
  getFirestore,
  collection,
  getDocs,
  doc,
  updateDoc
} from "firebase/firestore";

const FORMATURA_APP_NAME = "formaturaProBridge";

// Configuração da ponte opcional Formatura Pro (definir via variáveis VITE_FORMATURA_FIREBASE_* na Vercel)
const formaturaFirebaseConfig = {
  apiKey: import.meta.env.VITE_FORMATURA_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FORMATURA_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FORMATURA_FIREBASE_PROJECT_ID || "",
  storageBucket: import.meta.env.VITE_FORMATURA_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: import.meta.env.VITE_FORMATURA_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FORMATURA_FIREBASE_APP_ID || ""
};

let formaturaApp = null;
let formaturaAuth = null;
let formaturaDb = null;

function ensureFormaturaFirebase() {
  if (!formaturaFirebaseConfig.apiKey || !formaturaFirebaseConfig.projectId) {
    throw new Error("Integração Formatura Pro não configurada (defina VITE_FORMATURA_FIREBASE_* nas variáveis de ambiente).");
  }
  if (formaturaApp && formaturaAuth && formaturaDb) {
    return { app: formaturaApp, auth: formaturaAuth, db: formaturaDb };
  }
  const existing = getApps().find((a) => a.name === FORMATURA_APP_NAME);
  formaturaApp = existing
    ? getApp(FORMATURA_APP_NAME)
    : initializeApp(formaturaFirebaseConfig, FORMATURA_APP_NAME);
  formaturaAuth = getAuth(formaturaApp);
  formaturaDb = getFirestore(formaturaApp);
  return { app: formaturaApp, auth: formaturaAuth, db: formaturaDb };
}

export function getFormaturaCurrentUser() {
  const { auth } = ensureFormaturaFirebase();
  return auth.currentUser;
}

export function subscribeFormaturaAuth(callback) {
  const { auth } = ensureFormaturaFirebase();
  return onAuthStateChanged(auth, callback);
}

export async function signInFormatura(email, password) {
  const { auth } = ensureFormaturaFirebase();
  const cleanEmail = String(email || "").trim();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return cred.user;
}

export async function signOutFormatura() {
  const { auth } = ensureFormaturaFirebase();
  await signOut(auth);
}

export async function fetchFormaturaData(uid) {
  if (!uid) throw new Error("Usuário não autenticado no Formatura Pro.");
  const { db } = ensureFormaturaFirebase();

  const [turmasSnap, alunosSnap, pacotesSnap, contratosSnap] = await Promise.all([
    getDocs(collection(db, `users/${uid}/turmas`)),
    getDocs(collection(db, `users/${uid}/alunos`)),
    getDocs(collection(db, `users/${uid}/pacotes_formatura`)).catch(() => null),
    getDocs(collection(db, `users/${uid}/contratos_gerados`)).catch(() => null)
  ]);

  const turmas = turmasSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));

  const alunos = alunosSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));

  const pacotes = pacotesSnap
    ? pacotesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    : [];

  const contratos = contratosSnap
    ? contratosSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    : [];

  return { turmas, alunos, pacotes, contratos };
}

export async function syncGalleryLinkToFormatura(uid, alunoId, { linkGaleria, senhaGaleria } = {}) {
  if (!uid || !alunoId) return;
  const { db } = ensureFormaturaFirebase();
  const payload = {};
  if (linkGaleria !== undefined) payload.linkGaleria = linkGaleria;
  if (senhaGaleria !== undefined) payload.senhaGaleria = senhaGaleria;
  if (Object.keys(payload).length === 0) return;
  await updateDoc(doc(db, `users/${uid}/alunos/${alunoId}`), payload);
}
