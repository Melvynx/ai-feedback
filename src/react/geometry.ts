import { useEffect, useState } from "react";
import { readDevice, safeSearch } from "../context";
import type { CreateFeedbackInput, FeedbackAnchor } from "../types";

export type Point = { x: number; y: number };

/** Every element the toolbar renders carries this attribute, so clicks ignore it. */
export const UI_ATTRIBUTE = "data-ai-feedback-ui";

function isToolbarUi(element: Element) {
  return Boolean(element.closest(`[${UI_ATTRIBUTE}]`));
}

const MEDIA_TAGS = new Set([
  "IMG",
  "SVG",
  "VIDEO",
  "CANVAS",
  "IFRAME",
  "PICTURE",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "BUTTON",
]);

function hasOwnText(element: Element) {
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
  );
}

function isRendered(element: Element, rect = element.getBoundingClientRect()) {
  if (!rect.width || !rect.height) return false;
  if (element.checkVisibility) {
    return element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }
  if (getComputedStyle(element).visibility !== "visible") return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.opacity === "0" || style.contentVisibility === "hidden") return false;
  }
  return true;
}

/** An element with nothing of its own to show: no children, no text, not media. */
function isEmpty(element: Element) {
  return (
    element.children.length === 0 &&
    !MEDIA_TAGS.has(element.tagName.toUpperCase()) &&
    !hasOwnText(element)
  );
}

/** A large empty layer: a background, a gradient wash. Pointing at it means pointing at what is under it. */
function isEmptyLayer(element: Element) {
  if (!isEmpty(element)) return false;
  const rect = element.getBoundingClientRect();
  return rect.width * rect.height > window.innerWidth * window.innerHeight * 0.15;
}

function contains(rect: DOMRect, x: number, y: number) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * The deepest rendered descendant under the point. The browser's hit test
 * skips `pointer-events: none` elements (icon labels, decorative text) and
 * stops on empty overlays (a link covering a whole card), so walk down from
 * its answer to what the reviewer actually points at.
 */
function deepestAt(element: Element, x: number, y: number): Element {
  if (element.tagName.toUpperCase() === "SVG") return element;
  const children = Array.from(element.children).filter(
    (child) =>
      !isToolbarUi(child) &&
      isRendered(child) &&
      contains(child.getBoundingClientRect(), x, y),
  );
  // Later siblings paint on top, so look at them first; an empty overlay
  // only wins when there is nothing else under the point.
  children.reverse();
  const target = children.find((child) => !isEmpty(child)) ?? children[0];
  if (!target || isEmptyLayer(target)) return element;
  return deepestAt(target, x, y);
}

export function elementAt(clientX: number, clientY: number) {
  const hit = document
    .elementsFromPoint(clientX, clientY)
    .find((candidate) => !isToolbarUi(candidate) && !isEmptyLayer(candidate));
  if (!hit || hit === document.documentElement || hit === document.body) {
    return hit ?? null;
  }
  // An empty overlay (a link layer over a card) gives way to the content under it.
  const start = isEmpty(hit) && hit.parentElement ? hit.parentElement : hit;
  const element = deepestAt(start, clientX, clientY);
  // Anchor icons on the whole <svg>, not on one of its paths.
  return element.closest("svg") ?? element;
}

function isStableId(id: string) {
  return Boolean(id) && !id.includes(":") && !id.startsWith("radix-");
}

