import fs from 'node:fs';
import path from 'node:path';

export const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

export interface FirebasePublicConfig {
  projectId: string;
  apiKey: string;
  authDomain: string;
}

export function getPort(): number {
  const parsed = Number(process.env.PORT);
  // AI Studio preview requires port 3000 in dev; honor explicit PORT only in production if needed, defaulting to 3000
  if (process.env.NODE_ENV === 'production' && Number.isInteger(parsed) && parsed > 0) {
    return parsed;
  }
  return 3000;
}

export function getGoogleMapsApiKey(): string | undefined {
  return (
    process.env.GOOGLE_MAPS_PLATFORM_KEY?.trim() ||
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    undefined
  );
}

export function getConfiguredAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  return raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function getFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Partial<FirebasePublicConfig>;
    const pid = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!pid || pid === 'remixed-project-id') return null;
    return pid;
  } catch {
    return null;
  }
}
