import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase.ts';

// Held strictly in JS memory (never localStorage) per security guidelines
let inMemoryToken: string | null = null;

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export async function ensureAuthenticatedSession(): Promise<string> {
  if (inMemoryToken) {
    return inMemoryToken;
  }
  if (auth.currentUser) {
    const firebaseToken = await auth.currentUser.getIdToken();
    inMemoryToken = firebaseToken;
    return firebaseToken;
  }
  const res = await fetch('/api/auth/demo-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error('Failed to initialize demonstration workspace session.');
  }
  const data = await res.json();
  inMemoryToken = data.token;
  return data.token;
}

export async function signInWithGooglePopup(): Promise<{
  token: string;
  email: string | null;
  displayName: string | null;
}> {
  const result = await signInWithPopup(auth, googleAuthProvider);
  const idToken = await result.user.getIdToken();
  inMemoryToken = idToken;
  return {
    token: idToken,
    email: result.user.email,
    displayName: result.user.displayName,
  };
}

export async function signOutToDemoSession(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // Ignore if not signed into Firebase
  }
  inMemoryToken = null;
  await ensureAuthenticatedSession();
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await ensureAuthenticatedSession();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    ...((options.headers as Record<string, string>) || {}),
  };

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed with status ${response.status}`);
  }
  return payload as T;
}
