import {
  AnimatePresence,
  motion,
  type TargetAndTransition,
  useReducedMotion,
} from "motion/react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { FeedbackPoint } from "../types";
import { UI_ATTRIBUTE, type Point } from "./geometry";
import { AgentIcon } from "./icons";

export const Z_TOP = 2147483000;
export const Z_LAYER = Z_TOP - 1;
export const Z_CAPTURE = Z_TOP - 2;
export const STROKE_COLOR = "#ef4444";
export const CARD_WIDTH = 300;
export const UI_STYLE: CSSProperties = {
  fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
  letterSpacing: "normal",
  textTransform: "none",
  lineHeight: 1.5,
};

// Motion: one easing and a few shared presets so every surface moves alike.
export const EASE = [0.2, 0, 0, 1] as const;
export const ICON_SPRING = { type: "spring", duration: 0.3, bounce: 0 } as const;
export const PILL_SPRING = {
  type: "spring",
  duration: 0.4,
  bounce: 0,
} as const;
/** Position and size of the toolbar: critically damped, Apple's "move" spring. */
export const MORPH_SPRING = {
  type: "spring",
  duration: 0.4,
  bounce: 0,
} as const;
/** Popovers and cards arriving. */
export const SURFACE_SPRING = {
  type: "spring",
  duration: 0.35,
  bounce: 0,
} as const;

// Shared class names for buttons and floating surfaces.
export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400";
export const PRESS =
  "transition-[scale,background-color,color,opacity] duration-150 ease-[cubic-bezier(0.2,0,0,1)] enabled:active:scale-[0.96] motion-reduce:enabled:active:scale-100";
/**
 * Dark material: mostly opaque so text keeps its contrast over any page,
 * blurred behind, a hairline edge with light catching the top, layered shadow.
 * Solid when the user asks for less transparency.
 */
export const SURFACE =
  "border border-transparent bg-zinc-900/90 text-white backdrop-blur-2xl backdrop-saturate-150 shadow-[0_0_0_1px_rgb(255_255_255/0.09),inset_0_1px_0_0_rgb(255_255_255/0.07),0_16px_40px_-12px_rgb(0_0_0/0.55),0_4px_12px_-4px_rgb(0_0_0/0.35)] [@media(prefers-reduced-transparency:reduce)]:bg-zinc-900 [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none";
export const FIELD =
  "w-full rounded-lg bg-zinc-950 px-2.5 py-2 text-[13px] leading-relaxed text-white outline-hidden ring-1 ring-white/10 transition-[box-shadow] duration-150 placeholder:text-zinc-400 focus:ring-2 focus:ring-violet-500";

export const uiProps = { [UI_ATTRIBUTE]: "" };

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type Presence = {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
};

