// ============================================================
//  CONFIGURACIÓN DE FIREBASE  —  rellena con los datos de TU proyecto
//  Consola de Firebase -> ⚙️ Configuración del proyecto -> Tus apps -> Web
//  (También puedes dejar esto y pasar las claves como variables VITE_* al compilar.)
// ============================================================
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const env = import.meta.env || {};
export const firebaseConfig = {
  apiKey: env.VITE_FB_API_KEY || "REEMPLAZA_API_KEY",
  authDomain: env.VITE_FB_AUTH_DOMAIN || "TU-PROYECTO.firebaseapp.com",
  projectId: env.VITE_FB_PROJECT_ID || "TU-PROYECTO",
  storageBucket: env.VITE_FB_STORAGE_BUCKET || "TU-PROYECTO.appspot.com",
  messagingSenderId: env.VITE_FB_SENDER_ID || "0000000000",
  appId: env.VITE_FB_APP_ID || "1:0000000000:web:xxxxxxxx",
};

export const CONFIG_OK = !/REEMPLAZA/.test(firebaseConfig.apiKey);

let app = null, auth = null, db = null, storage = null;
if (CONFIG_OK) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);
}
export { app, auth, db, storage };
