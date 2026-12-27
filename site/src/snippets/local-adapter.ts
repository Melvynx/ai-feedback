import type { FeedbackAdapter, FeedbackRecord } from "@melvynx/ai-feedback";

const KEY = "feedback";
const me = { id: "me", name: "Me", email: "", image: null };
const now = () => new Date().toISOString();

const read = (): FeedbackRecord[] =>
  JSON.parse(localStorage.getItem(KEY) ?? "[]");
const write = (notes: FeedbackRecord[]) =>
  localStorage.setItem(KEY, JSON.stringify(notes));
const edit = (id: string, change: (note: FeedbackRecord) => FeedbackRecord) =>
  write(read().map((note) => (note.id === id ? change(note) : note)));

export const localAdapter: FeedbackAdapter = {
  getViewer: async () => ({ ...me, isAdmin: true }),
  list: async ({ path }) => read().filter((note) => note.path === path),
  create: async (input) => {
    const note: FeedbackRecord = {
      ...input,
      id: crypto.randomUUID(),
      status: "open",
      author: me,
      replies: [],
      createdAt: now(),
      resolvedAt: null,
    };
    write([...read(), note]);
    return note;
  },
  reply: async ({ id, text }) =>
    edit(id, (note) => ({
      ...note,
      replies: [
        ...(note.replies ?? []),
        { id: crypto.randomUUID(), text, author: me, isAdmin: true, createdAt: now() },
      ],
    })),
  setStatus: async ({ id, status }) =>
    edit(id, (note) => ({
      ...note,
      status,
      resolvedAt: status === "resolved" ? now() : null,
    })),
  remove: async ({ id }) => write(read().filter((note) => note.id !== id)),
};
