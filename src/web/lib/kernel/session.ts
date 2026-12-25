import type { Buffer, BufferKind, SavedSession } from "./contract";

export function sessionOf(
  buffers: readonly Buffer[],
  current: Buffer | undefined,
  kinds: ReadonlyMap<string, BufferKind>,
): SavedSession {
  const session: SavedSession = { buffers: [], current: -1 };
  for (const buffer of buffers) {
    const kind = kinds.get(buffer.kind);
    if (!kind?.saved) continue;
    const saved = kind.saved(buffer);
    if (saved === undefined) continue;
    if (buffer === current) session.current = session.buffers.length;
    session.buffers.push({ kind: buffer.kind, saved });
  }
  return session;
}

export async function restoredBuffers(
  session: SavedSession,
  kinds: ReadonlyMap<string, BufferKind>,
  report: (error: unknown) => void,
): Promise<(Buffer | undefined)[]> {
  const restored: (Buffer | undefined)[] = [];
  for (const entry of session.buffers) {
    restored.push(await restoredBuffer(entry, kinds, report));
  }
  return restored;
}

async function restoredBuffer(
  entry: SavedSession["buffers"][number],
  kinds: ReadonlyMap<string, BufferKind>,
  report: (error: unknown) => void,
): Promise<Buffer | undefined> {
  const kind = kinds.get(entry.kind);
  if (!kind?.restore) return undefined;
  try {
    return await kind.restore(entry.saved);
  } catch (error) {
    report(error);
    return undefined;
  }
}
