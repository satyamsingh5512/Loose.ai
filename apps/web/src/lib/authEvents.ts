/**
 * Tiny pub/sub for "the server says you're signed out" (LSE-AUTH-001). The API
 * client publishes; the router-aware <AuthRedirector/> subscribes and sends the
 * user to /signin?returnTo=<current path>.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function onUnauthorized(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitUnauthorized(): void {
  for (const l of listeners) l();
}

/**
 * "The server wants the two-step challenge" (LSE-AUTH-012). The API client publishes; the
 * router-aware <AuthRedirector/> sends the user to /auth/2fa?returnTo=<current path>.
 */
const mfaListeners = new Set<Listener>();

export function onMfaRequired(listener: Listener): () => void {
  mfaListeners.add(listener);
  return () => {
    mfaListeners.delete(listener);
  };
}

export function emitMfaRequired(): void {
  for (const l of mfaListeners) l();
}
