"use client";

import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
} from "motion/react";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type {
  FeedbackAdapter,
  FeedbackNotify,
  FeedbackPoint,
  FeedbackRecord,
  ToolbarPosition,
} from "../types";
import { FeedbackCard } from "./feedback-card";
import {
  elementAt,
  normalizePath,
  type Point,
  type Pointed,
  pointAt,
  resolveAnchor,
  useLayoutTick,
} from "./geometry";
import {
  CheckIcon,
  ChevronIcon,
  CommentIcon,
  GripIcon,
  LinkIcon,
  PencilIcon,
  SendIcon,
  SignInIcon,
  SpinnerIcon,
  ThreadsIcon,
  UndoIcon,
  XIcon,
} from "./icons";
import {
  type Box,
  dockedBox,
  keepOnScreen,
  EDGE_MARGIN,
  isVertical,
  useDockDrag,
  useSize,
  useToolbarPrefs,
  useViewport,
} from "./use-dock";
import { errorMessage, useAction, useFeedbackData } from "./use-feedback-data";
import {
  Avatar,
  CARD_WIDTH,
  cn,
  feedbackArea,
  focusInPlace,
  MORPH_SPRING,
  SURFACE_SPRING,
  EASE,
  FIELD,
  FOCUS_RING,
  formatDate,
  HoverBox,
  isInView,
  placeCard,
  popIn,
  PRESS,
  scrollTopFor,
  Strokes,
  SURFACE,
  SwapIcon,
  tipProps,
  ToolbarButton,
  UI_STYLE,
  uiProps,
  useCardPlacement,
  useTip,
  Z_CAPTURE,
  Z_LAYER,
  Z_TOP,
} from "./ui";

type Mode = "idle" | "comment" | "draw";
/** A feedback being written: `strokes` are relative to the anchor point. */
type Draft = Pointed & { strokes: FeedbackPoint[][] };

export type FeedbackToolbarProps = {
  /** Where feedback is read and written. */
  adapter: FeedbackAdapter;
  /** Page the feedback belongs to. Pass your router's pathname; defaults to `location.pathname`. */
  path?: string;
  /** Shows the name of each tool next to its icon. By default a tool shows only its icon, and its name on hover. */
  labels?: boolean;
  /** Shown to signed-out visitors. Omit to show a plain "Sign in to comment" hint. */
  onSignIn?: () => void;
  signInLabel?: string;
  /** Builds the link the "copy link" button copies. Omit to hide the button. */
  shareLink?: (path: string) => string;
  /** Open this feedback on load (e.g. from a `?feedbackId=` link). */
  focusId?: string | null;
  /** Hook your own toasts in. Defaults to a small built-in toast. */
  notify?: FeedbackNotify;
  /** Prefix of the localStorage keys that remember position and collapsed state. */
  storageKey?: string;
  /** Shortcut that hides and shows the toolbar, or `false` for none. */
  hotkey?: string | false;
  /** Shortcut that starts and stops comment mode, or `false` for none. Ignored while typing in a field. */
  commentHotkey?: string | false;
  /** How often to refresh the list when the adapter has no `subscribe`. */
  pollInterval?: number;
};

const DEFAULT_HOTKEY = "alt+shift+f";
const DEFAULT_COMMENT_HOTKEY = "c";
const MINI_SIZE = 40;
/** Space a tip may need on each side of its icon. */
const TIP_ROOM = 96;

function parseHotkey(hotkey: string) {
  const parts = hotkey.toLowerCase().split("+");
  const key = parts.pop() ?? "";
  return {
    key,
    alt: parts.includes("alt") || parts.includes("option"),
    shift: parts.includes("shift"),
    ctrl: parts.includes("ctrl") || parts.includes("control"),
    meta: parts.includes("meta") || parts.includes("cmd"),
  };
}

function hotkeyLabel(hotkey: string, isMac: boolean) {
  const parsed = parseHotkey(hotkey);
  const key = parsed.key.toUpperCase();
  if (isMac) {
    return `${parsed.ctrl ? "⌃" : ""}${parsed.alt ? "⌥" : ""}${parsed.shift ? "⇧" : ""}${parsed.meta ? "⌘" : ""}${key}`;
  }
  return [
    parsed.ctrl && "Ctrl",
    parsed.alt && "Alt",
    parsed.shift && "Shift",
    parsed.meta && "Meta",
    key,
  ]
    .filter(Boolean)
    .join("+");
}

function matchesHotkey(event: KeyboardEvent, hotkey: string) {
  const parsed = parseHotkey(hotkey);
  const typed = event.key.toLowerCase();
  // The typed letter is right on every keyboard layout. `code` takes over when
  // Option changes the typed character on macOS.
  const pressed =
    event.code.startsWith("Key") && !/^[a-z]$/.test(typed)
      ? event.code.slice(3).toLowerCase()
      : typed;
  return (
    pressed === parsed.key &&
    event.altKey === parsed.alt &&
    event.shiftKey === parsed.shift &&
    event.ctrlKey === parsed.ctrl &&
    event.metaKey === parsed.meta
  );
}

/** Whether the key goes to a field, a menu or anything else that takes text. */
function isTyping(event: KeyboardEvent) {
  // The first of the path, because a shadow root hides its field from `target`.
  const target = event.composedPath()[0];
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest(
        "input, textarea, select, [role=textbox], [role=combobox], [role=listbox], [role=menu]",
      ) !== null)
  );
}

