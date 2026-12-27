/** A point `[x, y]` in pixels. */
export type FeedbackPoint = [number, number];

/**
 * Where a feedback sits on the page. `selector` points at the element under
 * the click and `ratioX`/`ratioY` place the pin inside it, so the pin follows
 * the element when the layout shifts. `x`/`y` (page pixels) are the fallback
 * when the element is gone.
 */
export type FeedbackAnchor = {
  selector: string | null;
  ratioX: number;
  ratioY: number;
  x: number;
  y: number;
};

export type FeedbackStatus = "open" | "resolved";

export type FeedbackAuthor = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

export type FeedbackReply = {
  id: string;
  text: string;
  author: FeedbackAuthor;
  isAdmin: boolean;
  /** Written by a coding agent through the agent route. */
  isAgent?: boolean;
  /** ISO date. */
  createdAt: string;
};

export type CreateFeedbackInput = {
  /** Normalized page path, e.g. `/pricing`. */
  path: string;
  text: string;
  anchor: FeedbackAnchor;
  /** Drawing strokes, in pixels relative to the anchor point. Empty for a plain comment. */
  strokes: FeedbackPoint[][];
  viewportWidth: number;
  viewportHeight: number;
};

export type FeedbackRecord = CreateFeedbackInput & {
  id: string;
  status: FeedbackStatus;
  author: FeedbackAuthor;
  replies?: FeedbackReply[];
  /** ISO date. */
  createdAt: string;
  /** ISO date, or null while open. */
  resolvedAt: string | null;
};

/** The person looking at the toolbar. */
export type FeedbackViewer = {
  id: string;
  name: string;
  image: string | null;
  /** Admins see everyone's feedback and can resolve it. */
  isAdmin: boolean;
};

/**
 * Where feedback is stored. Implement this to plug the toolbar into any
 * backend; `@melvynx/ai-feedback/convex` ships a ready-made Convex one.
 *
 * Permissions are the backend's job: `list` returns what this viewer may see
 * (their own feedback, or everything for an admin), and every write checks
 * who is calling.
 */
export interface FeedbackAdapter {
  /** The signed-in viewer, or null when signed out (the toolbar then shows `onSignIn`). */
  getViewer(): Promise<FeedbackViewer | null>;
  /** Feedback on one page, in any order. */
  list(input: { path: string }): Promise<FeedbackRecord[]>;
  create(input: CreateFeedbackInput): Promise<FeedbackRecord>;
  reply(input: { id: string; text: string }): Promise<unknown>;
  setStatus(input: { id: string; status: FeedbackStatus }): Promise<unknown>;
  remove(input: { id: string }): Promise<unknown>;
  /**
   * Optional live updates. Call `onChange` with the current list right away,
   * then whenever it changes, and return an unsubscribe function. Without it the toolbar
   * re-fetches every `pollInterval` ms.
   */
  subscribe?(
    input: { path: string },
    onChange: (records: FeedbackRecord[]) => void,
  ): () => void;
}

/** Edge of the screen the toolbar is docked to. */
export type ToolbarEdge = "top" | "bottom" | "left" | "right";

export type ToolbarPosition = {
  edge: ToolbarEdge;
  /** Where along the edge, from 0 (left/top) to 1 (right/bottom). */
  offset: number;
};

export type FeedbackNotify = {
  success: (message: string) => void;
  error: (message: string) => void;
};