/** Enter with a short rise and blur, leave faster. Opacity only when the user asks for less motion. */
export function popIn(
  reduce: boolean | null,
  offset: Point = { x: 0, y: 8 },
): Presence {
  if (reduce) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.2 } },
      exit: { opacity: 0, transition: { duration: 0.15 } },
    };
  }

  return {
    initial: {
      opacity: 0,
      x: offset.x,
      y: offset.y,
      scale: 0.98,
      filter: "blur(4px)",
    },
    animate: {
      opacity: 1,
      x: 0,
      y: 0,
      scale: 1,
      filter: "blur(0px)",
      transition: { duration: 0.3, ease: EASE },
    },
    exit: {
      opacity: 0,
      x: offset.x / 2,
      y: offset.y / 2,
      scale: 0.98,
      filter: "blur(4px)",
      transition: { duration: 0.15, ease: "easeOut" },
    },
  };
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Cross-fades two icons with a small scale and blur. */
export function SwapIcon({ id, children }: { id: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const hidden = reduce
    ? { opacity: 0 }
    : { opacity: 0, scale: 0.25, filter: "blur(4px)" };

  return (
    <AnimatePresence initial={false} mode="popLayout">
      <motion.span
        key={id}
        className="flex items-center justify-center"
        initial={hidden}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={hidden}
        transition={ICON_SPRING}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

/** Marks a control whose name shows in a tip, with its shortcut if it has one. */
export const tipProps = (text: string, keys?: string | null) => ({
  "data-tip": text,
  "data-tip-keys": keys ?? undefined,
});

const TIP_DELAY = 250;

/**
 * Names the icon under the mouse, or the one reached with the keyboard. The
 * first tip waits a moment, then the next ones follow the pointer at once.
 */
export function useTip() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const target = useRef<HTMLElement | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const aim = (next: HTMLElement | null, delay: number) => {
    if (next === target.current) return;
    target.current = next;
    window.clearTimeout(timer.current);
    if (!next || delay === 0) setElement(next);
    else timer.current = window.setTimeout(() => setElement(next), delay);
  };
  const find = (from: EventTarget) =>
    (from as Element).closest<HTMLElement>("[data-tip]");
  /** Hides the tip until the pointer reaches another control. */
  const hide = () => {
    window.clearTimeout(timer.current);
    setElement(null);
  };

  return {
    element,
    hide,
    areaProps: {
      onPointerOver: (event: PointerEvent) => {
        // A finger has no hover: its tip would stay after the tap.
        if (event.pointerType !== "mouse" || event.buttons) return;
        aim(find(event.target), element ? 0 : TIP_DELAY);
      },
      onPointerLeave: () => aim(null, 0),
      onPointerDown: hide,
      onKeyDown: hide,
      onFocus: (event: FocusEvent) => {
        if (event.target.matches(":focus-visible")) aim(find(event.target), 0);
      },
      onBlur: () => aim(null, 0),
    },
  };
}

export function ToolbarButton(props: {
  label: string;
  /** Its shortcut, shown after the name on hover. */
  keys?: string | null;
  icon: ReactNode;
  onClick: () => void;
  active?: boolean;
  /** Shared id so the white background slides between buttons. */
  pill?: string;
  iconOnly?: boolean;
  badge?: ReactNode;
  ariaLabel?: string;
  ariaPressed?: boolean;
  ariaExpanded?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      {...(props.iconOnly
        ? tipProps(props.label, props.keys)
        : {
            title: props.keys ? `${props.label} (${props.keys})` : props.label,
          })}
      aria-label={props.ariaLabel ?? props.label}
      aria-pressed={props.ariaPressed}
      aria-expanded={props.ariaExpanded}
      className={cn(
        "relative flex h-9 shrink-0 items-center justify-center rounded-full text-[13px] font-medium",
        PRESS,
        FOCUS_RING,
        props.iconOnly ? "w-9" : "px-3",
        props.active
          ? "text-zinc-950"
          : "text-zinc-300 hover:bg-white/10 hover:text-white",
      )}
    >
      {props.active && props.pill ? (
        <motion.span
          layoutId={props.pill}
          className="absolute inset-0 rounded-full bg-white"
          transition={PILL_SPRING}
        />
      ) : null}
      <span className="relative flex items-center gap-1.5">
        {props.icon}
        {props.iconOnly ? null : (
          <span className="hidden sm:inline">{props.label}</span>
        )}
        {props.badge}
      </span>
    </button>
  );
}

/** A face, an initial or the agent's robot. A violet ring marks an admin. */
export function Avatar(props: {
  name: string;
  image: string | null;
  isAdmin?: boolean;
  isAgent?: boolean;
}) {
  const ring = "outline-2 outline-offset-2 outline-violet-500";

  if (props.image && !props.isAgent) {
    return (
      <img
        src={props.image}
        alt=""
        className={cn(
          "size-6 shrink-0 rounded-full",
          props.isAdmin ? ring : "outline -outline-offset-1 outline-white/10",
        )}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white",
        props.isAgent ? "bg-violet-600" : "bg-zinc-700",
        props.isAdmin && ring,
      )}
    >
      {props.isAgent ? (
        <AgentIcon className="size-3.5" />
      ) : (
        props.name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

export function Strokes(props: {
  strokes: FeedbackPoint[][];
  base: Point;
  toLocal: (point: Point) => Point;
  muted?: boolean;
  title?: string;
  /** Trace the lines in when they first appear (saved drawings only). */
  drawIn?: boolean;
  onClick?: () => void;
}) {
  const reduce = useReducedMotion();
  const points = props.strokes.flat();
  if (points.length === 0) return null;

  const pad = 4;
  const minX = Math.min(...points.map(([x]) => x)) - pad;
  const minY = Math.min(...points.map(([, y]) => y)) - pad;
  const maxX = Math.max(...points.map(([x]) => x)) + pad;
  const maxY = Math.max(...points.map(([, y]) => y)) + pad;
  const origin = props.toLocal({
    x: props.base.x + minX,
    y: props.base.y + minY,
  });
  const trace = props.drawIn && !reduce;

  return (
    // A plain svg: motion 12 keeps the first left and top of a motion.svg, so a
    // line drawn to the left or up showed away from the pointer.
    <svg
      width={maxX - minX}
      height={maxY - minY}
      style={{
        position: "absolute",
        left: origin.x,
        top: origin.y,
        overflow: "visible",
        pointerEvents: "none",
      }}
    >
      {props.title ? <title>{props.title}</title> : null}
      <motion.g
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.2 } }}
        exit={{ opacity: 0, transition: { duration: 0.15 } }}
      >
        {props.strokes.map((stroke, index) => {
          const d = stroke
            .map(
              ([x, y], pointIndex) =>
                `${pointIndex === 0 ? "M" : "L"}${x - minX} ${y - minY}`,
            )
            .concat(
              stroke.length === 1
                ? [`L${stroke[0][0] - minX} ${stroke[0][1] - minY}`]
                : [],
            )
            .join(" ");
          return (
            <g key={index}>
              <motion.path
                d={d}
                fill="none"
                stroke={STROKE_COLOR}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={props.muted ? 0.35 : 0.9}
                initial={trace && stroke.length > 1 ? { pathLength: 0 } : false}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.5, ease: EASE, delay: index * 0.08 }}
              />
              {props.onClick ? (
                // Wide invisible line so the drawing is easy to click.
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={16}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  onClick={props.onClick}
                  style={{ pointerEvents: "stroke", cursor: "pointer" }}
                />
              ) : null}
            </g>
          );
        })}
      </motion.g>
    </svg>
  );
}

