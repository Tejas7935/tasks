import type { Request, Response } from 'express';

export const sessionCookie = 'tasks_session';
export const sessionMs = 30 * 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.APP_ORIGIN ? process.env.APP_ORIGIN.startsWith('https://') : process.env.NODE_ENV === 'production', path: '/' };

export function requestToken(request: Request) {
  return request.headers.cookie?.split('; ').find(entry => entry.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);
}

export function setSessionCookie(response: Response, token: string) {
  response.cookie(sessionCookie, token, { ...cookieOptions, maxAge: sessionMs });
}

export function clearSessionCookie(response: Response) {
  response.clearCookie(sessionCookie, cookieOptions);
}
