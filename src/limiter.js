// A small in-memory limit on how often something can happen per key.
export function createLimiter({ max, windowMs, now }) {
  const entries = new Map();

  function current(key) {
    const entry = entries.get(key);
    if (entry && now().getTime() >= entry.until) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  return {
    blocked: (key) => (current(key)?.count ?? 0) >= max,
    hit(key) {
      const entry = current(key);
      if (entry) entry.count++;
      else entries.set(key, { count: 1, until: now().getTime() + windowMs });
    },
    reset: (key) => entries.delete(key),
  };
}
