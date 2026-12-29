import { layoutOf } from "../context";
import type {
  FeedbackContext,
  FeedbackLayout,
  FeedbackRecord,
  FeedbackReply,
  FeedbackStatus,
} from "../types";

const MAX_TEXT = 2000;
const MAX_NAME = 60;

/** One note as an agent reads it: what to fix and where, without emails or raw strokes. */
export type AgentNote = {
  id: string;
  path: string;
  text: string;
  author: string;
  status: FeedbackStatus;
  createdAt: string;
  /** CSS selector of the element under the pin, or null when none was found. */
  selector: string | null;
  /** Where the pin sits inside that element. */
  position: string;
  /** Size of the window, e.g. `427x924`. Check the fix at this size. */
  screen: string;
  /** The layout that width gets. A note on `phone` is about the phone layout, not the others. */
  layout: FeedbackLayout;
  /** What else the reviewer had in front of them, or null on notes older than 0.5.0. */
  context: FeedbackContext | null;
  drawing: string | null;
  replies: { author: string; text: string; createdAt: string }[];
};

function describeDrawing(strokes: FeedbackRecord["strokes"]) {
  const points = strokes.flat();
  if (!points.length) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)].map(Math.round);
  const width = Math.round(Math.max(...xs) - Math.min(...xs));
  const height = Math.round(Math.max(...ys) - Math.min(...ys));
  return `${strokes.length} ${strokes.length === 1 ? "stroke" : "strokes"} over ${width}x${height} px, starting ${left} px x, ${top} px y from the pin`;
}

/** Turns a stored note into what the agent commands print. */
export function describeFeedback(record: FeedbackRecord): AgentNote {
  const { selector, ratioX, ratioY } = record.anchor;
  return {
    id: record.id,
    path: record.path,
    text: record.text,
    author: record.author.name,
    status: record.status,
    createdAt: record.createdAt,
    selector,
    position: `${Math.round(ratioX * 100)}% x, ${Math.round(ratioY * 100)}% y`,
    screen: `${record.viewportWidth}x${record.viewportHeight}`,
    layout: layoutOf(record.viewportWidth),
    context: record.context ?? null,
    drawing: describeDrawing(record.strokes),
    replies: (record.replies ?? []).map((reply) => ({
      author: reply.author.name,
      text: reply.text,
      createdAt: reply.createdAt,
    })),
  };
}

type Stored = FeedbackRecord | null | undefined;

export type AgentHandlerOptions = {
  /** Shared secret, the same `AI_FEEDBACK_TOKEN` the agent uses. Without it every call is refused. */
  token: string | undefined;
  /** Notes to show. `path` and `status` are hints for your query: the handler filters again. */
  list: (input: { path?: string; status?: FeedbackStatus }) => Promise<FeedbackRecord[]>;
  /** Adds this ready-made reply to the note. Return the updated note, or null if it does not exist. */
  reply: (input: { id: string; reply: FeedbackReply }) => Promise<Stored>;
  /** Return the updated note, or null if it does not exist. */
  setStatus: (input: { id: string; status: FeedbackStatus }) => Promise<Stored>;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/** Compares every character, so the answer time says nothing about the token. */
function sameText(a: string, b: string) {
  let difference = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

const isStatus = (value: unknown): value is FeedbackStatus =>
  value === "open" || value === "resolved";

const cleanPath = (path: string) => path.replace(/\/+$/, "") || "/";

/**
 * The route behind `npx @melvynx/ai-feedback`: an agent reads the notes,
 * answers in their thread and resolves them. It can't delete anything.
 * Takes a standard `Request`, so it fits Next.js, Hono, Workers, Bun…
 */
export function createAgentHandler(options: AgentHandlerOptions) {
  const run = async (body: Record<string, unknown>) => {
    if (body.action === "list") {
      const path = typeof body.path === "string" ? cleanPath(body.path) : undefined;
      const status = isStatus(body.status) ? body.status : undefined;
      const records = await options.list({ path, status });
      const notes = records
        .filter((record) => (!path || record.path === path) && (!status || record.status === status))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(describeFeedback);
      return json(200, { notes });
    }

    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return json(400, { error: "Give the id of a note." });
    let record: Stored;

    if (body.action === "reply") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) return json(400, { error: "Write a reply first." });
      if (text.length > MAX_TEXT) {
        return json(400, { error: `Keep the reply under ${MAX_TEXT} characters.` });
      }
      const name = (typeof body.name === "string" && body.name.trim().slice(0, MAX_NAME)) || "Agent";
      record = await options.reply({
        id,
        reply: {
          id: crypto.randomUUID(),
          text,
          author: { id: "agent", name, email: "", image: null },
          isAdmin: false,
          isAgent: true,
          createdAt: new Date().toISOString(),
        },
      });
    } else if (body.action === "setStatus") {
      if (!isStatus(body.status)) return json(400, { error: "The status is open or resolved." });
      record = await options.setStatus({ id, status: body.status });
    } else {
      return json(400, { error: "Unknown action." });
    }

    return record
      ? json(200, { note: describeFeedback(record) })
      : json(404, { error: `No note with the id ${id}.` });
  };

  return async (request: Request): Promise<Response> => {
    if (!options.token) {
      return json(503, { error: "AI_FEEDBACK_TOKEN is not set on the server." });
    }
    const sent = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
    if (!sameText(sent, options.token)) return json(401, { error: "Wrong AI_FEEDBACK_TOKEN." });

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json(400, { error: "Send a JSON body." });
    try {
      return await run(body as Record<string, unknown>);
    } catch (error) {
      console.error("[ai-feedback] agent request failed", error);
      return json(500, { error: "The feedback storage failed. Check the server logs." });
    }
  };
}