function getSelector(element: Element) {
  const parts: string[] = [];
  let node: Element | null = element;

  while (node && node !== document.body && node !== document.documentElement) {
    if (isStableId(node.id)) {
      const idSelector = `#${CSS.escape(node.id)}`;
      if (document.querySelectorAll(idSelector).length === 1) {
        parts.unshift(idSelector);
        return parts.join(" > ");
      }
    }

    const parent: Element | null = node.parentElement;
    if (!parent) break;

    const tag = node.tagName.toLowerCase();
    const sameTag = Array.from(parent.children).filter(
      (child) => child.tagName === node?.tagName,
    );
    parts.unshift(
      sameTag.length > 1
        ? `${tag}:nth-of-type(${sameTag.indexOf(node) + 1})`
        : tag,
    );
    node = parent;
  }

  return parts.length ? `body > ${parts.join(" > ")}` : null;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

function createAnchor(clientX: number, clientY: number): FeedbackAnchor {
  const x = clientX + window.scrollX;
  const y = clientY + window.scrollY;
  const element = elementAt(clientX, clientY);
  const selector = element ? getSelector(element) : null;

  if (!element || !selector) {
    return { selector: null, ratioX: 0, ratioY: 0, x, y };
  }

  const rect = element.getBoundingClientRect();
  return {
    selector,
    ratioX: clamp01((clientX - rect.left) / (rect.width || 1)),
    ratioY: clamp01((clientY - rect.top) / (rect.height || 1)),
    x,
    y,
  };
}

/** What the element shows, for whoever fixes it. Never what someone typed in a field. */
function textOf(element: Element) {
  const text =
    (element instanceof HTMLElement && element.innerText) ||
    element.getAttribute("aria-label") ||
    element.getAttribute("alt") ||
    element.getAttribute("placeholder") ||
    "";
  return text.replace(/\s+/g, " ").trim().slice(0, 160);
}

export type Pointed = Pick<
  CreateFeedbackInput,
  "anchor" | "viewportWidth" | "viewportHeight" | "context"
>;

/**
 * Where the reviewer points and what they see right then. Read before they
 * write: the keyboard, a turned phone or a resized window would change it.
 */
export function pointAt(clientX: number, clientY: number): Pointed {
  const element = elementAt(clientX, clientY);
  const rect = element?.getBoundingClientRect();
  const matches = (query: string) => window.matchMedia(query).matches;
  const round = Math.round;

  return {
    anchor: createAnchor(clientX, clientY),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    context: {
      ...readDevice(navigator.userAgent, navigator.maxTouchPoints),
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      pixelRatio: round(window.devicePixelRatio * 100) / 100,
      touch: matches("(pointer: coarse)"),
      zoom: round((window.visualViewport?.scale ?? 1) * 100) / 100,
      textSize:
        parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
      scrollY: round(window.scrollY),
      colorScheme: matches("(prefers-color-scheme: dark)") ? "dark" : "light",
      reducedMotion: matches("(prefers-reduced-motion: reduce)"),
      language: navigator.language,
      search: safeSearch(window.location.search),
      element:
        element && rect
          ? {
              tag: element.tagName.toLowerCase(),
              text: textOf(element),
              left: round(rect.left),
              top: round(rect.top),
              width: round(rect.width),
              height: round(rect.height),
            }
          : null,
    },
  };
}

/** Only page-level notes use absolute coordinates. An element can return when a tab reopens. */
export function resolveAnchor(anchor: FeedbackAnchor): Point | null {
  if (anchor.selector == null) return { x: anchor.x, y: anchor.y };

  let element: Element | null;
  try {
    element = document.querySelector(anchor.selector);
  } catch {
    return null;
  }
  if (!element || isToolbarUi(element)) return null;

  const rect = element.getBoundingClientRect();
  if (!isRendered(element, rect)) return null;
  return {
    x: rect.left + window.scrollX + anchor.ratioX * rect.width,
    y: rect.top + window.scrollY + anchor.ratioY * rect.height,
  };
}

/** Re-render when the page layout moves so pins follow their elements. */
export function useLayoutTick(active: boolean) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const bump = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setTick((tick) => tick + 1);
      });
    };
    // Window scroll keeps page coordinates; inner scroll areas do not.
    const onScroll = (event: Event) => {
      if (event.target !== document) bump();
    };

    const observer = new ResizeObserver(bump);
    observer.observe(document.body);
    // Switching a tab or closing a popover often leaves the body the same size.
    // Ignore our own portal, including the animations of pins entering and leaving.
    const changes = new MutationObserver((records) => {
      if (records.some(({ target }) =>
        target instanceof Element && !target.closest("[data-ai-feedback]"),
      )) bump();
    });
    changes.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    window.addEventListener("resize", bump);
    document.addEventListener("scroll", onScroll, true);
    const interval = window.setInterval(bump, 1500);
    bump();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", bump);
      document.removeEventListener("scroll", onScroll, true);
      window.clearInterval(interval);
    };
  }, [active]);
}

export function normalizePath(pathname: string) {
  return pathname.replace(/\/+$/, "") || "/";
}
