import type { FeedbackAdapter, FeedbackPoint, FeedbackRecord } from "@melvynx/ai-feedback";
import type { Copy } from "./copy";

/** Demo notes live in this browser only. The two sample notes are rebuilt on every read. */
export const HERO_NOTE = "sample-hero";
const KEY = "ai-feedback-site:notes";
const now = () => new Date().toISOString();

type Saved = { notes: FeedbackRecord[]; hidden: string[] };

/** The hero pin sits just outside the word, clear of its loop. */
const PIN_X = 1.1;

/** Where the letters sit in the word's line box: tallest letter, then baseline, in font sizes. */
const LETTERS = { top: 0.15, bottom: 0.865 };

/**
 * A hand-drawn loop that clears every letter of the word, relative to the hero
 * pin. Flatter than an ellipse, which would cut the corners of a wide word.
 */
function loopAround(selector: string): FeedbackPoint[][] {
  const element = document.querySelector(selector);
  if (!element) return [];
  const { width } = element.getBoundingClientRect();
  const size = Number.parseFloat(getComputedStyle(element).fontSize);
  const centerY = ((LETTERS.top + LETTERS.bottom) / 2) * size;
  const halfWidth = width / 2 + size * 0.3;
  const halfHeight = size * 0.64;
  // 1 would be an ellipse, 0.5 almost a rounded box.
  const flat = (value: number) => Math.sign(value) * Math.abs(value) ** 0.7;
  const points: FeedbackPoint[] = [];
  for (let step = 0; step <= 180; step++) {
    const turn = step / 180;
    const angle = -2.05 + turn * Math.PI * 2.17;
    // Uneven like a real hand, and the end of the line flies off above its start.
    const wobble = Math.sin(angle * 2 + 0.6) * 0.014 + turn ** 5 * 0.11;
    points.push([
      width * (0.5 - PIN_X) + flat(Math.cos(angle)) * halfWidth,
      centerY + flat(Math.sin(angle)) * (halfHeight + wobble * size),
    ]);
  }
  return [points.map(([x, y]) => [Number(x.toFixed(1)), Number(y.toFixed(1))])];
}

export function createDemoStore(copy: Copy, path: string) {
  const you = { id: "you", name: copy.demo.you, email: "", image: null };
  const client = { id: "client", name: copy.demo.client, email: "", image: null };
  const agent = { id: "agent", name: "Claude Code", email: "", image: null };
  const listeners = new Set<() => void>();
  let memory: Saved = { notes: [], hidden: [] };

  const read = (): Saved => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as Saved) : memory;
    } catch {
      return memory;
    }
  };
  const write = (next: Saved) => {
    memory = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private mode: the notes last until the tab closes.
    }
    emit();
  };
  const emit = () => listeners.forEach((listener) => listener());

  const samples = (): FeedbackRecord[] => {
    const base = {
      path,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      author: client,
    };
    return [
      {
        ...base,
        id: HERO_NOTE,
        text: copy.demo.heroNote,
        anchor: { selector: "#hero-word", ratioX: PIN_X, ratioY: 0, x: 0, y: 0 },
        strokes: loopAround("#hero-word"),
        status: "open",
        createdAt: "2026-12-26T08:00:00.000Z",
        resolvedAt: null,
        replies: [
          {
            id: "sample-reply",
            text: copy.demo.heroReply,
            author: agent,
            isAdmin: false,
            isAgent: true,
            createdAt: "2026-12-26T08:02:00.000Z",
          },
        ],
      },
      {
        ...base,
        id: "sample-resolved",
        text: copy.demo.resolvedNote,
        anchor: { selector: "#install", ratioX: 1, ratioY: 0, x: 0, y: 0 },
        strokes: [],
        status: "resolved",
        createdAt: "2026-12-26T08:10:00.000Z",
        resolvedAt: "2026-12-26T08:20:00.000Z",
        replies: [],
      },
    ];
  };

  const all = () => {
    const saved = read();
    const mine = new Set(saved.notes.map((note) => note.id));
    return [
      ...samples().filter((note) => !mine.has(note.id) && !saved.hidden.includes(note.id)),
      ...saved.notes.filter((note) => note.path === path),
    ];
  };
  const edit = (id: string, change: (note: FeedbackRecord) => FeedbackRecord) => {
    const note = all().find((item) => item.id === id);
    if (!note) return;
    const saved = read();
    write({ ...saved, notes: [...saved.notes.filter((item) => item.id !== id), change(note)] });
  };

  const adapter: FeedbackAdapter = {
    getViewer: async () => ({ id: you.id, name: you.name, image: null, isAdmin: true }),
    list: async () => all(),
    create: async (input) => {
      const note: FeedbackRecord = {
        ...input,
        id: crypto.randomUUID(),
        status: "open",
        author: you,
        replies: [],
        createdAt: now(),
        resolvedAt: null,
      };
      const saved = read();
      write({ ...saved, notes: [...saved.notes, note] });
      return note;
    },
    reply: async ({ id, text }) =>
      edit(id, (note) => ({
        ...note,
        replies: [
          ...(note.replies ?? []),
          { id: crypto.randomUUID(), text, author: you, isAdmin: true, createdAt: now() },
        ],
      })),
    setStatus: async ({ id, status }) =>
      edit(id, (note) => ({ ...note, status, resolvedAt: status === "resolved" ? now() : null })),
    remove: async ({ id }) => {
      const saved = read();
      write({
        notes: saved.notes.filter((note) => note.id !== id),
        hidden: id.startsWith("sample-") ? [...saved.hidden, id] : saved.hidden,
      });
    },
    subscribe: (_input, onChange) => {
      const listener = () => onChange(all());
      listeners.add(listener);
      window.addEventListener("resize", listener);
      listener();
      return () => {
        listeners.delete(listener);
        window.removeEventListener("resize", listener);
      };
    },
  };

  return {
    adapter,
    latest: () => all().filter((note) => note.status === "open").sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1) ?? null,
    countOn: (selector: string) =>
      read().notes.filter((note) => {
        const target = note.path === path && note.anchor.selector && document.querySelector(note.anchor.selector);
        return Boolean(target && target.closest(selector));
      }).length,
    onChange: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    reset: () => write({ notes: [], hidden: [] }),
  };
}

const toolbarButton = (selector: string) =>
  document.querySelector<HTMLButtonElement>(`[data-ai-feedback] ${selector}`);

export function showToolbar() {
  const show = toolbarButton('button[aria-label^="Show the feedback toolbar"]');
  if (show && !show.closest("[inert]")) show.click();
}

/** Turns on the toolbar's own comment mode. */
export function startComment() {
  showToolbar();
  window.setTimeout(() => {
    const button = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-ai-feedback] [role="toolbar"] button'),
    ].find((item) => (item.getAttribute("aria-label") ?? item.textContent)?.trim() === "Comment");
    if (button?.getAttribute("aria-pressed") !== "true") button?.click();
  }, 50);
}

/** Docks the toolbar with the arrow keys its handle already understands. */
export function dockToolbar(edge: "Up" | "Down" | "Left" | "Right") {
  showToolbar();
  toolbarButton('button[aria-label^="Move the toolbar"]')?.dispatchEvent(
    new KeyboardEvent("keydown", { key: `Arrow${edge}`, bubbles: true, cancelable: true }),
  );
}
