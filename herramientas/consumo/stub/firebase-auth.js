// Stub de Firebase Auth para medir consumo (no es parte de la app). Usuario actual: window.__USER (uid) o null.
const yo = () => (window.__USER ? { uid: window.__USER, displayName: '', getIdToken: async () => 'tk-' + window.__USER } : null);
export function getAuth() { return { get currentUser() { return yo(); } }; }
export function onAuthStateChanged(a, cb) { setTimeout(() => cb(yo()), 0); return () => {}; }
export class GoogleAuthProvider { setCustomParameters() {} }
export async function signOut() { window.__USER = null; }
export async function signInWithEmailAndPassword(a, email) { window.__USER = email.split('@')[0]; return { user: yo() }; }
export async function createUserWithEmailAndPassword(a, email) { window.__USER = email.split('@')[0]; return { user: yo() }; }
export async function signInWithPopup() { throw Object.assign(new Error('x'), { code: 'popup-closed-by-user' }); }
export async function signInWithRedirect() {}
export async function sendPasswordResetEmail() {}
