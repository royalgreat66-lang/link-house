import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

// From Firebase console > Project settings > Your apps.
// These values are meant to be public. Access is controlled by firestore.rules.
const firebaseConfig = {
    apiKey: 'AIzaSyD5EOkRWULeSIp0IMmPhWAUjHwe0wd6ld8',
    authDomain: 'link-house-3247b.firebaseapp.com',
    projectId: 'link-house-3247b',
    storageBucket: 'link-house-3247b.firebasestorage.app',
    messagingSenderId: '34114073565',
    appId: '1:34114073565:web:c198055d0e37b60f49bc34'
};

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

const app = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;

export const auth = app ? getAuth(app) : null;
export const db = app ? initializeFirestore(app, { ignoreUndefinedProperties: true }) : null;
