import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { adminUpdateUser } from './curriculumService.ts';
import { auth as primaryAuth } from './firebase.ts';

const SECONDARY_APP_NAME = 'skillx_account_provisioner';

function getSecondaryFirebase(): { app: FirebaseApp; auth: Auth; db: Firestore } {
  const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  const secondaryApp = existing || initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  return {
    app: secondaryApp,
    auth: getAuth(secondaryApp),
    db: getFirestore(secondaryApp, firebaseConfig.firestoreDatabaseId),
  };
}

export function generateSecurePassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%';
  const all = upper + lower + digits;

  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);

  const pick = (pool: string, n: number) => pool[n % pool.length];
  const chars = [
    'S',
    'x',
    pick(symbols, bytes[0]),
    pick(digits, bytes[1]),
    pick(digits, bytes[2]),
    pick(digits, bytes[3]),
    pick(upper, bytes[4]),
    pick(lower, bytes[5]),
    pick(all, bytes[6]),
    pick(digits, bytes[7]),
  ];
  return chars.join('');
}

export function suggestStudentEmail(name: string, className: string, domain: string): string {
  const cleanDomain = (domain || 'skillxjunior.in')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9.-]/g, '') || 'skillxjunior.in';

  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join('.');

  const gradeMatch = className.match(/\d+/);
  const gradeTag = gradeMatch ? `.c${gradeMatch[0]}` : '';
  const bytes = new Uint16Array(1);
  crypto.getRandomValues(bytes);
  const suffix = String(100 + (bytes[0] % 900));

  const localPart = `${slug || 'student'}${gradeTag}.${suffix}`;
  return `${localPart}@${cleanDomain}`;
}

export function mapProvisionAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Email already registered. Use a unique email address.';
    case 'auth/invalid-email':
      return 'Invalid email format.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/operation-not-allowed':
      return 'Enable Email/Password sign-in in Firebase Console → Authentication → Sign-in method.';
    case 'auth/too-many-requests':
      return 'Too many requests — wait a minute and retry.';
    case 'auth/network-request-failed':
      return 'Network error. Check internet connection and retry.';
    default:
      return err instanceof Error ? err.message : 'Could not create account.';
  }
}

export interface ProvisionAccountInput {
  name: string;
  email: string;
  password: string;
  classId: string;
  role: 'student' | 'teacher';
  sendVerification?: boolean;
}

export interface ProvisionAccountResult {
  success: boolean;
  uid?: string;
  name: string;
  email: string;
  password: string;
  classId: string;
  role: 'student' | 'teacher';
  rolePromoted?: boolean;
  verificationSent?: boolean;
  error?: string;
}

/**
 * Creates a real Firebase Auth account + Firestore profile via a secondary Firebase App
 * so the currently signed-in Admin/Teacher is never logged out.
 */
export async function createAccountByAdmin(
  input: ProvisionAccountInput
): Promise<ProvisionAccountResult> {
  const name = input.name.trim().slice(0, 120);
  const email = input.email.trim().toLowerCase().slice(0, 200);
  const password = input.password;
  const classId = (input.classId || 'class_4').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'class_4';
  const role: 'student' | 'teacher' = input.role === 'teacher' ? 'teacher' : 'student';

  if (!name) {
    return { success: false, name, email, password, classId, role, error: 'Student name is required.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, name, email, password, classId, role, error: 'Enter a valid email address.' };
  }
  if (password.length < 6) {
    return { success: false, name, email, password, classId, role, error: 'Password must be at least 6 characters.' };
  }

  const { auth: secondaryAuth, db: secondaryDb } = getSecondaryFirebase();
  let createdUid = '';
  let verificationSent = false;
  let rolePromoted = role === 'student';

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    createdUid = cred.user.uid;

    await updateProfile(cred.user, { displayName: name }).catch(() => undefined);

    // Create profile while signed in as the new user (satisfies firestore.rules users/{uid} create policy)
    await setDoc(doc(secondaryDb, 'users', createdUid), {
      uid: createdUid,
      name,
      email,
      role: 'student',
      classId,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.sendVerification || role === 'teacher') {
      await sendEmailVerification(cred.user)
        .then(() => {
          verificationSent = true;
        })
        .catch(() => undefined);
    }

    await signOut(secondaryAuth).catch(() => undefined);

    // If an admin requested a teacher account, promote using the primary Admin session
    if (role === 'teacher') {
      try {
        await adminUpdateUser(createdUid, { role: 'teacher' });
        rolePromoted = true;
      } catch {
        rolePromoted = false;
      }
    }

    return {
      success: true,
      uid: createdUid,
      name,
      email,
      password,
      classId,
      role,
      rolePromoted,
      verificationSent,
    };
  } catch (err) {
    await signOut(secondaryAuth).catch(() => undefined);
    return {
      success: false,
      uid: createdUid || undefined,
      name,
      email,
      password,
      classId,
      role,
      error: mapProvisionAuthError(err),
    };
  }
}

export async function sendPasswordResetToUser(email: string): Promise<void> {
  await sendPasswordResetEmail(primaryAuth, email.trim());
}

export function getAppLoginUrl(): string {
  if (typeof window === 'undefined') return 'https://lessonplantool.vercel.app';
  return `${window.location.origin}/#top`;
}

export function buildCredentialsShareMessage(params: {
  name: string;
  email: string;
  password?: string;
  className: string;
  role: string;
  loginUrl?: string;
}): string {
  const url = params.loginUrl || getAppLoginUrl();
  const roleLabel = params.role === 'teacher' ? 'Teacher' : 'Student';
  const lines = [
    `Hello ${params.name},`,
    '',
    `Your NATTON SkillX Junior (${roleLabel}) account is ready!`,
    `Class: ${params.className}`,
    `Login Link: ${url}`,
    `Username (Email): ${params.email}`,
  ];
  if (params.password) {
    lines.push(`Password: ${params.password}`);
  } else {
    lines.push(`Password: Use the password shared with you or click "Forgot password?" on the Sign In screen.`);
  }
  lines.push('');
  lines.push('Click "Start Learning" → Sign In and enter your username (email) and password.');
  if (params.role === 'teacher') {
    lines.push('Note: Please verify your email inbox once to activate Teacher Panel access.');
  }
  return lines.join('\n');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      textarea.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
