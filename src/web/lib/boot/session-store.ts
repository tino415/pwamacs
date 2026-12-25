import type { SavedSession, SessionStore } from "../kernel/contract";

const storageKey = "pwamacs.session";

export function browserSessionStore(storage: Storage = localStorage): SessionStore {
  return {
    load: () => parseSession(storage.getItem(storageKey)),
    save: (session) => storage.setItem(storageKey, JSON.stringify(session)),
  };
}

function parseSession(text: string | null): SavedSession | undefined {
  if (!text) return undefined;
  try {
    const session = JSON.parse(text) as SavedSession;
    return Array.isArray(session.buffers) && typeof session.current === "number"
      ? session
      : undefined;
  } catch {
    return undefined;
  }
}
