import { getAccessToken } from "@/lib/ebook";

const api = (path: string) => `${process.env.NEXT_PUBLIC_API_URL}${path}`;

/** The link in the confirmation email. Returns null on success, or the reason it did not work. */
export async function confirmEmail(token: string): Promise<string | null> {
  try {
    const res = await fetch(api("/auth/verify-email"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    if (res.ok) return null;
    const detail = await res.json().catch(() => ({}));
    return typeof detail.message === "string" ? detail.message : "This link did not work.";
  } catch {
    return "We could not reach the server. Try the link again in a moment.";
  }
}

/** Asks for a new confirmation email. Resolves true when the address was already confirmed. */
export async function resendConfirmation(): Promise<boolean> {
  const token = getAccessToken();
  const res = await fetch(api("/auth/resend-verification"), { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (res.status === 429) throw new Error("Please wait a minute before asking again.");
  if (!res.ok) throw new Error("We could not send that. Try again in a moment.");
  return (await res.json()).verified === true;
}

/** Whether the signed-in member has confirmed their address; null when it cannot be told. */
export async function isEmailConfirmed(): Promise<boolean | null> {
  const token = getAccessToken();
  if (!token) return null;
  try {
    const res = await fetch(api("/users/me"), { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return Boolean((await res.json()).emailVerifiedAt);
  } catch {
    return null;
  }
}
