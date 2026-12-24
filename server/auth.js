import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const SESSION_SECONDS = 8 * 60 * 60;

export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = value => createHash('sha256').update(value).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, COST);
  return `${salt.toString('base64')}:${key.toString('base64')}`;
}

// A real-looking hash to compare against when the account does not exist,
// so response time does not reveal which emails are admins.
const DECOY = `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`;

export async function verifyPassword(password, stored) {
  const [salt, expected] = (stored || DECOY).split(':').map(part => Buffer.from(part, 'base64'));
  const key = await scryptAsync(password, salt, 32, COST);
  return timingSafeEqual(key, expected) && Boolean(stored);
}

// The __Host- prefix makes browsers reject the cookie unless it is Secure and
// bound to this exact host. It needs HTTPS, so local development uses a plain name.
const cookieName = secure => (secure ? '__Host-session' : 'session');

export function sessionCookie(token, secure) {
  const maxAge = token ? SESSION_SECONDS : 0;
  return `${cookieName(secure)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export function readSession(request, secure) {
  const prefix = `${cookieName(secure)}=`;
  const found = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(prefix));
  return found ? found.slice(prefix.length) : '';
}
