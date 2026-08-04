import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDbnlpZVWqWPeoiEylWfxpmuYfxKfIhbK4',
  authDomain: 'pahchaan-cc33a.firebaseapp.com',
  projectId: 'pahchaan-cc33a',
  storageBucket: 'pahchaan-cc33a.firebasestorage.app',
  messagingSenderId: '257531997876',
  appId: '1:257531997876:web:98e32344d68c7acd5471e1',
};
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
