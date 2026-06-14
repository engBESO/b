// ═══════════════════════════════════════════════════════════════
// ⚙️ firebase-config.js — إعداد Firebase
// ═══════════════════════════════════════════════════════════════
// ⚠️ اكتب بياناتك من Firebase Console هنا ⚠️
//   https://console.firebase.google.com → Project Settings → Your apps → Firebase SDK snippet
// ═══════════════════════════════════════════════════════════════

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// ↓↓↓ ضع بيانات مشروعك هنا ↓↓↓
const firebaseConfig = {
  apiKey: "AIzaSyAmk7gx21RxMMpgr7QQOR3D8CM83G40sRI",
  authDomain: "tameem-c59fb.firebaseapp.com",
  projectId: "tameem-c59fb",
  storageBucket: "tameem-c59fb.firebasestorage.app",
  messagingSenderId: "189812176993",
  appId: "1:189812176993:web:1e7e6e6968a849b495d220",
  measurementId: "G-S8TJKV6491"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const storage = getStorage(app);
