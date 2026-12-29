import {
  defineTable,
  type FunctionReference,
  type GenericDataModel,
  type GenericMutationCtx,
  type GenericQueryCtx,
  httpActionGeneric,
  internalMutationGeneric,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { type GenericId, v } from "convex/values";
import { createAgentHandler } from "../../agent/handler";
import type {
  FeedbackAuthor,
  FeedbackContext,
  FeedbackRecord,
  FeedbackReply,
  FeedbackViewer,
} from "../../types";

/** Default table name. Pass `table` to `feedbackFunctions` if you register it under another one. */
export const FEEDBACK_TABLE = "aiFeedback";

const MAX_STROKES = 40;
const MAX_POINTS_PER_STROKE = 1500;
const MAX_TEXT = 2000;

const anchorValidator = v.object({
  selector: v.union(v.string(), v.null()),
  ratioX: v.number(),
  ratioY: v.number(),
  x: v.number(),
  y: v.number(),
});

const layoutValidator = v.union(
  v.literal("phone"),
  v.literal("tablet"),
  v.literal("computer"),
);

/** What the reviewer had in front of them. Same fields as `FeedbackContext`. */
const contextValidator = v.object({
  device: layoutValidator,
  browser: v.string(),
  os: v.string(),
  screenWidth: v.number(),
  screenHeight: v.number(),
  pixelRatio: v.number(),
  touch: v.boolean(),
  zoom: v.number(),
  textSize: v.number(),
  scrollY: v.number(),
  colorScheme: v.union(v.literal("light"), v.literal("dark")),
  reducedMotion: v.boolean(),
  language: v.string(),
  search: v.string(),
  element: v.union(
    v.object({
      tag: v.string(),
      text: v.string(),
      left: v.number(),
      top: v.number(),
      width: v.number(),
      height: v.number(),
    }),
    v.null(),
  ),
});

const authorValidator = v.object({
  id: v.string(),
  name: v.string(),
  email: v.string(),
  image: v.union(v.string(), v.null()),
});

const statusValidator = v.union(v.literal("open"), v.literal("resolved"));

/** Strokes are stored as `[x, y]` pairs: Convex has no tuple type, so each point is a 2-number array. */
const strokesValidator = v.array(v.array(v.array(v.number())));

/**
 * The feedback table. Add it to your `convex/schema.ts`:
 *
 * ```ts
 * import { feedbackTable } from "@melvynx/ai-feedback/convex/server";
 * export default defineSchema({ aiFeedback: feedbackTable, ...yourTables });
 * ```
 */
export const feedbackTable = defineTable({
  path: v.string(),
  text: v.string(),
  anchor: anchorValidator,
  strokes: strokesValidator,
  viewportWidth: v.number(),
  viewportHeight: v.number(),
  // Optional: notes created before 0.5.0 have none.
  context: v.optional(contextValidator),
  status: statusValidator,
  authorId: v.string(),
  author: authorValidator,
  replies: v.array(
    v.object({
      id: v.string(),
      text: v.string(),
      author: authorValidator,
      isAdmin: v.boolean(),
      isAgent: v.optional(v.boolean()),
      createdAt: v.number(),
    }),
  ),
  resolvedAt: v.union(v.number(), v.null()),
})
  .index("by_path", ["path"])
  .index("by_status", ["status"])
  .index("by_author", ["authorId"]);

/** The signed-in person, as your app knows them. */
export type FeedbackServerViewer = FeedbackAuthor & { isAdmin: boolean };

type Ctx = GenericQueryCtx<GenericDataModel> | GenericMutationCtx<GenericDataModel>;

export type FeedbackFunctionsOptions = {
  /**
   * Who is calling, or null when signed out. Read `ctx.auth.getUserIdentity()`
   * or your users table and decide who is an admin. Admins see and resolve
   * everyone's feedback; others see only their own.
   */
  getViewer: (ctx: Ctx) => Promise<FeedbackServerViewer | null>;
  /** Table name, if not `aiFeedback`. */
  table?: string;
  /** New feedback and replies one person may send per hour. Default 120. */
  maxPerHour?: number;
};

type FeedbackDoc = {
  _id: GenericId<string>;
  _creationTime: number;
  path: string;
  text: string;
  anchor: FeedbackRecord["anchor"];
  strokes: number[][][];
  viewportWidth: number;
  viewportHeight: number;
  context?: FeedbackContext;
  status: "open" | "resolved";
  authorId: string;
  author: FeedbackAuthor;
  replies: (Omit<FeedbackReply, "createdAt"> & { createdAt: number })[];
  resolvedAt: number | null;
};

/** The browser sends these texts: keep each one short. */
function shortContext(context: FeedbackContext): FeedbackContext {
  const { element } = context;
  return {
    ...context,
    browser: context.browser.slice(0, 60),
    os: context.os.slice(0, 60),
    language: context.language.slice(0, 40),
    search: context.search.slice(0, 500),
    element: element && {
      ...element,
      tag: element.tag.slice(0, 60),
      text: element.text.slice(0, 200),
    },
  };
}

const iso = (time: number) => new Date(time).toISOString();

function toRecord(doc: FeedbackDoc): FeedbackRecord {
  return {
    id: doc._id,
    path: doc.path,
    text: doc.text,
    anchor: doc.anchor,
    strokes: doc.strokes.map((stroke) =>
      stroke.map(([x, y]) => [x, y] as [number, number]),
    ),
    viewportWidth: doc.viewportWidth,
    viewportHeight: doc.viewportHeight,
    context: doc.context,
    status: doc.status,
    author: doc.author,
    replies: doc.replies.map((reply) => ({
      ...reply,
      createdAt: iso(reply.createdAt),
    })),
    createdAt: iso(doc._creationTime),
    resolvedAt: doc.resolvedAt === null ? null : iso(doc.resolvedAt),
  };
}

export function normalizeFeedbackPath(path: string) {
  return path.replace(/\/+$/, "") || "/";
}

function randomId() {
  return Math.random().toString(36).slice(2, 14);
}

/**
 * Every function the toolbar needs. Export them from one file in your
 * `convex/` folder, e.g. `convex/aiFeedback.ts`:
 *
 * ```ts
 * export const { viewer, list, create, reply, setStatus, remove, agent } =
 *   feedbackFunctions({ getViewer: async (ctx) => ... });
 * ```
 */
export function feedbackFunctions(options: FeedbackFunctionsOptions) {
  const table = options.table ?? FEEDBACK_TABLE;
  const maxPerHour = options.maxPerHour ?? 120;

  const requireViewer = async (ctx: Ctx) => {
    const viewer = await options.getViewer(ctx);
    if (!viewer) throw new Error("Sign in to send feedback.");
    return viewer;
  };

  const getDoc = async (ctx: Ctx, id: string) => {
    const normalized = ctx.db.normalizeId(table, id);
    const doc = normalized
      ? ((await ctx.db.get(normalized)) as FeedbackDoc | null)
      : null;
    if (!doc) throw new Error("Feedback not found.");
    return doc;
  };

  /** Counts this person's feedback and replies of the last hour. */
  const assertRateLimit = async (
    ctx: GenericMutationCtx<GenericDataModel>,
    authorId: string,
  ) => {
    const since = Date.now() - 60 * 60 * 1000;
    const docs = (await ctx.db
      .query(table)
      .withIndex("by_author", (q) => q.eq("authorId", authorId))
      .order("desc")
      .take(maxPerHour + 1)) as FeedbackDoc[];
    const recent = docs.filter((doc) => doc._creationTime > since).length;
    if (recent >= maxPerHour) {
      throw new Error("Too much feedback in one hour, try again later.");
    }
  };

  const toAuthor = (viewer: FeedbackServerViewer): FeedbackAuthor => ({
    id: viewer.id,
    name: viewer.name,
    email: viewer.email,
    image: viewer.image,
  });

  const viewer = queryGeneric({
    args: {},
    handler: async (ctx): Promise<FeedbackViewer | null> => {
      const current = await options.getViewer(ctx);
      if (!current) return null;
      return {
        id: current.id,
        name: current.name,
        image: current.image,
        isAdmin: current.isAdmin,
      };
    },
  });

  const list = queryGeneric({
    args: { path: v.string() },
    handler: async (ctx, args): Promise<FeedbackRecord[]> => {
      const current = await options.getViewer(ctx);
      if (!current) return [];
      const docs = (await ctx.db
        .query(table)
        .withIndex("by_path", (q) =>
          q.eq("path", normalizeFeedbackPath(args.path)),
        )
        .collect()) as FeedbackDoc[];
      return docs
        .filter((doc) => current.isAdmin || doc.authorId === current.id)
        .map(toRecord);
    },
  });

  /** Every feedback on every page, newest first. Admins only: for your own dashboard. */
  const listAll = queryGeneric({
    args: {},
    handler: async (ctx): Promise<FeedbackRecord[]> => {
      const current = await requireViewer(ctx);
      if (!current.isAdmin) throw new Error("Admins only.");
      const docs = (await ctx.db
        .query(table)
        .order("desc")
        .collect()) as FeedbackDoc[];
      return docs.map(toRecord);
    },
  });

  const create = mutationGeneric({
    args: {
      path: v.string(),
      text: v.string(),
      anchor: anchorValidator,
      strokes: strokesValidator,
      viewportWidth: v.number(),
      viewportHeight: v.number(),
      context: v.optional(contextValidator),
    },
    handler: async (ctx, args): Promise<FeedbackRecord> => {
      const current = await requireViewer(ctx);
      const text = args.text.trim().slice(0, MAX_TEXT);
      if (!text && args.strokes.length === 0) {
        throw new Error("Write a comment or draw something.");
      }
      if (
        args.strokes.length > MAX_STROKES ||
        args.strokes.some(
          (stroke) =>
            stroke.length === 0 ||
            stroke.length > MAX_POINTS_PER_STROKE ||
            stroke.some((point) => point.length !== 2),
        )
      ) {
        throw new Error("This drawing is too large.");
      }
      await assertRateLimit(ctx, current.id);

      const round = Math.round;
      const id = await ctx.db.insert(table, {
        path: normalizeFeedbackPath(args.path).slice(0, 500),
        text,
        anchor: {
          ...args.anchor,
          selector: args.anchor.selector?.slice(0, 1000) ?? null,
          x: round(args.anchor.x),
          y: round(args.anchor.y),
        },
        strokes: args.strokes.map((stroke) =>
          stroke.map(([x, y]) => [round(x), round(y)]),
        ),
        viewportWidth: round(args.viewportWidth),
        viewportHeight: round(args.viewportHeight),
        context: args.context && shortContext(args.context),
        status: "open",
        authorId: current.id,
        author: toAuthor(current),
        replies: [],
        resolvedAt: null,
      });
      const doc = (await ctx.db.get(id)) as FeedbackDoc;
      return toRecord(doc);
    },
  });

  /** The author and admins can reply, so the thread goes both ways. */
  const reply = mutationGeneric({
    args: { id: v.string(), text: v.string() },
    handler: async (ctx, args) => {
      const current = await requireViewer(ctx);
      const doc = await getDoc(ctx, args.id);
      if (doc.authorId !== current.id && !current.isAdmin) {
        throw new Error("Forbidden.");
      }
      const text = args.text.trim().slice(0, MAX_TEXT);
      if (!text) throw new Error("Write a reply first.");
      await assertRateLimit(ctx, current.id);
      await ctx.db.patch(doc._id, {
        replies: [
          ...doc.replies,
          {
            id: randomId(),
            text,
            author: toAuthor(current),
            isAdmin: current.isAdmin,
            createdAt: Date.now(),
          },
        ],
      });
      return null;
    },
  });

  const setStatus = mutationGeneric({
    args: { id: v.string(), status: statusValidator },
    handler: async (ctx, args) => {
      const current = await requireViewer(ctx);
      if (!current.isAdmin) throw new Error("Admins only.");
      const doc = await getDoc(ctx, args.id);
      await ctx.db.patch(doc._id, {
        status: args.status,
        resolvedAt: args.status === "resolved" ? Date.now() : null,
      });
      return null;
    },
  });

  /** Authors delete their own feedback, admins delete any. */
  const remove = mutationGeneric({
    args: { id: v.string() },
    handler: async (ctx, args) => {
      const current = await requireViewer(ctx);
      const doc = await getDoc(ctx, args.id);
      if (doc.authorId !== current.id && !current.isAdmin) {
        throw new Error("Forbidden.");
      }
      await ctx.db.delete(doc._id);
      return null;
    },
  });

  /**
   * What `feedbackAgentRoute` calls. Internal: only your deployment can run it,
   * so the token is checked in one place, the route.
   */
  const agent = internalMutationGeneric({
    args: {
      action: v.union(v.literal("list"), v.literal("reply"), v.literal("setStatus")),
      path: v.optional(v.string()),
      status: v.optional(statusValidator),
      id: v.optional(v.string()),
      text: v.optional(v.string()),
      name: v.optional(v.string()),
    },
    handler: async (ctx, args): Promise<FeedbackRecord[] | FeedbackRecord | null> => {
      const { action, path, status } = args;
      if (action === "list") {
        const notes = ctx.db.query(table);
        const docs = path
          ? notes.withIndex("by_path", (q) => q.eq("path", path))
          : status
            ? notes.withIndex("by_status", (q) => q.eq("status", status))
            : notes;
        return ((await docs.collect()) as FeedbackDoc[]).map(toRecord);
      }

      const id = ctx.db.normalizeId(table, args.id ?? "");
      const doc = id ? ((await ctx.db.get(id)) as FeedbackDoc | null) : null;
      if (!id || !doc) return null;
      if (action === "reply") {
        const reply = {
          id: randomId(),
          text: args.text ?? "",
          author: { id: "agent", name: args.name ?? "Agent", email: "", image: null },
          isAdmin: false,
          isAgent: true,
          createdAt: Date.now(),
        };
        await ctx.db.patch(id, { replies: [...doc.replies, reply] });
      } else if (status) {
        await ctx.db.patch(id, {
          status,
          resolvedAt: status === "resolved" ? Date.now() : null,
        });
      }
      return toRecord((await ctx.db.get(id)) as FeedbackDoc);
    },
  });

  return { viewer, list, listAll, create, reply, setStatus, remove, agent };
}

/**
 * The HTTP route behind `npx @melvynx/ai-feedback`, for your `convex/http.ts`:
 *
 * ```ts
 * http.route(feedbackAgentRoute(internal.aiFeedback.agent));
 * ```
 *
 * Reads the secret from the `AI_FEEDBACK_TOKEN` environment variable of the deployment.
 */
export function feedbackAgentRoute(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  agent: FunctionReference<"mutation", "internal", any, any>,
  options: { path?: string } = {},
) {
  return {
    path: options.path ?? "/ai-feedback",
    method: "POST" as const,
    handler: httpActionGeneric((ctx, request) =>
      createAgentHandler({
        token: process.env.AI_FEEDBACK_TOKEN,
        list: (input) => ctx.runMutation(agent, { action: "list", ...input }),
        reply: ({ id, reply }) =>
          ctx.runMutation(agent, { action: "reply", id, text: reply.text, name: reply.author.name }),
        setStatus: (input) => ctx.runMutation(agent, { action: "setStatus", ...input }),
      })(request),
    ),
  };
}
