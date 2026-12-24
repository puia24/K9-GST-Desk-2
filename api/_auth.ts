import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface FirebaseAppletConfig {
  projectId?: string;
}

function resolveFirebaseProjectId(): string {
  const candidates: string[] = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(currentDir, '..', 'firebase-applet-config.json'));
  } catch {
    // Ignore if import.meta.url is unavailable in a bundled runtime
  }

  for (const configPath of candidates) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as FirebaseAppletConfig;
      const pid = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
      if (pid && pid !== 'remixed-project-id') {
        return pid;
      }
    } catch {
      // Try next candidate
    }
  }

  const envPid = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    ''
  ).trim();
  if (envPid && envPid !== 'remixed-project-id') {
    return envPid;
  }

  return '';
}

function getFirebaseAdminApp(): App | null {
  const projectId = resolveFirebaseProjectId();
  if (!projectId) {
    return null;
  }
  return getApps().length ? getApp() : initializeApp({ projectId });
}

export type VerifyCallerResult =
  | { ok: true; uid: string; email: string }
  | { ok: false; status: number; error: string };

export async function verifyFirebaseCaller(
  req: Pick<IncomingMessage, 'headers'>
): Promise<VerifyCallerResult> {
  const rawHeader = req.headers.authorization;
  const authHeader = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const match =
    typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
  const idToken = match?.[1]?.trim() ?? '';

  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Please sign in with Google to use AI document scanning.',
    };
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return {
      ok: false,
      status: 500,
      error: 'Firebase authentication is not configured on the server.',
    };
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (decoded.email_verified !== true || !email) {
      return {
        ok: false,
        status: 403,
        error: 'A verified Google email account is required to use AI document scanning.',
      };
    }
    return {
      ok: true,
      uid: decoded.uid,
      email,
    };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Your sign-in session has expired or is invalid. Please refresh or sign in again.',
    };
  }
}
