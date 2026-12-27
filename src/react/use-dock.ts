import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { ToolbarEdge, ToolbarPosition } from "../types";

/** Gap between the toolbar and the edge of the screen. */
export const EDGE_MARGIN = 16;
const DRAG_THRESHOLD = 4;

export const DEFAULT_POSITION: ToolbarPosition = { edge: "bottom", offset: 0.5 };

const EDGES: ToolbarEdge[] = ["top", "bottom", "left", "right"];
const NEXT_EDGE: Record<ToolbarEdge, ToolbarEdge> = {
  bottom: "left",
  left: "top",
  top: "right",
  right: "bottom",
};

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the choice just won't survive a refresh.
  }
}

function isPosition(value: unknown): value is ToolbarPosition {
  if (!value || typeof value !== "object") return false;
  const { edge, offset } = value as ToolbarPosition;
  return (
    EDGES.includes(edge) &&
    typeof offset === "number" &&
    offset >= 0 &&
    offset <= 1
  );
}

export const isVertical = (edge: ToolbarEdge) =>
  edge === "left" || edge === "right";

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** The edge closest to a point on screen. */
function nearestEdge(x: number, y: number): ToolbarEdge {
  const distances: [ToolbarEdge, number][] = [
    ["top", y],
    ["bottom", window.innerHeight - y],
    ["left", x],
    ["right", window.innerWidth - x],
  ];
  return distances.sort((a, b) => a[1] - b[1])[0][0];
}

function toPosition(x: number, y: number): ToolbarPosition {
  const edge = nearestEdge(x, y);
  const offset = isVertical(edge)
    ? y / window.innerHeight
    : x / window.innerWidth;
  return { edge, offset: clamp(offset, 0, 1) };
}

export type Size = { width: number; height: number };
export type Box = { left: number; top: number };

/** Keep a box of `size` fully on screen, clear of the edges. */
export function keepOnScreen(box: Box, size: Size): Box {
  return {
    left: clamp(
      box.left,
      EDGE_MARGIN,
      window.innerWidth - EDGE_MARGIN - size.width,
    ),
    top: clamp(
      box.top,
      EDGE_MARGIN,
      window.innerHeight - EDGE_MARGIN - size.height,
    ),
  };
}

/** Top-left corner of a box of `size` docked at `position`, kept on screen. */
export function dockedBox(position: ToolbarPosition, size: Size): Box {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const alongX = clamp(
    position.offset * vw - size.width / 2,
    EDGE_MARGIN,
    vw - EDGE_MARGIN - size.width,
  );
  const alongY = clamp(
    position.offset * vh - size.height / 2,
    EDGE_MARGIN,
    vh - EDGE_MARGIN - size.height,
  );

  switch (position.edge) {
    case "top":
      return { left: alongX, top: EDGE_MARGIN };
    case "bottom":
      return { left: alongX, top: vh - EDGE_MARGIN - size.height };
    case "left":
      return { left: EDGE_MARGIN, top: alongY };
    case "right":
      return { left: vw - EDGE_MARGIN - size.width, top: alongY };
  }
}

/**
 * Persisted toolbar state: whether it is collapsed, and where it is docked.
 * Values load after mount (never during SSR) so hydration stays clean.
 */
export function useToolbarPrefs(storageKey: string) {
  const positionKey = `${storageKey}:position`;
  const collapsedKey = `${storageKey}:collapsed`;
  const [ready, setReady] = useState(false);
  const [position, setPositionState] = useState(DEFAULT_POSITION);
  const [collapsed, setCollapsedState] = useState(false);

  useEffect(() => {
    const stored = readJson<unknown>(positionKey);
    if (isPosition(stored)) setPositionState(stored);
    setCollapsedState(readJson<boolean>(collapsedKey) === true);
    setReady(true);
  }, [positionKey, collapsedKey]);

  const setPosition = useCallback(
    (next: ToolbarPosition) => {
      setPositionState(next);
      writeJson(positionKey, next);
    },
    [positionKey],
  );

  const setCollapsed = useCallback(
    (next: boolean) => {
      setCollapsedState(next);
      writeJson(collapsedKey, next);
    },
    [collapsedKey],
  );

  return { ready, position, setPosition, collapsed, setCollapsed };
}

/** Live size of an element. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      setSize((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  });

  return { ref, size };
}

/** Re-render on window resize so docked boxes stay on screen. */
export function useViewport() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const onResize = () => setTick((tick) => tick + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
}

/** How far a flick carries past the release point (Apple's deceleration projection). */
function project(velocity: number, decelerationRate = 0.995) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/**
 * Drag the toolbar by its handle. It stays under the pointer where it was
 * grabbed and takes the shape of the closest edge as it moves; on release a
 * flick is projected forward and the toolbar snaps to the edge it was thrown
 * at. A plain click docks it to the next edge; arrow keys pick an edge.
 */
