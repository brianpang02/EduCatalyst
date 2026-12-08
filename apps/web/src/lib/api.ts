// Backend messages sometimes carry a validator or exception prefix ("Value error, ...",
// "ValueError: ..."). People only need the sentence after it.
export function cleanMessage(message: string): string {
  return message.replace(/^(Value error, |Assertion failed, |[A-Z][A-Za-z]*(Error|Exception): )/, "").trim();
}

export function errorMessage(payload: unknown, fallback = "Something went wrong. Try again."): string {
  if (typeof payload === "object" && payload !== null && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string") return cleanMessage(detail);
    if (Array.isArray(detail))
      return detail.map((item) => cleanMessage(item?.msg || "Invalid input")).join(". ");
  }
  return fallback;
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store", ...options });
  } catch {
    throw new Error("Couldn't reach EduCatalyst. Check your connection and try again.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(payload));
  return payload as T;
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric"}).format(new Date(value));
}

export function fileSize(size: number) {
  if (!size) return "0 KB";
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(size / 1024)} KB`;
}

// Where to go after login or registration. Only pages under the portal's own path on this
// site are allowed, so a crafted ?next= link cannot send users to another website.
function returnPath(next: string | null, home: "/student" | "/instructor") {
  try {
    const url = new URL(next || home, "http://educatalyst.invalid");
    if (url.origin === "http://educatalyst.invalid" && new RegExp(`^${home}(/|$)`).test(url.pathname))
      return url.pathname + url.search + url.hash;
  } catch {}
  return home;
}

export function studentReturnPath(next: string | null) {
  return returnPath(next, "/student");
}

export function instructorReturnPath(next: string | null) {
  return returnPath(next, "/instructor");
}

// "8 Nov 2026, 14:20", for published and closed times.
export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(value));
}
