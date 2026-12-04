export const SESSION_KEY = 'papertrail_session_token';
export function readToken() {
  try {
    return localStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}
export function saveToken(token) {
  try {
    localStorage.setItem(SESSION_KEY, token);
  } catch {
    throw new Error('Browser storage is unavailable. Allow local storage to sign in.');
  }
}
export function removeToken() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* Storage may be disabled. */
  }
}