/** Highlight that glides from one hovered element to the next. */
export function HoverBox({ rect }: { rect: DOMRect }) {
  const reduce = useReducedMotion();
  const box = {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
  };

  return (
    <motion.div
      {...uiProps}
      initial={{ ...box, opacity: 0 }}
      animate={{ ...box, opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      transition={{ duration: reduce ? 0 : 0.12, ease: EASE }}
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        zIndex: Z_CAPTURE,
        pointerEvents: "none",
        outline: "2px solid #8b5cf6",
        background: "rgba(139, 92, 246, 0.08)",
        borderRadius: 6,
      }}
    />
  );
}

/** Height kept free for a card, so it never opens off the bottom of the screen. */
const CARD_ROOM = 280;
const CARD_GAP = 12;
const PIN_RADIUS = 14;
/** Keeps cards clear of a toolbar docked at the bottom. */
const BOTTOM_ROOM = 76;

/** A rectangle in page coordinates. */
export type Area = { left: number; top: number; right: number; bottom: number };

/** The area a feedback covers on the page: its drawing, plus its pin when it has one. */
export function feedbackArea(
  base: Point,
  strokes: FeedbackPoint[][],
  withPin: boolean,
): Area {
  const points = strokes.flat();
  const xs = points.map(([x]) => base.x + x);
  const ys = points.map(([, y]) => base.y + y);
  if (withPin) {
    xs.push(base.x - PIN_RADIUS, base.x + PIN_RADIUS);
    ys.push(base.y - PIN_RADIUS, base.y + PIN_RADIUS);
  }
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** Whether a page position is comfortably on screen. */
export const isInView = (pageY: number) =>
  pageY >= window.scrollY + 24 &&
  pageY <= window.scrollY + window.innerHeight - BOTTOM_ROOM;

/** Where the page scrolls to when a feedback off screen is opened. */
export const scrollTopFor = (pageY: number) =>
  Math.max(0, pageY - window.innerHeight / 3);

/** `above`: the card grows up from `y` instead of down. */
export type CardPlacement = { x: number; y: number; above: boolean };

/**
 * Puts a card beside an area, never on top of it: to the right, else to the
 * left, else under or over it on narrow screens. `scrollTop` is where the page
 * is, or where it is about to be.
 */
export function placeCard(area: Area, scrollTop: number): CardPlacement {
  const view = {
    left: window.scrollX + CARD_GAP,
    right: window.scrollX + window.innerWidth - CARD_GAP,
    top: scrollTop + CARD_GAP,
    bottom: scrollTop + window.innerHeight - BOTTOM_ROOM,
  };
  const right = area.right + CARD_GAP;
  const left = area.left - CARD_GAP - CARD_WIDTH;
  const fitsRight = right + CARD_WIDTH <= view.right;

  if (fitsRight || left >= view.left) {
    const above = area.top > view.bottom - CARD_ROOM;
    return {
      x: fitsRight ? right : left,
      y: above
        ? Math.min(area.bottom, view.bottom)
        : Math.max(area.top, view.top),
      above,
    };
  }

  const x = Math.max(
    view.left,
    Math.min(area.left, view.right - CARD_WIDTH),
  );
  const fitsUnder = area.bottom + CARD_GAP <= view.bottom - CARD_ROOM;
  const fitsOver = area.top - CARD_GAP - CARD_ROOM >= view.top;
  if (!fitsUnder && fitsOver) {
    return { x, y: area.top - CARD_GAP, above: true };
  }
  return {
    x,
    y: Math.min(area.bottom + CARD_GAP, view.bottom - CARD_ROOM),
    above: false,
  };
}

/**
 * Chooses a card's place when it opens (`key` names what it is open on, null
 * when closed), then keeps it while the page scrolls or its text changes. The place is stored relative to `base`, so the
 * card still follows its element when the layout moves.
 */
export function useCardPlacement(key: string | null) {
  const kept = useRef<{ key: string; place: CardPlacement } | null>(null);
  if (key === null) kept.current = null;

  return (
    base: Point,
    origin: Point,
    choose: () => CardPlacement,
  ): CSSProperties => {
    const fullKey = `${key}:${window.innerWidth}`;
    if (kept.current?.key !== fullKey) {
      const place = choose();
      kept.current = {
        key: fullKey,
        place: { ...place, x: place.x - base.x, y: place.y - base.y },
      };
    }
    const { x, y, above } = kept.current.place;
    return {
      left: base.x + x - origin.x,
      top: base.y + y - origin.y,
      translate: above ? "0 -100%" : undefined,
      transformOrigin: above ? "bottom left" : "top left",
    };
  };
}

/** Focus a field as it appears, without the browser scrolling the page to it. */
export const focusInPlace = (field: HTMLElement | null) =>
  field?.focus({ preventScroll: true });
