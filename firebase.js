import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCRNBMELiBGGN9BhtyyDJ8rR7nabVg0q0s",
  authDomain: "skillsync-16c69.firebaseapp.com",
  projectId: "skillsync-16c69",
  storageBucket: "skillsync-16c69.firebasestorage.app",
  messagingSenderId: "33279907740",
  appId: "1:33279907740:web:5c6b2e61bc1fe181cd9a59"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);