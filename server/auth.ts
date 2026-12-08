import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'STUDENT';
  branch: string;
  academicYear: string;
  semester: number;
  bio: string;
  preferredLocation: string;
  avatarUrl: string;
  verifiedEmail: boolean;
  isSuspended: boolean;
  createdAt: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
  sessionToken?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: number): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(
    userId,
    tokenHash,
    expiresAt
  );
  return { token, expiresAt };
}

export function deleteSession(token: string): void {
  const tokenHash = hashSessionToken(token);
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      out[key] = decodeURIComponent(val);
    }
  }
  return out;
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies['ss_session']) {
    return cookies['ss_session'];
  }
  return null;
}

export function getUserByToken(token: string): AuthUser | null {
  if (!token || token.length < 16) return null;
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT p.id, p.email, p.full_name, p.avatar_url, p.branch, p.academic_year,
              p.semester, p.bio, p.preferred_location, p.verified_email, p.is_suspended,
              p.created_at, ur.role, s.expires_at
       FROM sessions s
       JOIN profiles p ON p.id = s.user_id
       JOIN user_roles ur ON ur.user_id = p.id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: number;
        email: string;
        full_name: string;
        avatar_url: string;
        branch: string;
        academic_year: string;
        semester: number;
        bio: string;
        preferred_location: string;
        verified_email: number;
        is_suspended: number;
        created_at: string;
        role: 'ADMIN' | 'STUDENT';
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  if (row.is_suspended) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    branch: row.branch,
    academicYear: row.academic_year,
    semester: row.semester,
    bio: row.bio,
    preferredLocation: row.preferred_location,
    avatarUrl: row.avatar_url || '',
    verifiedEmail: Boolean(row.verified_email),
    isSuspended: Boolean(row.is_suspended),
    createdAt: row.created_at,
  };
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractTokenFromRequest(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const user = getUserByToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Session expired, invalid, or account suspended.' });
  }
  req.user = user;
  req.sessionToken = token;
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  // Always verify role directly from DB, never trust client claims
  const dbRole = db
    .prepare(`SELECT role FROM user_roles WHERE user_id = ?`)
    .get(req.user.id) as { role: string } | undefined;

  if (!dbRole || dbRole.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
}

// Lightweight in-memory sliding window rate limiter
const rateBuckets = new Map<string, number[]>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}
