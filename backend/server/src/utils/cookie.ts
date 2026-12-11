import { Response } from 'express';
import { env } from '../config/env';

/**
 * Set the HttpOnly session cookie on a response.
 */
export function setSessionCookie(res: Response, sessionId: string): void {
  res.cookie('sid', sessionId, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: env.SESSION_MAX_AGE_SECONDS * 1000, // Express uses milliseconds
  });

}

/**
 * Clear both session cookie and role cookie.
 */
export function clearSessionCookie(res: Response): void {
  res.clearCookie('sid', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  });

  res.clearCookie('user_role', {
    httpOnly: false,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  });
}
