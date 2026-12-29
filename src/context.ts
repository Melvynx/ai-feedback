import type { FeedbackContext, FeedbackLayout } from "./types";

/** Which layout a page this wide gets, with the usual breakpoints (768 and 1024 px). */
export function layoutOf(width: number): FeedbackLayout {
  if (width < 768) return "phone";
  return width < 1024 ? "tablet" : "computer";
}

const PRIVATE_PARAM =
  /auth|code|coupon|email|hash|jwt|key|mail|pass|phone|secret|session|sig|token/i;

/**
 * The query string, since `?video=2` can change the whole page. Values that
 * look personal or secret are hidden: notes are read by other people and agents.
 */
export function safeSearch(search: string) {
  const params = [...new URLSearchParams(search)].map(([name, value]) => {
    const hidden =
      PRIVATE_PARAM.test(name) || value.includes("@") || value.length > 40;
    return `${name}=${hidden ? "***" : value}`;
  });
  return params.length ? `?${params.join("&")}`.slice(0, 500) : "";
}

const BROWSERS: [name: string, version: RegExp][] = [
  ["Edge", /Edg(?:A|iOS)?\/(\d+)/],
  ["Opera", /OPR\/(\d+)/],
  ["Samsung Internet", /SamsungBrowser\/(\d+)/],
  ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/],
  ["Chrome", /(?:Chrome|CriOS)\/(\d+)/],
  ["Safari", /Version\/(\d+(?:\.\d+)?).*Safari/],
];

/** Browser, system and kind of device. An iPad says it is a Mac, but no Mac has a touch screen. */
export function readDevice(
  userAgent: string,
  touchPoints: number,
): Pick<FeedbackContext, "device" | "browser" | "os"> {
  const found = BROWSERS.find(([, version]) => version.test(userAgent));
  const browser = found
    ? `${found[0]} ${found[1].exec(userAgent)?.[1]}`
    : "Unknown browser";
  const iPad =
    /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  if (iPad) return { device: "tablet", browser, os: "iPadOS" };

  const iOS = /iPhone OS (\d+)_(\d+)/.exec(userAgent);
  if (iOS) return { device: "phone", browser, os: `iOS ${iOS[1]}.${iOS[2]}` };
  if (/Android/.test(userAgent)) {
    const device = /Mobile/.test(userAgent) ? "phone" : "tablet";
    return { device, browser, os: "Android" };
  }
  const os = /Mac OS X/.test(userAgent)
    ? "macOS"
    : /Windows/.test(userAgent)
      ? "Windows"
      : /CrOS/.test(userAgent)
        ? "ChromeOS"
        : /Linux/.test(userAgent)
          ? "Linux"
          : "Unknown system";
  return { device: "computer", browser, os };
}
