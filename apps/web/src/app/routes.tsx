import { redirect } from 'react-router-dom';
import { getSession } from '../lib/db';

/**
 * Sends a visitor with no session to `/login`. A demo build (`VITE_DEMO=true`)
 * is always signed in, because `getSession` answers with the demo user, which is
 * how the end-to-end tests reach signed-in pages without credentials.
 */
export async function authGuardLoader() {
  const session = await getSession();
  if (!session) return redirect('/login');
  return {};
}
