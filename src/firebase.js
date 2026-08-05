import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, signInAnonymously } from 'firebase/auth'; // ye 2 line nayi

const firebaseConfig = {
  apiKey: "AIzaSyDiHWXwZPlF4iSN2YVVYy2sUfludL-WSco",
  authDomain: "pahechhan-app-77.firebaseapp.com",
  projectId: "pahechhan-app-77",
  storageBucket: "pahechhan-app-77.firebasestorage.app",
  messagingSenderId: "117134277301",
  appId: "1:117134277301:web:ea11372c27714d3aa69cfc",
  measurementId: "G-MEEG130T4M"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app); // ye nayi line

// bina login ke app chale isliye
signInAnonymously(auth).catch((error) => console.error(error));