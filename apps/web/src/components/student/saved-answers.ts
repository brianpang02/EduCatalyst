// In-progress answers are kept on this device, per student and checkpoint, so a refresh or a
// dropped connection loses nothing (F-2). They are removed once the answers are sent, when the
// checkpoint can no longer be answered here, and when the student logs out.
export const draftKey = (studentId: string, token: string) => `educatalyst.checkpoint.${studentId}.${token}`;

export function writeDraft(key: string, value: { answers: Record<string, unknown>; step: number } | null) {
  try {
    if (value) window.localStorage.setItem(key, JSON.stringify(value));
    else window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Removes every checkpoint kept on this device, for example when a student logs out. */
export function clearSavedCheckpoints() {
  try {
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith("educatalyst.checkpoint."))
      .forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Storage may be blocked; there is nothing to clear then.
  }
}

