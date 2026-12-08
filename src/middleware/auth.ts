import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';

export interface DbUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  preferredLanguage: string;
  voiceAutoSpeak: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserRecord;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || 'user@echomind.local',
      decodedToken.name || null
    );
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};

// Sliding-window in-memory rate limiter scoped per authenticated user or IP
const requestBuckets = new Map<string, number[]>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const key = req.user?.uid || req.ip || 'anonymous';
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (requestBuckets.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before sending another request.',
      });
      return;
    }

    timestamps.push(now);
    requestBuckets.set(key, timestamps);
    next();
  };
}