export function useDockDrag(options: {
  position: ToolbarPosition;
  onDrop: (position: ToolbarPosition) => void;
}) {
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{
    x: number;
    y: number;
    id: number;
    /** Where in the toolbar it was grabbed, as fractions of its size. */
    grab: { x: number; y: number };
    vertical: boolean;
  } | null>(null);
  const history = useRef<{ x: number; y: number; t: number }[]>([]);
  const moved = useRef(false);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const surface = event.currentTarget.closest("[data-ai-feedback-ui]");
    const rect = surface?.getBoundingClientRect();
    start.current = {
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
      grab: rect
        ? {
            x: (event.clientX - rect.left) / (rect.width || 1),
            y: (event.clientY - rect.top) / (rect.height || 1),
          }
        : { x: 0.5, y: 0.5 },
      vertical: isVertical(options.position.edge),
    };
    history.current = [
      { x: event.clientX, y: event.clientY, t: performance.now() },
    ];
    moved.current = false;
  };

  // The release can go missing (button let go outside the window, over an
  // iframe, after an app switch). Dock where the pointer was last seen, so the
  // toolbar never stays stuck mid-drag.
  const settle = () => {
    if (!start.current) return;
    start.current = null;
    const last = history.current.at(-1);
    if (moved.current && last) options.onDrop(toPosition(last.x, last.y));
    setDrag(null);
  };
  const settleRef = useRef(settle);
  useLayoutEffect(() => {
    settleRef.current = settle;
  });

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerId === start.current?.id && event.buttons === 0) {
        settleRef.current();
      }
    };
    const onBlur = () => settleRef.current();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("blur", onBlur);
    };
  }, [dragging]);

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const origin = start.current;
    if (!origin || origin.id !== event.pointerId) return;
    if (event.buttons === 0) {
      settle();
      return;
    }
    if (
      !moved.current &&
      Math.hypot(event.clientX - origin.x, event.clientY - origin.y) <
        DRAG_THRESHOLD
    ) {
      return;
    }
    moved.current = true;
    history.current = [
      ...history.current.slice(-4),
      { x: event.clientX, y: event.clientY, t: performance.now() },
    ];
    setDrag({ x: event.clientX, y: event.clientY });
  };

  const releasePoint = (event: ReactPointerEvent<HTMLElement>) => {
    const now = performance.now();
    const recent = history.current.filter((point) => now - point.t < 100);
    const first = recent[0];
    if (!first || now - first.t < 8) {
      return { x: event.clientX, y: event.clientY };
    }
    const seconds = (now - first.t) / 1000;
    const vx = (event.clientX - first.x) / seconds;
    const vy = (event.clientY - first.y) / seconds;
    return {
      x: clamp(event.clientX + project(vx), 0, window.innerWidth),
      y: clamp(event.clientY + project(vy), 0, window.innerHeight),
    };
  };

  const finish = (event: ReactPointerEvent<HTMLElement>, commit: boolean) => {
    const origin = start.current;
    if (!origin || origin.id !== event.pointerId) return;
    start.current = null;
    if (moved.current && commit) {
      const point = releasePoint(event);
      options.onDrop(toPosition(point.x, point.y));
    } else if (commit) {
      // A plain click is the single-pointer path: dock to the next edge, clockwise.
      options.onDrop({
        edge: NEXT_EDGE[options.position.edge],
        offset: 0.5,
      });
    }
    setDrag(null);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const edge = (
      {
        ArrowUp: "top",
        ArrowDown: "bottom",
        ArrowLeft: "left",
        ArrowRight: "right",
      } as const
    )[event.key as "ArrowUp"];
    if (!edge) return;
    event.preventDefault();
    options.onDrop({ edge, offset: 0.5 });
  };

  /** Where the toolbar should be during the drag, as a docked preview. */
  const preview = drag ? toPosition(drag.x, drag.y) : null;

  // The handle sits at the start of the toolbar's main axis, so when the
  // toolbar turns (horizontal <-> vertical) the grab point turns with it.
  const origin = start.current;
  const grab = !origin
    ? { x: 0.5, y: 0.5 }
    : preview && isVertical(preview.edge) !== origin.vertical
      ? { x: origin.grab.y, y: origin.grab.x }
      : origin.grab;

  return {
    drag,
    preview,
    grab,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: ReactPointerEvent<HTMLElement>) =>
        finish(event, true),
      onPointerCancel: (event: ReactPointerEvent<HTMLElement>) =>
        finish(event, false),
      // After a normal release this is a no-op: the drag is already over.
      onLostPointerCapture: settle,
      onKeyDown,
    },
  };
}
