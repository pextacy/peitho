/**
 * Keeps an invite secret on this device, so a page the phone reloads while the user
 * reads their email still works. Never sent to our server. Limits are never stored.
 */
const key = (roomId: string) => `peitho:invite:${roomId}`;

export function saveInvite(roomId: string, secret: string) {
  try {
    localStorage.setItem(key(roomId), secret);
  } catch {
    // Private mode: the link still works until the page is closed.
  }
}
export function readInvite(roomId: string): string | null {
  try {
    return localStorage.getItem(key(roomId));
  } catch {
    return null;
  }
}
export function forgetInvite(roomId: string) {
  try {
    localStorage.removeItem(key(roomId));
  } catch {
    // Nothing was stored.
  }
}

/** Reads the secret from the address bar and removes it from there at once. */
export function takeInviteFromUrl(roomId: string): string | null {
  const secret = location.hash.slice(1);
  if (!/^[0-9a-f]{64}$/.test(secret)) return readInvite(roomId);
  history.replaceState(null, "", location.pathname);
  saveInvite(roomId, secret);
  return secret;
}
export const inviteLink = (roomId: string, secret: string) => `${location.origin}/room/${roomId}#${secret}`;
