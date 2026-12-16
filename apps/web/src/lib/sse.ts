type Listener = (data: unknown) => void;

const bus = new Map<string, Set<Listener>>();

export function subscribe(projectId: string, listener: Listener) {
  if (!bus.has(projectId)) bus.set(projectId, new Set());
  bus.get(projectId)!.add(listener);
  return () => bus.get(projectId)?.delete(listener);
}

export function publish(projectId: string, event: string, data: unknown) {
  const payload = { event, data, at: new Date().toISOString() };
  for (const listener of bus.get(projectId) || []) {
    try {
      listener(payload);
    } catch {
      /* ignore */
    }
  }
}
