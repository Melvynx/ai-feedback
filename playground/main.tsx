import { createRoot } from "react-dom/client";
import { FeedbackToolbar, type FeedbackAdapter, type FeedbackRecord } from "../src";
import "../dist/styles.css";

const me = { id: "u1", name: "Melvyn", email: "demo@example.com", image: "https://i.pravatar.cc/64?img=12" };
const KEY = "ai-feedback-playground:records";
const load = (): FeedbackRecord[] => JSON.parse(localStorage.getItem(KEY) ?? "[]");
const save = (records: FeedbackRecord[]) => localStorage.setItem(KEY, JSON.stringify(records));

/** Stores feedback in localStorage: enough to try the toolbar without a backend. */
const memoryAdapter: FeedbackAdapter = {
  getViewer: async () => ({ id: me.id, name: me.name, image: me.image, isAdmin: true }),
  list: async ({ path }) => load().filter((r) => r.path === path),
  create: async (input) => {
    const record: FeedbackRecord = { ...input, id: crypto.randomUUID(), status: "open", author: me, replies: [], createdAt: new Date().toISOString(), resolvedAt: null };
    save([...load(), record]);
    return record;
  },
  reply: async ({ id, text }) =>
    save(load().map((r) => r.id === id ? { ...r, replies: [...(r.replies ?? []), { id: crypto.randomUUID(), text, author: me, isAdmin: true, createdAt: new Date().toISOString() }] } : r)),
  setStatus: async ({ id, status }) =>
    save(load().map((r) => r.id === id ? { ...r, status, resolvedAt: status === "resolved" ? new Date().toISOString() : null } : r)),
  remove: async ({ id }) => save(load().filter((r) => r.id !== id)),
};

createRoot(document.getElementById("root")!).render(
  <FeedbackToolbar
    adapter={memoryAdapter}
    shareLink={(path) => `${location.origin}${path}`}
    // Open /?labels to see the names next to the icons.
    labels={location.search === "?labels"}
  />,
);
