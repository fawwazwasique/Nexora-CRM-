import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

export type DemoRoleId = 'admin' | 'manager' | 'staff';

const ROLE_STORAGE_KEY = 'nexora_active_role';

export function getActiveDemoRole(): DemoRoleId | null {
  try {
    const val = window.localStorage.getItem(ROLE_STORAGE_KEY);
    if (val === 'admin' || val === 'manager' || val === 'staff') return val;
    return null;
  } catch {
    return null;
  }
}

export function setActiveDemoRole(role: DemoRoleId): void {
  try {
    window.localStorage.setItem(ROLE_STORAGE_KEY, role);
  } catch {}
}

export function clearActiveDemoRole(): void {
  try {
    window.localStorage.removeItem(ROLE_STORAGE_KEY);
  } catch {}
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const demoRole = getActiveDemoRole();

  if (demoRole) {
    headers.set('X-Nexora-Role', demoRole);
  } else {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Please choose a role to enter NEXORA.');
    }
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
