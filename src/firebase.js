/**
 * Firebase Client SDK Initialization & Services
 * Project: mereb-f3bdd (App ID: 1:779344942551:web:f7be038e3088049944e792)
 * Provides Firebase Authentication (GitHub) and Cloud Firestore.
 */

import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  signOut,
  GithubAuthProvider,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  limit,
  addDoc
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: "AIzaSyBT_mlAljttT8iSGDykS1Pcl5ENi8ZA7JM",
  authDomain: "mereb-f3bdd.firebaseapp.com",
  projectId: "mereb-f3bdd",
  storageBucket: "mereb-f3bdd.firebasestorage.app",
  messagingSenderId: "779344942551",
  appId: "1:779344942551:web:f7be038e3088049944e792",
  measurementId: "G-X09K6B8TNF"
};

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);

// Initialize Firebase Auth & Firestore
export const auth = getAuth(app);
export const db = getFirestore(app);

// GitHub Auth Provider
export const githubProvider = new GithubAuthProvider();
githubProvider.addScope('read:user');
githubProvider.addScope('user:email');

/**
 * Sign in with GitHub via popup modal
 */
export async function signInWithGithub() {
  try {
    const result = await signInWithPopup(auth, githubProvider);
    return { user: result.user, error: null };
  } catch (error) {
    console.error('Firebase GitHub sign-in error:', error);
    return { user: null, error };
  }
}

/**
 * Sign out current user
 */
export async function signOutUser() {
  try {
    await signOut(auth);
    return { success: true };
  } catch (error) {
    console.error('Firebase sign-out error:', error);
    return { success: false, error };
  }
}

export {
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  limit,
  addDoc
};
