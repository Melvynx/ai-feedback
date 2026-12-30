/** A point `[x, y]` in pixels. */
export type FeedbackPoint = [number, number];

/**
 * Where a feedback sits on the page. `selector` points at the element under
 * the click and `ratioX`/`ratioY` place the pin inside it, so the pin follows
 * the element when the layout shifts. The pin hides while the element is
 * missing or hidden. Only a null selector uses `x`/`y` (page pixels) directly.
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

/** The layout the page showed, from the width of the window. */
export type FeedbackLayout = "phone" | "tablet" | "computer";

/** What the reviewer had in front of them when they pointed, to see the page as they did. */
export type FeedbackContext = {
  /** The real device. A phone layout on a `computer` is a narrow window or a simulator. */
  device: FeedbackLayout;
  /** e.g. `Safari 18.5`. */
  browser: string;
  /** e.g. `iOS 18.5`. */
  os: string;
  /** The whole screen of the device, in CSS pixels. */
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
  touch: boolean;
  /** Pinch zoom, 1 when the page is not zoomed. */
  zoom: number;
  /** Size of the page's base text in pixels: 16 unless the reviewer or the site changed it. */
  textSize: number;
  /** How far down the page was scrolled, in pixels. */
  scrollY: number;
  colorScheme: "light" | "dark";
  reducedMotion: boolean;
  /** e.g. `fr-FR`. */
  language: string;
  /** Query string of the page, e.g. `?video=2`. Values that look personal or secret become `***`. */
  search: string;
  /** The element under the pin, as it was: `left`/`top` are from the corner of the window. */
  element: {
    tag: string;
    text: string;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null;
};

export type CreateFeedbackInput = {
  /** Normalized page path, e.g. `/pricing`. */
  path: string;
  text: string;
  anchor: FeedbackAnchor;
  /** Drawing strokes, in pixels relative to the anchor point. Empty for a plain comment. */
  strokes: FeedbackPoint[][];
  /** Size of the window when the reviewer pointed. */
  viewportWidth: number;
  viewportHeight: number;
  /** Missing on notes created before 0.5.0. */
  context?: FeedbackContext;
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
