// With the built site running on port 5393:
// dev-browser --headless --browser feedback-test < scripts/check-visibility.mjs
const page = await browser.newPage();
await page.setViewportSize({ width: 1440, height: 960 });
await page.goto("http://localhost:5393/");

const ui = page.locator("[data-ai-feedback]");
const pin = ui.locator('button[aria-label^="Feedback #1 by"]');
const drawing = ui.locator("svg:has(> title)");
const thread = ui.locator('section[aria-label="Feedback #1"]');
await thread.waitFor();

async function checkTarget(shown) {
  const state = shown ? "visible" : "detached";
  // A same-size panel switch must update before the periodic layout check.
  await Promise.all([pin, drawing, thread].map((item) =>
    item.waitFor({ state, timeout: 1000 }),
  ));
}

await checkTarget(true);
const title = page.locator("#hero-word");
for (const style of ["opacity:0", "visibility:hidden", "display:none"]) {
  await title.evaluate((el, css) => el.parentElement.style.cssText = css, style);
  await checkTarget(false);
  await title.evaluate((el) => el.parentElement.style.cssText = "");
  await checkTarget(true);
}

// Unmount the target without resizing the page, then remount it in a different spot.
await title.evaluate((el) => {
  const placeholder = el.cloneNode(true);
  placeholder.id = "other-panel";
  el.replaceWith(placeholder);
});
await checkTarget(false);
await ui.getByRole("button", { name: /Feedback list/ }).click();
const row = ui.getByRole("button", { name: /Element not visible/ });
await row.waitFor();
if (!(await row.isDisabled())) throw Error("A hidden element still accepts jumps");
await page.locator("#other-panel").evaluate((el) => {
  el.style.transform = "translateX(30px)";
  el.id = "hero-word";
});
await pin.waitFor();
await ui.getByRole("button", { name: "Close the feedback list" }).click();
await page.waitForTimeout(400);
const targetBox = await title.boundingBox();
const pinBox = await pin.boundingBox();
// The demo deliberately anchors its pin at 110% of the word width.
if (Math.abs(pinBox.x + pinBox.width / 2 - targetBox.x - 1.1 * targetBox.width) > 2) {
  throw Error("Pin did not follow the remounted target");
}
console.log("Passed: hidden ancestors, removed target, thread, drawing, list and remount.");
