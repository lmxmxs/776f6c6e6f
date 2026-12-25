// @PATH: /src/lib/admin/auth.ts
// @PROJECT: 112358 (Fraktale Galeria)
// Admin authentication utilities

import type { AstroCookies } from 'astro';
import { createHash, timingSafeEqual } from 'crypto';

const SESSION_COOKIE = 'admin_session';
const SESSION_DURATION = 24 * 60 * 60 * 1000; // 24 hours

interface AdminSession {
  authenticated: boolean;
  expiresAt: number;
}

/**
 * Verify admin password (timing-safe).
 * Throws when ADMIN_PASSWORD is missing or empty (fail-closed, checked per call).
 */
export function verifyPassword(password: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    throw new Error('ADMIN_PASSWORD env variable is not set - admin login is disabled');
  }
  const a = createHash('sha256').update(password).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Create admin session
 */
export function createSession(cookies: AstroCookies): void {
  const session: AdminSession = {
    authenticated: true,
    expiresAt: Date.now() + SESSION_DURATION
  };

  cookies.set(SESSION_COOKIE, JSON.stringify(session), {
    path: '/',
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: 'strict',
    maxAge: SESSION_DURATION / 1000
  });
}

/**
 * Check if admin is authenticated
 */
export function isAuthenticated(cookies: AstroCookies): boolean {
  const sessionCookie = cookies.get(SESSION_COOKIE);

  if (!sessionCookie) {
    return false;
  }

  try {
    const session: AdminSession = JSON.parse(sessionCookie.value);

    if (!session.authenticated || Date.now() > session.expiresAt) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Destroy admin session
 */
export function destroySession(cookies: AstroCookies): void {
  cookies.delete(SESSION_COOKIE, {
    path: '/'
  });
}

/**
 * Require authentication (redirect to login if not authenticated)
 */
export function requireAuth(cookies: AstroCookies, redirect: (url: string) => Response): Response | null {
  if (!isAuthenticated(cookies)) {
    return redirect('/admin/login');
  }
  return null;
}
