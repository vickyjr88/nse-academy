import { getAccessToken } from "@/lib/ebook";

function apiUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_API_URL}${path}`;
}

function headers(): HeadersInit {
  const token = getAccessToken();
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

/** The member's tips-and-reminders setting (re-engagement nudges and the lifecycle emails). */
export async function getRemindersPreference(): Promise<boolean> {
  const res = await fetch(apiUrl("/reminders"), { headers: headers() });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()).enabled === true;
}

export async function setRemindersPreference(enabled: boolean): Promise<boolean> {
  const res = await fetch(apiUrl("/reminders"), { method: "PUT", headers: headers(), body: JSON.stringify({ enabled }) });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()).enabled === true;
}

/** The one-click link in a reminder email: no sign-in, proven by the signed token it carries. */
export async function unsubscribeReminders(u: string, t: string): Promise<boolean> {
  try {
    const res = await fetch(apiUrl("/public/reminders/unsubscribe"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ u, t }) });
    return res.ok;
  } catch {
    return false;
  }
}