/** Small built-in toasts, used when the app passes no `notify`. */
function useToasts() {
  const [toasts, setToasts] = useState<
    { id: number; kind: "success" | "error"; text: string }[]
  >([]);
  const nextId = useRef(0);

  const push = useCallback((kind: "success" | "error", text: string) => {
    const id = nextId.current++;
    setToasts((current) => [...current.slice(-2), { id, kind, text }]);
    // Errors stay until dismissed; confirmations fade on their own.
    if (kind === "success") window.setTimeout(() => dismiss(id), 2500);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useMemo<FeedbackNotify>(
    () => ({
      success: (text) => push("success", text),
      error: (text) => push("error", text),
    }),
    [push],
  );

  return { toasts, notify, dismiss };
}

export function FeedbackToolbar(props: FeedbackToolbarProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Everything below reads window and localStorage: render on the client only.
  if (!mounted) return null;
  return <Toolbar {...props} />;
}

function Toolbar(props: FeedbackToolbarProps) {
  const {
    adapter,
    storageKey = "ai-feedback",
    hotkey = DEFAULT_HOTKEY,
    commentHotkey = DEFAULT_COMMENT_HOTKEY,
    pollInterval = 30_000,
    signInLabel = "Sign in to comment",
    labels = false,
  } = props;
  const path = normalizePath(props.path ?? window.location.pathname);
  const reduceMotion = useReducedMotion();
  const builtInToasts = useToasts();
  const notify = props.notify ?? builtInToasts.notify;

  const { viewer: viewerState, records, refetch } = useFeedbackData(
    adapter,
    path,
    pollInterval,
  );
  const viewer = viewerState.data;

  /** Oldest first, so pin numbers never change when someone adds feedback. */
  const reviews = useMemo(
    () =>
      [...records.data].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [records.data],
  );

  const prefs = useToolbarPrefs(storageKey);
  const [mode, setMode] = useState<Mode>("idle");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  /** null = automatic: folded while there is open feedback. */
  const [showResolved, setShowResolved] = useState<boolean | null>(null);
  const [hoverRect, setHoverRect] = useState<DOMRect | null>(null);
  const lastPointer = useRef<Point | null>(null);
  const updateHover = useCallback(() => {
    const pointer = lastPointer.current;
    const element = pointer ? elementAt(pointer.x, pointer.y) : null;
    setHoverRect(element ? element.getBoundingClientRect() : null);
  }, []);

  // While choosing a spot, keep the highlight on what is under the pointer
  // when the page scrolls or moves under it.
  useEffect(() => {
    if (mode !== "comment") return;
    let frame = 0;
    const onChange = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateHover);
    };
    window.addEventListener("scroll", onChange, { capture: true, passive: true });
    window.addEventListener("resize", onChange);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onChange, { capture: true });
      window.removeEventListener("resize", onChange);
    };
  }, [mode, updateHover]);

  // Drawing in progress, in page coordinates.
  const liveStrokes = useRef<FeedbackPoint[][]>([]);
  const drawnAt = useRef<Pointed | null>(null);
  const isDrawing = useRef(false);
  const [, setStrokeVersion] = useState(0);
  const redraw = () => setStrokeVersion((version) => version + 1);

  const layerRef = useRef<HTMLDivElement>(null);
  const focusHandled = useRef(false);
  const miniRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useLayoutTick(!prefs.collapsed && (reviews.length > 0 || mode !== "idle"));
  useViewport();

  const bar = useSize<HTMLDivElement>();
  // The first measure places the toolbar instantly; later changes animate.
  const [measured, setMeasured] = useState(false);
  useEffect(() => {
    if (!bar.size.width || measured) return;
    const frame = requestAnimationFrame(() => setMeasured(true));
    return () => cancelAnimationFrame(frame);
  }, [bar.size.width, measured]);
  const dock = useDockDrag({
    position: prefs.position,
    onDrop: prefs.setPosition,
  });
  // While dragging, the toolbar already takes the shape of the edge it will snap to.
  const edge = (dock.preview ?? prefs.position).edge;
  const vertical = isVertical(edge);
  const iconOnly = vertical || !labels;
  const tip = useTip();

  const resetDrawing = () => {
    liveStrokes.current = [];
    drawnAt.current = null;
    isDrawing.current = false;
    redraw();
  };

  const draftId = useRef(0);
  /** Drops the comment or drawing in progress. The mode stays on for the next one. */
  const clearDraft = () => {
    draftId.current += 1;
    setDraft(null);
    setText("");
    setHoverRect(null);
    resetDrawing();
  };

  const stopEverything = () => {
    setMode("idle");
    clearDraft();
  };

  const createAction = useAction(
    async (input: Draft) => {
      // Counted before sending: a live list can already hold the new note after it.
      const number = reviews.length + 1;
      const id = draftId.current;
      await adapter.create({
        path,
        text: text.trim(),
        ...input,
      });
      return { number, id };
    },
    {
      onSuccess: ({ number, id }) => {
        // Closed while sending: the comment being written now is another one.
        if (id === draftId.current) {
          clearDraft();
          setOpenId(null);
        }
        void refetch();
        notify.success(`Feedback #${number} sent`);
      },
      onError: (error) => notify.error(errorMessage(error, "Could not send. Check your connection and try again.")),
    },
  );

  const deleteAction = useAction((id: string) => adapter.remove({ id }), {
    onSuccess: () => {
      setOpenId(null);
      void refetch();
      notify.success("Feedback deleted");
    },
    onError: () => notify.error("Could not delete this feedback. Try again."),
  });

  const statusAction = useAction(
    (input: { id: string; status: "open" | "resolved" }) =>
      adapter.setStatus(input),
    {
      onSuccess: () => void refetch(),
      onError: () => notify.error("Could not change the status. Try again."),
    },
  );

  const replyAction = useAction(
    (input: { id: string; text: string }) => adapter.reply(input),
    {
      onSuccess: () => void refetch(),
      onError: (error) =>
        notify.error(errorMessage(error, "Could not send the reply. Try again.")),
    },
  );

  // A new page starts clean.
  useEffect(() => {
    stopEverything();
    setOpenId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const focusReview = (review: FeedbackRecord, mayScroll = true) => {
    const position = resolveAnchor(review.anchor);
    if (!position) return;
    // Already on screen: open it where it is.
    if (mayScroll && !isInView(position.y)) {
      window.scrollTo({
        top: scrollTopFor(position.y),
        behavior: reduceMotion ? "auto" : "smooth",
      });
    }
    // The list sits on top of the page, so close it to free the card.
    setPanelOpen(false);
    setOpenId(review.id);
  };

  // `focusId` (e.g. from an admin link): jump straight to that feedback.
  useEffect(() => {
    if (focusHandled.current || reviews.length === 0) return;
    focusHandled.current = true;
    const review =
      props.focusId && reviews.find((item) => item.id === props.focusId);
    if (!review) return;
    // A visitor who already started scrolling keeps control of the page.
    const { scrollY } = window;
    window.setTimeout(
      () => focusReview(review, Math.abs(window.scrollY - scrollY) < 4),
      300,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviews, props.focusId]);

  const collapse = (next: boolean) => {
    if (next) {
      stopEverything();
      setOpenId(null);
      setPanelOpen(false);
    }
    prefs.setCollapsed(next);
  };

  // Keep keyboard focus on the control that replaced the one just clicked.
  const focusAfterToggle = useRef(false);
  useEffect(() => {
    if (!focusAfterToggle.current) return;
    focusAfterToggle.current = false;
    focusInPlace((prefs.collapsed ? miniRef : closeRef).current);
  }, [prefs.collapsed]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (hotkey && matchesHotkey(event, hotkey)) {
        event.preventDefault();
        collapse(!prefs.collapsed);
        return;
      }
      const writing = Boolean(draft) || liveStrokes.current.length > 0;
      if (commentHotkey && matchesHotkey(event, commentHotkey)) {
        // A comment in progress stays: one stray key must not erase it.
        if (!viewer || prefs.collapsed || writing) return;
        if (event.repeat || event.defaultPrevented || isTyping(event)) return;
        event.preventDefault();
        startMode("comment");
        return;
      }
      if (event.key !== "Escape") return;
      tip.hide();
      // What is on top closes first, the mode last.
      if (writing) clearDraft();
      else if (openId) setOpenId(null);
      else if (panelOpen) setPanelOpen(false);
      else if (mode !== "idle") stopEverything();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, mode, openId, panelOpen, prefs.collapsed, hotkey, commentHotkey, viewer]);

  // Page coordinates -> coordinates inside the absolutely positioned layer.
  const layerRect = layerRef.current?.getBoundingClientRect();
  const origin = layerRect
    ? { x: layerRect.left + window.scrollX, y: layerRect.top + window.scrollY }
    : { x: 0, y: 0 };
  const toLocal = (point: Point) => ({
    x: point.x - origin.x,
    y: point.y - origin.y,
  });

  const startMode = (next: Mode) => {
    if (!viewer) return;
    clearDraft();
    setOpenId(null);
    setPanelOpen(false);
    setMode(mode === next ? "idle" : next);
  };

  /** The drawing in progress, ready to send with its comment. */
  const drawingDraft = (): Draft | null => {
    const pointed = drawnAt.current;
    if (!pointed || liveStrokes.current.length === 0) return null;
    const { anchor } = pointed;
    return {
      ...pointed,
      strokes: liveStrokes.current.map((stroke) =>
        stroke.map(([x, y]) => [x - anchor.x, y - anchor.y] as FeedbackPoint),
      ),
    };
  };

  const onDrawStart = (event: { clientX: number; clientY: number }) => {
    if (!drawnAt.current) {
      drawnAt.current = pointAt(event.clientX, event.clientY);
    }
    isDrawing.current = true;
    liveStrokes.current = [
      ...liveStrokes.current,
      [[event.clientX + window.scrollX, event.clientY + window.scrollY]],
    ];
    redraw();
  };

  const onDrawMove = (event: { clientX: number; clientY: number }) => {
    if (!isDrawing.current) return;
    const root = document.documentElement;
    const stroke = liveStrokes.current.at(-1);
    if (!stroke) return;
    // The pointer keeps reporting outside the window: the line stops at its edge.
    const x =
      Math.min(Math.max(event.clientX, 0), root.clientWidth) + window.scrollX;
    const y =
      Math.min(Math.max(event.clientY, 0), root.clientHeight) + window.scrollY;
    const [lastX, lastY] = stroke[stroke.length - 1];
    if (Math.hypot(x - lastX, y - lastY) < 3 || stroke.length >= 1500) return;
    stroke.push([x, y]);
    redraw();
  };

  const onDrawEnd = () => {
    isDrawing.current = false;
    redraw();
  };

  const undoStroke = () => {
    liveStrokes.current = liveStrokes.current.slice(0, -1);
    if (liveStrokes.current.length === 0) drawnAt.current = null;
    redraw();
  };

  const draftAnchor = draft?.anchor ?? drawnAt.current?.anchor;
  const draftPosition = draftAnchor ? resolveAnchor(draftAnchor) : null;
  // Between two strokes, the comment box waits beside the drawing.
  const liveDraft =
    mode === "draw" && !isDrawing.current && !draft ? drawingDraft() : null;
  const pendingDraft = draft ?? liveDraft;
  const composer = pendingDraft && draftPosition
    ? { draft: pendingDraft, base: draftPosition }
    : null;
  const composerKey = composer
    ? [
        composer.draft.anchor.x,
        composer.draft.anchor.y,
        ...composer.draft.strokes.map((stroke) => stroke.length),
      ].join()
    : null;
  const placeComposer = useCardPlacement(composerKey);
  const isDrawingComment = Boolean(composer?.draft.strokes.length);
  const canSend = !createAction.pending && Boolean(text.trim());
  // Measure each target once. The list keeps its original numbering across tab changes.
  const positions = reviews.map((review) => {
    if (prefs.collapsed) return null;
    if (review.status === "resolved" && !panelOpen && review.id !== openId) return null;
    return resolveAnchor(review.anchor);
  });
  const openIndex = reviews.findIndex((review) => review.id === openId);
  const openPosition = positions[openIndex];
  const openReview = openPosition ? reviews[openIndex] : null;
  const placeOpenCard = useCardPlacement(openReview?.id ?? null);
  const openCount = reviews.filter((review) => review.status === "open").length;
  /**
   * Resolved feedback stays off the page unless it is opened or its section
   * is expanded in the list, so old notes don't bury the open ones.
   */
  const pinnedReviews = reviews.flatMap((review, index) => {
    const base = positions[index];
    if (!base) return [];
    if (review.status === "resolved" && review.id !== openId && !(panelOpen && showResolved)) return [];
    return [{ review, index, base }];
  });
  const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
  const shortcut = hotkey ? hotkeyLabel(hotkey, isMac) : null;
  const commentShortcut = commentHotkey
    ? hotkeyLabel(commentHotkey, isMac)
    : null;
  const pinPop = reduceMotion
    ? { opacity: 0 }
    : { opacity: 0, scale: 0.4, filter: "blur(2px)" };

  // Where the toolbar (or its collapsed button) sits on screen.
  // Never 0×0, even before the first measure: some content blockers hide
  // empty fixed elements for good (PopUpOFF does).
  const surfaceSize =
    prefs.collapsed || !bar.size.width
      ? { width: MINI_SIZE, height: MINI_SIZE }
      : bar.size;
  const barBox: Box = dock.drag
    ? keepOnScreen(
        {
          left: dock.drag.x - dock.grab.x * surfaceSize.width,
          top: dock.drag.y - dock.grab.y * surfaceSize.height,
        },
        surfaceSize,
      )
    : dockedBox(prefs.position, surfaceSize);
  const barRect = {
    left: barBox.left,
    top: barBox.top,
    right: barBox.left + surfaceSize.width,
    bottom: barBox.top + surfaceSize.height,
  };

  const send = (target: Draft) => {
    if (canSend) void createAction.mutate(target).catch(() => {});
  };

  const openCardStyle = (review: FeedbackRecord, base: Point) => {
    return placeOpenCard(base, origin, () =>
      placeCard(
        feedbackArea(base, review.strokes, true),
        isInView(base.y) ? window.scrollY : scrollTopFor(base.y),
      ),
    );
  };

  const layer = (
    <div
      {...uiProps}
      ref={layerRef}
      style={{
        ...UI_STYLE,
        position: "absolute",
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        zIndex: Z_LAYER,
        pointerEvents: "none",
      }}
    >
      <AnimatePresence>
        {!prefs.collapsed
          ? pinnedReviews.map(({ review, base }) => (
              <Strokes
                key={`strokes-${review.id}`}
                strokes={review.strokes}
                base={base}
                toLocal={toLocal}
                muted={review.status === "resolved"}
                title={review.text || undefined}
                drawIn
                onClick={
                  mode === "idle" ? () => setOpenId(review.id) : undefined
                }
              />
            ))
          : null}
      </AnimatePresence>

      {liveStrokes.current.length > 0 && draftPosition && drawnAt.current ? (
        <Strokes
          strokes={liveStrokes.current}
          base={{
            x: draftPosition.x - drawnAt.current.anchor.x,
            y: draftPosition.y - drawnAt.current.anchor.y,
          }}
          toLocal={toLocal}
        />
      ) : null}

      {draft && draftPosition ? (
        <Strokes
          strokes={draft.strokes}
          base={draftPosition}
          toLocal={toLocal}
        />
      ) : null}

      <AnimatePresence>
        {!prefs.collapsed
          ? pinnedReviews.map(({ review, index, base }, pinIndex) => {
              const position = toLocal(base);
              const resolved = review.status === "resolved";
              const isOpen = openId === review.id;
              return (
                <motion.button
                  key={review.id}
                  type="button"
                  initial={pinPop}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    filter: "blur(0px)",
                    transition: {
                      duration: 0.3,
                      ease: EASE,
                      delay: Math.min(pinIndex, 10) * 0.03,
                    },
                  }}
                  exit={{ ...pinPop, transition: { duration: 0.15 } }}
                  onClick={() =>
                    setOpenId((current) =>
                      current === review.id ? null : review.id,
                    )
                  }
                  title={review.text}
                  aria-label={`Feedback #${index + 1} by ${review.author.name}${resolved ? ", resolved" : ""}`}
                  aria-expanded={isOpen}
                  className={cn(
                    "absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full rounded-bl-none text-xs font-bold text-white tabular-nums shadow-lg ring-2 ring-white transition-[scale,box-shadow] duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:scale-110 motion-reduce:hover:scale-100",
                    FOCUS_RING,
                    resolved ? "bg-zinc-500" : "bg-violet-600",
                    isOpen &&
                      "scale-110 shadow-[0_0_0_6px_rgba(167,139,250,0.35)] motion-reduce:scale-100",
                  )}
                  style={{
                    left: position.x,
                    top: position.y,
                    pointerEvents: "auto",
                  }}
                >
                  {resolved ? <CheckIcon className="size-3.5" /> : index + 1}
                </motion.button>
              );
            })
          : null}
      </AnimatePresence>

      <AnimatePresence>
        {composer && draft && draftPosition && draft.strokes.length === 0 ? (
          <motion.span
            key="draft-pin"
            initial={pinPop}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ ...pinPop, transition: { duration: 0.15 } }}
            transition={{ duration: 0.3, ease: EASE }}
            className="absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full rounded-bl-none bg-violet-600 shadow-lg ring-2 ring-white"
            style={{
              left: toLocal(draftPosition).x,
              top: toLocal(draftPosition).y,
            }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {composer ? (
          <motion.form
            // A new box for each comment, so its field takes the focus even while
            // the last one is still fading out.
            key={`composer-${draftId.current}`}
            {...popIn(reduceMotion)}
            aria-label="New feedback"
            className={cn(
              "absolute flex flex-col gap-2 rounded-[20px] p-3",
              SURFACE,
            )}
            style={{
              ...placeComposer(
                composer.base,
                origin,
                () =>
                  placeCard(
                    feedbackArea(
                      composer.base,
                      composer.draft.strokes,
                      composer.draft.strokes.length === 0,
                    ),
                    window.scrollY,
                  ),
              ),
              width: CARD_WIDTH,
              pointerEvents: "auto",
            }}
            onSubmit={(event) => {
              event.preventDefault();
              send(composer.draft);
            }}
          >
            <textarea
              ref={focusInPlace}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  send(composer.draft);
                }
              }}
              maxLength={2000}
              rows={3}
              aria-label="Your feedback"
              placeholder={
                isDrawingComment
                  ? "What should change here?"
                  : "Your feedback on this spot…"
              }
              className={cn(FIELD, "resize-none")}
            />
            <div className="flex items-center justify-between gap-2">
              <span
                className="hidden items-center gap-1 text-[11px] text-zinc-400 sm:flex"
                aria-hidden="true"
              >
                <kbd className="rounded bg-white/10 px-1 py-px font-sans text-zinc-300">
                  {isMac ? "⌘" : "Ctrl"}
                </kbd>
                <kbd className="rounded bg-white/10 px-1 py-px font-sans text-zinc-300">
                  ↵
                </kbd>
                to send
              </span>
              <div className="ml-auto flex gap-1.5">
                <button
                  type="button"
                  onClick={clearDraft}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white",
                    PRESS,
                    FOCUS_RING,
                  )}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-busy={createAction.pending}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[12px] font-semibold text-white hover:bg-violet-500 disabled:opacity-50",
                    PRESS,
                    FOCUS_RING,
                  )}
                >
                  <SwapIcon id={createAction.pending ? "loading" : "send"}>
                    {createAction.pending ? (
                      <SpinnerIcon className="size-3.5 animate-spin" />
                    ) : (
                      <SendIcon className="size-3.5" />
                    )}
                  </SwapIcon>
                  Send
                </button>
              </div>
            </div>
          </motion.form>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {openReview && openPosition && !draft && !prefs.collapsed ? (
          <FeedbackCard
            key={openReview.id}
            record={openReview}
            number={openIndex + 1}
            viewer={viewer}
            style={openCardStyle(openReview, openPosition)}
            onClose={() => setOpenId(null)}
            onDelete={() =>
              void deleteAction.mutate(openReview.id).catch(() => {})
            }
            onToggleStatus={() =>
              void statusAction
                .mutate({
                  id: openReview.id,
                  status: openReview.status === "open" ? "resolved" : "open",
                })
                .catch(() => {})
            }
            onReply={(replyText) =>
              replyAction.mutate({ id: openReview.id, text: replyText })
            }
            replying={replyAction.pending}
            busy={deleteAction.pending || statusAction.pending}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );

  // Picking a spot listens on the page itself, not on a full-screen layer:
  // content blockers (popup removers) hide such layers, which broke picking.
  const picking = useRef({
    mode,
    pick: (_x: number, _y: number) => {},
    drawStart: onDrawStart,
    drawMove: onDrawMove,
    drawEnd: onDrawEnd,
  });
  picking.current = {
    mode,
    pick: (x, y) => {
      lastPointer.current = null;
      setHoverRect(null);
      setText("");
      setDraft({ ...pointAt(x, y), strokes: [] });
    },
    drawStart: onDrawStart,
    drawMove: onDrawMove,
    drawEnd: onDrawEnd,
  };
  const isPicking = mode !== "idle" && !draft;

  useEffect(() => {
    if (!isPicking) return;
    const root = document.documentElement;
    const isOwnUi = (event: Event) =>
      event.target instanceof Element &&
      Boolean(event.target.closest("[data-ai-feedback]"));
    const block = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (isOwnUi(event) || event.button !== 0) return;
      block(event);
      if (picking.current.mode === "draw") picking.current.drawStart(event);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (picking.current.mode === "draw") {
        if (isDrawing.current) {
          event.preventDefault();
          // The release never arrived (let go over an iframe or another app).
          if (event.buttons === 0) {
            picking.current.drawEnd();
            return;
          }
          picking.current.drawMove(event);
        }
        return;
      }
      if (isOwnUi(event)) {
        lastPointer.current = null;
        setHoverRect(null);
        return;
      }
      lastPointer.current = { x: event.clientX, y: event.clientY };
      updateHover();
    };
    const onPointerUp = (event: PointerEvent) => {
      if (picking.current.mode === "draw" && isDrawing.current) {
        block(event);
        picking.current.drawEnd();
      }
    };
    const onClick = (event: MouseEvent) => {
      if (isOwnUi(event)) return;
      // Links, buttons and the page's own handlers must not fire while picking.
      block(event);
      if (picking.current.mode === "comment") {
        picking.current.pick(event.clientX, event.clientY);
      }
    };
    const onLeave = () => {
      lastPointer.current = null;
      setHoverRect(null);
    };

    const style = document.createElement("style");
    style.setAttribute("data-ai-feedback-picking", "");
    style.textContent = `html, html *:not([data-ai-feedback] *) { cursor: crosshair !important; user-select: none !important; -webkit-user-select: none !important; }${
      mode === "draw" ? " html, html *:not([data-ai-feedback] *) { touch-action: none !important; }" : ""
    }`;
    document.head.appendChild(style);

    const options = { capture: true, passive: false } as const;
    window.addEventListener("pointerdown", onPointerDown, options);
    window.addEventListener("pointermove", onPointerMove, options);
    window.addEventListener("pointerup", onPointerUp, options);
    window.addEventListener("pointercancel", onPointerUp, options);
    window.addEventListener("mousedown", onClickGuard, options);
    window.addEventListener("click", onClick, options);
    window.addEventListener("auxclick", onClickGuard, options);
    root.addEventListener("pointerleave", onLeave);

    function onClickGuard(event: MouseEvent) {
      if (!isOwnUi(event)) block(event);
    }

    return () => {
      style.remove();
      window.removeEventListener("pointerdown", onPointerDown, options);
      window.removeEventListener("pointermove", onPointerMove, options);
      window.removeEventListener("pointerup", onPointerUp, options);
      window.removeEventListener("pointercancel", onPointerUp, options);
      window.removeEventListener("mousedown", onClickGuard, options);
      window.removeEventListener("click", onClick, options);
      window.removeEventListener("auxclick", onClickGuard, options);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, [isPicking, mode, updateHover]);

  const hoverBox = (
    <AnimatePresence>
      {mode === "comment" && hoverRect && !draft ? (
        <HoverBox key="hover" rect={hoverRect} />
      ) : null}
    </AnimatePresence>
  );

  const copyLink = async () => {
    if (!props.shareLink) return;
    const link = props.shareLink(path);
    try {
      await navigator.clipboard.writeText(link);
      notify.success("Feedback link copied");
    } catch {
      notify.error(`Copy blocked by the browser. Link: ${link}`);
    }
  };

  const feedbackRow = (review: FeedbackRecord, index: number) => {
    const resolved = review.status === "resolved";
    const number = reviews.indexOf(review) + 1;
    const hidden = !positions[number - 1];
    const replyCount = review.replies?.length ?? 0;
    return (
      <motion.li
        key={review.id}
        initial={
          reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }
        }
        animate={{
          opacity: 1,
          y: 0,
          transition: {
            duration: 0.25,
            ease: EASE,
            delay: Math.min(index, 6) * 0.03,
          },
        }}
      >
        <button
          type="button"
          disabled={hidden}
          onClick={() => focusReview(review)}
          className={cn(
            "flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left enabled:hover:bg-white/[0.06] disabled:cursor-default",
            PRESS,
            FOCUS_RING,
            "focus-visible:outline-offset-0",
            !hidden && openId === review.id && "bg-white/[0.08]",
          )}
        >
          <span
            className={cn(
              "mt-px flex size-5 shrink-0 items-center justify-center rounded-full rounded-bl-[4px] text-[10px] font-semibold tabular-nums",
              resolved
                ? "bg-white/10 text-zinc-300"
                : "bg-violet-600 text-white",
            )}
            aria-hidden="true"
          >
            {resolved ? <CheckIcon className="size-3" /> : number}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span
              className={cn(
                "line-clamp-2 text-[13px] leading-[1.4] text-pretty",
                resolved ? "text-zinc-300" : "text-white",
              )}
            >
              <span className="sr-only">
                {`#${number}${resolved ? ", resolved" : ""}: `}
              </span>
              {review.text || "Drawing, no text"}
            </span>
            <span className="truncate text-[12px] leading-[1.4] text-zinc-400">
              {hidden ? "Element not visible · " : ""}
              {review.author.name} · {formatDate(review.createdAt)}
              {review.strokes.length ? " · Drawing" : ""}
              {replyCount
                ? ` · ${replyCount} ${replyCount > 1 ? "replies" : "reply"}`
                : ""}
            </span>
          </span>
        </button>
      </motion.li>
    );
  };

  const openReviews = reviews.filter((review) => review.status === "open");
  const resolvedReviews = reviews.filter(
    (review) => review.status === "resolved",
  );
  // Resolved feedback folds away while there is open feedback to deal with.
  const resolvedExpanded = showResolved ?? openReviews.length === 0;

  const panelBody = records.loading ? (
    <p className="flex items-center gap-2 px-3 py-6 text-[13px] text-zinc-300">
      <SpinnerIcon className="size-4 animate-spin" />
      Loading feedback…
    </p>
  ) : records.error && reviews.length === 0 ? (
    <div className="flex flex-col items-start gap-2 px-3 py-4">
      <p className="text-[13px] text-zinc-300">
        Could not load the feedback. Check your connection.
      </p>
      <button
        type="button"
        onClick={() => void refetch()}
        className={cn(
          "rounded-lg bg-white/10 px-2.5 py-1.5 text-[12px] font-medium hover:bg-white/15",
          PRESS,
          FOCUS_RING,
        )}
      >
        Try again
      </button>
    </div>
  ) : reviews.length === 0 ? (
    <div className="flex flex-col items-center gap-1.5 px-6 py-8 text-center">
      <span className="mb-1.5 flex size-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300">
        <CommentIcon className="size-[18px]" />
      </span>
      <p className="text-[13px] font-medium text-white">No feedback yet</p>
      <p className="max-w-[24ch] text-[12px] leading-[1.45] text-pretty text-zinc-400">
        Pick Comment or Draw, then click anywhere on the page.
      </p>
    </div>
  ) : (
    <>
      {openReviews.length ? (
        <ul className="flex flex-col gap-px">
          {openReviews.map((review, index) => feedbackRow(review, index))}
        </ul>
      ) : (
        <p className="px-2.5 py-3 text-[13px] text-zinc-300">
          Nothing open. All feedback is resolved.
        </p>
      )}
      {resolvedReviews.length ? (
        <section className="mt-1 flex flex-col gap-px">
          <button
            type="button"
            onClick={() => setShowResolved(!resolvedExpanded)}
            aria-expanded={resolvedExpanded}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200",
              PRESS,
              FOCUS_RING,
            )}
          >
            <ChevronIcon
              className={cn(
                "size-3.5 transition-[rotate] duration-200 ease-[cubic-bezier(0.2,0,0,1)]",
                resolvedExpanded && "rotate-90",
              )}
            />
            Resolved
            <span className="tabular-nums">{resolvedReviews.length}</span>
          </button>
          {resolvedExpanded ? (
            <ul className="flex flex-col gap-px">
              {resolvedReviews.map((review, index) =>
                feedbackRow(review, index),
              )}
            </ul>
          ) : null}
        </section>
      ) : null}
    </>
  );

  // The list opens as a popover next to the toolbar, on its inner side.
  const gap = 10;
  const panelWidth = Math.min(360, window.innerWidth - EDGE_MARGIN * 2);
  const clampLeft = (left: number) =>
    Math.min(
      Math.max(left, EDGE_MARGIN),
      window.innerWidth - EDGE_MARGIN - panelWidth,
    );
  const barCenterX = (barRect.left + barRect.right) / 2;
  const sideTop = Math.max(
    EDGE_MARGIN,
    Math.min(barRect.top, window.innerHeight - EDGE_MARGIN - 480),
  );
  const panelPlacement: {
    style: CSSProperties;
    origin: string;
    offset: Point;
  } = (() => {
    switch (prefs.position.edge) {
      case "bottom":
        return {
          style: {
            left: clampLeft(barCenterX - panelWidth / 2),
            bottom: window.innerHeight - barRect.top + gap,
            maxHeight: Math.min(520, barRect.top - gap - EDGE_MARGIN),
          },
          origin: "bottom center",
          offset: { x: 0, y: 8 },
        };
      case "top":
        return {
          style: {
            left: clampLeft(barCenterX - panelWidth / 2),
            top: barRect.bottom + gap,
            maxHeight: Math.min(
              520,
              window.innerHeight - barRect.bottom - gap - EDGE_MARGIN,
            ),
          },
          origin: "top center",
          offset: { x: 0, y: -8 },
        };
      case "left":
        return {
          style: {
            left: barRect.right + gap,
            top: sideTop,
            maxHeight: Math.min(
              520,
              window.innerHeight - sideTop - EDGE_MARGIN,
            ),
          },
          origin: "left top",
          offset: { x: -8, y: 0 },
        };
      case "right":
        return {
          style: {
            right: window.innerWidth - barRect.left + gap,
            top: sideTop,
            maxHeight: Math.min(
              520,
              window.innerHeight - sideTop - EDGE_MARGIN,
            ),
          },
          origin: "right top",
          offset: { x: 8, y: 0 },
        };
    }
  })();

  const panel = (
    <AnimatePresence>
      {panelOpen && !prefs.collapsed ? (
        <motion.aside
          key="panel"
          {...uiProps}
          aria-label="Feedback on this page"
          initial={
            reduceMotion
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  scale: 0.96,
                  ...panelPlacement.offset,
                  filter: "blur(4px)",
                }
          }
          animate={{
            opacity: 1,
            scale: 1,
            x: 0,
            y: 0,
            filter: "blur(0px)",
            transition: SURFACE_SPRING,
          }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0.15 } }
              : {
                  opacity: 0,
                  scale: 0.97,
                  x: panelPlacement.offset.x / 2,
                  y: panelPlacement.offset.y / 2,
                  filter: "blur(4px)",
                  transition: { duration: 0.15, ease: "easeOut" },
                }
          }
          className={cn(
            "fixed flex flex-col overflow-hidden rounded-[22px]",
            SURFACE,
          )}
          style={{
            ...UI_STYLE,
            ...panelPlacement.style,
            width: panelWidth,
            zIndex: Z_TOP,
            transformOrigin: panelPlacement.origin,
          }}
        >
          <header className="flex items-start justify-between gap-2 pt-3.5 pr-2.5 pb-2 pl-4">
            <div className="min-w-0">
              <h2 className="text-[15px] leading-tight font-semibold tracking-[-0.01em] text-white">
                Feedback
              </h2>
              <p className="mt-0.5 text-[12px] text-zinc-400 tabular-nums">
                {openCount} open · {reviews.length - openCount} resolved
                {viewer?.isAdmin ? " · everyone’s" : " · yours"}
              </p>
            </div>
            <div className="flex items-center">
              {props.shareLink ? (
                <button
                  type="button"
                  onClick={copyLink}
                  title="Copy the feedback link for this page"
                  aria-label="Copy the feedback link for this page"
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white",
                    PRESS,
                    FOCUS_RING,
                  )}
                >
                  <LinkIcon className="size-4" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                title="Close"
                aria-label="Close the feedback list"
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white",
                  PRESS,
                  FOCUS_RING,
                )}
              >
                <XIcon className="size-4" />
              </button>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pb-2 [mask-image:linear-gradient(to_bottom,black_calc(100%-20px),transparent)]">
            {panelBody}
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );

  // The drawing hint sits next to the toolbar, on its inner side.
  const drawBarStyle: CSSProperties = (() => {
    const centerX = (barRect.left + barRect.right) / 2;
    const centerY = (barRect.top + barRect.bottom) / 2;
    const clampX = Math.min(
      Math.max(centerX, 160),
      window.innerWidth - 160,
    );
    switch (prefs.position.edge) {
      case "bottom":
        return {
          left: clampX,
          top: barRect.top - gap,
          translate: "-50% -100%",
        };
      case "top":
        return { left: clampX, top: barRect.bottom + gap, translate: "-50% 0" };
      case "left":
        return { left: barRect.right + gap, top: centerY, translate: "0 -50%" };
      case "right":
        return {
          left: barRect.left - gap,
          top: centerY,
          translate: "-100% -50%",
        };
    }
  })();

  const drawBar = (
    <AnimatePresence>
      {mode === "draw" && !draft ? (
        <div
          {...uiProps}
          className="fixed"
          style={{ ...drawBarStyle, zIndex: Z_TOP }}
        >
          <motion.div
            key="draw-bar"
            {...popIn(reduceMotion)}
            className={cn(
              "flex max-w-[calc(100vw-16px)] items-center gap-1 rounded-full p-1 pl-4",
              SURFACE,
            )}
            style={UI_STYLE}
          >
            <span
              className="mr-1 truncate text-[12px] whitespace-nowrap text-zinc-300"
              aria-live="polite"
            >
              {liveStrokes.current.length
                ? "Keep drawing, or write your comment"
                : "Draw on the page"}
            </span>
            <button
              type="button"
              title="Undo last stroke"
              aria-label="Undo last stroke"
              disabled={liveStrokes.current.length === 0}
              onClick={undoStroke}
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40",
                PRESS,
                FOCUS_RING,
              )}
            >
              <UndoIcon className="size-4" />
            </button>
            <button
              type="button"
              onClick={stopEverything}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-[12px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white",
                PRESS,
                FOCUS_RING,
              )}
            >
              Cancel
            </button>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );

  const separator = (
    <span
      className={cn(
        "shrink-0 bg-white/10",
        vertical ? "my-1 h-px w-5" : "mx-1 hidden h-5 w-px sm:inline",
      )}
      aria-hidden="true"
    />
  );

  const countBadge = (floating: boolean) =>
    openCount ? (
      <span
        className={cn(
          "flex items-center justify-center rounded-full bg-violet-600 font-semibold text-white tabular-nums",
          floating
            ? "absolute -top-2 -right-2.5 h-[15px] min-w-[15px] px-1 text-[10px] leading-none"
            : "h-[18px] min-w-[18px] px-1 text-[11px]",
        )}
      >
        {openCount}
      </span>
    ) : null;

  const tools = viewerState.loading ? (
    <span className="flex h-9 items-center gap-2 px-3 text-[13px] text-zinc-300">
      <SpinnerIcon className="size-4 animate-spin" />
      {iconOnly ? null : "Feedback"}
    </span>
  ) : !viewer ? (
    props.onSignIn ? (
      <button
        type="button"
        onClick={props.onSignIn}
        {...(vertical ? tipProps(signInLabel) : { title: signInLabel })}
        aria-label={signInLabel}
        className={cn(
          "flex h-9 items-center gap-2 rounded-full bg-white text-[13px] font-semibold text-zinc-950 hover:bg-zinc-200",
          vertical ? "w-9 justify-center" : "px-4",
          PRESS,
          FOCUS_RING,
        )}
      >
        <SignInIcon className="size-4" />
        {vertical ? null : signInLabel}
      </button>
    ) : (
      <span className="px-3 text-[13px] text-zinc-300">{signInLabel}</span>
    )
  ) : (
    <>
      <ToolbarButton
        label="Comment"
        keys={commentShortcut}
        icon={<CommentIcon className="size-4" />}
        iconOnly={iconOnly}
        active={mode === "comment"}
        pill="ai-feedback-mode"
        ariaPressed={mode === "comment"}
        onClick={() => startMode("comment")}
      />
      <ToolbarButton
        label="Draw"
        icon={<PencilIcon className="size-4" />}
        iconOnly={iconOnly}
        active={mode === "draw"}
        pill="ai-feedback-mode"
        ariaPressed={mode === "draw"}
        onClick={() => startMode("draw")}
      />
      <ToolbarButton
        label="Feedback"
        ariaLabel={`Feedback list, ${openCount} open`}
        icon={<ThreadsIcon className="size-4" />}
        iconOnly={iconOnly}
        active={panelOpen}
        pill="ai-feedback-panel"
        ariaExpanded={panelOpen}
        onClick={() => setPanelOpen((open) => !open)}
        badge={countBadge(iconOnly)}
      />
      {separator}
      <span
        className={cn("shrink-0", vertical ? "py-1.5" : "px-1.5")}
        {...tipProps(viewer.isAdmin ? `${viewer.name} (admin)` : viewer.name)}
      >
        <Avatar
          name={viewer.name}
          image={viewer.image}
          isAdmin={viewer.isAdmin}
        />
      </span>
    </>
  );

  const hideLabel = shortcut
    ? `Hide the feedback toolbar (${shortcut})`
    : "Hide the feedback toolbar";
  const showLabel = shortcut
    ? `Show the feedback toolbar (${shortcut})`
    : "Show the feedback toolbar";

  // One surface that morphs between the toolbar and its collapsed button:
  // position and size spring together, the contents cross-fade inside.
  const collapsed = prefs.collapsed;
  const toolbar = (
    <motion.div
      {...uiProps}
      {...tip.areaProps}
      initial={false}
      animate={{
        left: barBox.left,
        top: barBox.top,
        width: surfaceSize.width,
        height: surfaceSize.height,
        scale: dock.drag && !reduceMotion ? 1.04 : 1,
      }}
      transition={
        reduceMotion || !measured
          ? { duration: 0 }
          : dock.drag
            ? { left: { duration: 0 }, top: { duration: 0 }, default: MORPH_SPRING }
            : MORPH_SPRING
      }
      style={{
        ...UI_STYLE,
        position: "fixed",
        zIndex: Z_TOP,
        // Invisible until measured, so the first frame never shows a wrong size.
        opacity: measured ? undefined : 0,
      }}
    >
      <div
        className={cn(
          "absolute inset-0 overflow-hidden rounded-full transition-shadow duration-200",
          SURFACE,
          dock.drag && "shadow-[0_0_0_1px_rgb(167_139_250/0.35),0_24px_48px_-12px_rgb(0_0_0/0.6)]",
        )}
      >
        <motion.div
          ref={bar.ref}
          role="toolbar"
          aria-label="Feedback tools"
          aria-orientation={vertical ? "vertical" : "horizontal"}
          inert={collapsed}
          initial={false}
          animate={
            collapsed
              ? {
                  opacity: 0,
                  scale: reduceMotion ? 1 : 0.9,
                  filter: reduceMotion ? "blur(0px)" : "blur(4px)",
                  transition: { duration: 0.14, ease: "easeOut" },
                }
              : {
                  opacity: 1,
                  scale: 1,
                  filter: "blur(0px)",
                  transition: { duration: 0.28, ease: EASE, delay: 0.07 },
                }
          }
          className={cn(
            "absolute top-1/2 left-1/2 flex w-max select-none -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 p-1",
            vertical ? "flex-col" : "flex-row",
          )}
        >
          <button
            type="button"
            {...dock.handleProps}
            {...tipProps("Drag to move")}
            aria-label="Move the toolbar: drag it, click to dock it to the next edge, or use the arrow keys"
            className={cn(
              "flex shrink-0 touch-none items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-zinc-200",
              vertical ? "h-6 w-9" : "h-9 w-6",
              dock.drag ? "cursor-grabbing" : "cursor-grab",
              FOCUS_RING,
            )}
          >
            <GripIcon
              className="size-4"
              style={vertical ? { rotate: "90deg" } : undefined}
            />
          </button>
          {tools}
          <button
            ref={closeRef}
            type="button"
            onClick={() => {
              focusAfterToggle.current = true;
              collapse(true);
            }}
            {...tipProps("Hide", shortcut)}
            aria-label={hideLabel}
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white",
              PRESS,
              FOCUS_RING,
            )}
          >
            <XIcon className="size-4" />
          </button>
        </motion.div>
        <motion.button
          ref={miniRef}
          type="button"
          inert={!collapsed}
          initial={false}
          animate={
            collapsed
              ? {
                  opacity: 1,
                  scale: 1,
                  filter: "blur(0px)",
                  transition: { duration: 0.24, ease: EASE, delay: 0.12 },
                }
              : {
                  opacity: 0,
                  scale: reduceMotion ? 1 : 0.6,
                  filter: reduceMotion ? "blur(0px)" : "blur(4px)",
                  transition: { duration: 0.1, ease: "easeOut" },
                }
          }
          onClick={() => {
            focusAfterToggle.current = true;
            collapse(false);
          }}
          {...tipProps("Show feedback", shortcut)}
          aria-label={showLabel}
          className={cn(
            "absolute inset-0 flex items-center justify-center rounded-full text-zinc-300 hover:text-white",
            !collapsed && "pointer-events-none",
            FOCUS_RING,
            "focus-visible:outline-offset-[-2px]",
          )}
        >
          <ThreadsIcon className="size-[18px]" />
        </motion.button>
      </div>
      <AnimatePresence>
        {collapsed && openCount ? (
          <motion.span
            key="mini-badge"
            aria-hidden="true"
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.5 }}
            animate={{
              opacity: 1,
              scale: 1,
              transition: { ...MORPH_SPRING, delay: 0.15 },
            }}
            exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.5, transition: { duration: 0.1 } }}
            className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-600 px-1 text-[10px] font-semibold text-white tabular-nums ring-2 ring-zinc-950"
          >
            {openCount}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );

  // The name of the hovered icon, on the inner side of the toolbar.
  const tipPlacement = (() => {
    const button = tip.element;
    // The list and the drawing hint already use that place.
    if (!button?.isConnected || panelOpen || mode === "draw") return null;
    // Layout offsets, not the live box: the toolbar may still be moving there.
    const x = collapsed
      ? (barRect.left + barRect.right) / 2
      : barRect.left + button.offsetLeft + button.offsetWidth / 2;
    const y = collapsed
      ? (barRect.top + barRect.bottom) / 2
      : barRect.top + button.offsetTop + button.offsetHeight / 2;
    if (vertical) {
      return edge === "left"
        ? { style: { left: barRect.right + 8, top: y, translate: "0 -50%" }, offset: { x: -4, y: 0 } }
        : { style: { right: window.innerWidth - barRect.left + 8, top: y, translate: "0 -50%" }, offset: { x: 4, y: 0 } };
    }
    // Close to a corner, the tip lines up with the screen instead of leaving it.
    const along =
      x < TIP_ROOM
        ? { left: 8 }
        : x > window.innerWidth - TIP_ROOM
          ? { right: 8 }
          : { left: x, translate: "-50% 0" };
    return edge === "bottom"
      ? { style: { ...along, bottom: window.innerHeight - barRect.top + 8 }, offset: { x: 0, y: 4 } }
      : { style: { ...along, top: barRect.bottom + 8 }, offset: { x: 0, y: -4 } };
  })();
  const tipBubble = (
    <AnimatePresence>
      {tip.element && tipPlacement ? (
        <div
          key="tip"
          {...uiProps}
          aria-hidden="true"
          className="pointer-events-none fixed"
          style={{ ...tipPlacement.style, zIndex: Z_TOP }}
        >
          <motion.span
            {...popIn(reduceMotion, tipPlacement.offset)}
            className="flex items-center gap-1.5 rounded-lg bg-zinc-900 px-2.5 py-1 text-[12px] font-medium whitespace-nowrap text-white shadow-[0_0_0_1px_rgb(255_255_255/0.09),0_8px_20px_-8px_rgb(0_0_0/0.5)]"
            style={UI_STYLE}
          >
            {tip.element.dataset.tip}
            {tip.element.dataset.tipKeys ? (
              <span className="text-zinc-400">{tip.element.dataset.tipKeys}</span>
            ) : null}
          </motion.span>
        </div>
      ) : null}
    </AnimatePresence>
  );

  // During a drag, the edge the toolbar will snap to lights up.
  const snapGuide = (
    <AnimatePresence>
      {dock.preview ? (
        <motion.div
          key={dock.preview.edge}
          {...uiProps}
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none fixed bg-violet-500/70"
          style={{
            zIndex: Z_TOP - 3,
            ...(isVertical(dock.preview.edge)
              ? { top: 0, bottom: 0, width: 3 }
              : { left: 0, right: 0, height: 3 }),
            [dock.preview.edge]: 0,
          }}
        />
      ) : null}
    </AnimatePresence>
  );

  const toastStack = props.notify ? null : (
    <div
      {...uiProps}
      role="status"
      className="pointer-events-none fixed top-4 left-1/2 flex min-h-px w-[min(420px,calc(100vw-32px))] -translate-x-1/2 flex-col items-center gap-2"
      style={{ ...UI_STYLE, zIndex: Z_TOP }}
    >
      <AnimatePresence>
        {builtInToasts.toasts.map((toast) => (
          <motion.p
            key={toast.id}
            {...popIn(reduceMotion, { x: 0, y: -8 })}
            className={cn(
              "flex max-w-[min(420px,calc(100vw-32px))] items-center gap-1 rounded-full py-1.5 pl-3.5 text-[13px] font-medium",
              toast.kind === "error" ? "pointer-events-auto pr-1.5" : "pr-3.5",
              SURFACE,
              toast.kind === "error" && "text-red-200",
            )}
          >
            {toast.text}
            {toast.kind === "error" ? (
              <button
                type="button"
                onClick={() => builtInToasts.dismiss(toast.id)}
                aria-label="Dismiss this message"
                title="Dismiss"
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white",
                  PRESS,
                  FOCUS_RING,
                )}
              >
                <XIcon className="size-3.5" />
              </button>
            ) : null}
          </motion.p>
        ))}
      </AnimatePresence>
    </div>
  );

  if (!prefs.ready) return null;

  return createPortal(
    <MotionConfig reducedMotion="user">
      <div data-ai-feedback="">
        {hoverBox}
        {layer}
        {snapGuide}
        {drawBar}
        {panel}
        {toolbar}
        {tipBubble}
        {toastStack}
      </div>
    </MotionConfig>,
    document.body,
  );
}
