import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthRequest extends Request { userId?: string }
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.');

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, secret!, { expiresIn: (process.env.JWT_TTL || '12h') as jwt.SignOptions['expiresIn'], issuer: 'rahma-trips-api' });
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) { res.status(401).json({ error: 'يلزم تسجيل الدخول.' }); return; }
  try {
    const payload = jwt.verify(header.slice(7), secret!, { issuer: 'rahma-trips-api' });
    if (typeof payload === 'string' || typeof payload.sub !== 'string') throw new Error('Invalid token');
    req.userId = payload.sub;
    next();
  } catch { res.status(401).json({ error: 'انتهت الجلسة. سجّل الدخول مرة أخرى.' }); }
}
