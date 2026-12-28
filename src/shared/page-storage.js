// Accessing the property itself can throw SecurityError when site storage is blocked.
export function pageStorage(name) {
  try {
    return globalThis.window?.[name] ?? null;
  } catch {
    return null;
  }
}
