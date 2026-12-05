import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

function allowedOrigins() {
  const configured = (process.env.APP_ORIGIN || '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
  if (configured.length) return new Set(configured);
  return new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);
}

export function requestPolicy(req: Request, res: Response, next: NextFunction) {
  const requestId = req.get('x-request-id') || randomUUID();
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.url.startsWith('/api')) res.setHeader('Cache-Control', 'private, no-store');
  const origin = req.get('origin');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    (req.get('sec-fetch-site') === 'cross-site' || (origin && !allowedOrigins().has(origin)))) {
    res.status(403).json({ code: 'FORBIDDEN_ORIGIN', message: 'Request origin is not allowed.' });
    return;
  }
  next();
}
