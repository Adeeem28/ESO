import type { User, Location } from "@/types";

export type Draft = {
  primary: string;
  additional: string[];
  category: string;
  urgency: string;
  description: string;
  choice: "report" | "resolve" | "observation";
  correctiveAction: string;
  files: File[];
  afterFiles: File[];
};
export type Pending = {
  id: string;
  owner: string;
  created: number;
  draft: Draft;
  entries: [string, FormDataEntryValue][];
  error?: string;
};
export const ownerKey = (user: User) =>
  [user.companyId, user.plantId, user.id].join(":");
export const profileKey = "eso-offline-tab";
export function rememberForm(user: User, locations: Location[]) {
  try {
    const { id, companyId, plantId, plantName, role, lastLocationId } = user;
    sessionStorage.setItem(
      profileKey,
      JSON.stringify({
        path: location.pathname,
        expires: Date.now() + 8 * 3600000,
        user: { id, companyId, plantId, plantName, role, lastLocationId },
        locations: locations
          .filter(
            (l) =>
              l.active !== false &&
              (role === "Super Admin" || l.plantId === plantId),
          )
          .map(({ id, name, plantId, plantName }) => ({
            id,
            name,
            plantId,
            plantName,
          })),
      }),
    );
  } catch {}
}
export function offlineForm() {
  try {
    const d = JSON.parse(sessionStorage.getItem(profileKey) || "null");
    if (d?.path === location.pathname && d.expires > Date.now())
      return d as { user: User; locations: Location[] };
  } catch {}
  return null;
}
export function submissionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (n, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + n.toString(16).padStart(2, "0"),
  ).join("");
}
let connection: Promise<IDBDatabase> | undefined;
function database() {
  if (!connection)
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("eso-reports-v1", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("draft");
        req.result
          .createObjectStore("outbox", { keyPath: "id" })
          .createIndex("owner", "owner");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return connection;
}
async function transaction<T>(
  stores: string[],
  fn: (tx: IDBTransaction) => IDBRequest<T>,
  read = false,
) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, read ? "readonly" : "readwrite");
    tx.onabort = () => reject(tx.error);
    try {
      const req = fn(tx);
      tx.oncomplete = () => resolve(req.result);
    } catch (err) {
      tx.abort();
      reject(err);
    }
  });
}
export const getDraft = (owner: string): Promise<Draft | undefined> =>
  transaction(["draft"], (tx) => tx.objectStore("draft").get(owner), true);
export const saveDraft = (owner: string, draft: Draft | null) =>
  draft
    ? transaction(["draft"], (tx) => tx.objectStore("draft").put(draft, owner))
    : transaction(["draft"], (tx) => tx.objectStore("draft").delete(owner));
export const pending = (owner: string): Promise<Pending[]> =>
  transaction(
    ["outbox"],
    (tx) => tx.objectStore("outbox").index("owner").getAll(owner),
    true,
  );
export function signalQueue() {
  window.dispatchEvent(new Event("eso-outbox"));
}
const inFlight = new Set<string>();
async function enqueue(item: Pending) {
  await transaction(["draft", "outbox"], (tx) => {
    tx.objectStore("draft").delete(item.owner);
    return tx.objectStore("outbox").put(item);
  });
}
export async function reopen(item: Pending) {
  await transaction(["draft", "outbox"], (tx) => {
    tx.objectStore("draft").add(item.draft, item.owner);
    return tx.objectStore("outbox").delete(item.id);
  });
  signalQueue();
}
export async function forget(id: string) {
  await transaction(["outbox"], (tx) => tx.objectStore("outbox").delete(id));
  signalQueue();
}
async function send(item: Pending) {
  const form = new FormData();
  for (const [name, value] of item.entries) form.append(name, value);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch("/api/reports", {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
    const result = await res.json().catch(() => null);
    if (res.ok && result?.ok === true) return { sent: true };
    if (res.status === 401) return { sent: false, expired: true };
    if (res.status === 429 || res.status >= 500 || res.ok)
      return { sent: false };
    return { sent: false, error: result?.error || "Request failed" };
  } catch {
    return { sent: false };
  } finally {
    clearTimeout(timer);
  }
}
// Keep the foreground submit and the reconnect timer from racing each other.
// The server also deduplicates by ID across tabs and after interrupted requests.
export async function submitReport(item: Pending) {
  inFlight.add(item.id);
  try {
    let stored = true;
    try {
      await enqueue(item);
    } catch {
      stored = false;
    }
    const result = navigator.onLine ? await send(item) : { sent: false };
    if (result.sent) {
      if (stored) await forget(item.id).catch(() => {});
      else await saveDraft(item.owner, null).catch(() => {});
      return "sent";
    }
    if (result.error) {
      if (stored) await reopen(item).catch(() => {});
      throw new Error(result.error);
    }
    if (!stored)
      throw new Error("Could not save offline. Keep this form open and retry.");
    signalQueue();
    return result.expired ? "expired" : "queued";
  } finally {
    inFlight.delete(item.id);
  }
}

export async function syncReports(owner: string) {
  let count = 0;
  for (const item of await pending(owner)) {
    if (item.error || inFlight.has(item.id)) continue;
    inFlight.add(item.id);
    try {
      const result = await send(item);
      if (result.sent) {
        await forget(item.id);
        count++;
      } else if (result.error) {
        await transaction(["outbox"], (tx) =>
          tx.objectStore("outbox").put({ ...item, error: result.error }),
        );
        signalQueue();
      } else if (result.expired) return { count, expired: true };
      else break;
    } finally {
      inFlight.delete(item.id);
    }
  }
  return { count, expired: false };
}
