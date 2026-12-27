# AI Feedback

A feedback toolbar you drop into any React app. Reviewers click **Comment** or **Draw** right on the page; each note is pinned to the element under it and follows it when the layout moves. Admins see everyone's notes, answer in a thread and mark them resolved.

**[Try it live](https://ai-feedback.melvynx.dev)**: the demo page is itself open to comments, with a tutorial and the docs.

![Toolbar docked at the bottom](docs/toolbar-bottom.png)

- **Comment and draw** on any element. Pins follow their element through layout changes.
- **Threads**: the author and admins reply under each note; admins resolve and reopen.
- **Move it anywhere**: drag the handle and the toolbar snaps to the top, bottom, left or right edge. Click the handle to jump to the next edge, or use the arrow keys. The position is remembered.
- **Hide it, it stays hidden**: closing morphs the toolbar into a small round button, still there after a refresh. `⌥⇧F` (Alt+Shift+F) hides and shows it.
- **Resolved notes fold away**: the list shows what is open first, and resolved pins leave the page until you open them.
- **Bring your own storage** through an adapter. A Convex adapter ships with the package.
- Works with or without Tailwind: the CSS ships compiled and scoped to the toolbar.

| Docked left, with the list open | A note and its thread |
| --- | --- |
| ![](docs/toolbar-left-panel.png) | ![](docs/feedback-card.png) |

## Install

```bash
npm install @melvynx/ai-feedback motion
```

Peer dependencies: `react` 18.2+, `react-dom`, `motion` 11+, and `convex` 1.17+ if you use the Convex adapter.

## Quick start with Convex

### 1. Add the table

```ts
// convex/schema.ts
import { defineSchema } from "convex/server";
import { feedbackTable } from "@melvynx/ai-feedback/convex/server";

export default defineSchema({
  aiFeedback: feedbackTable,
  // ...your tables
});
```

### 2. Export the functions

Tell the package who is signed in and who is an admin. Everything else (permissions, validation, rate limit) is handled.

```ts
// convex/aiFeedback.ts
import { feedbackFunctions } from "@melvynx/ai-feedback/convex/server";

export const { viewer, list, listAll, create, reply, setStatus, remove } =
  feedbackFunctions({
    getViewer: async (ctx) => {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) return null;
      return {
        id: identity.subject,
        name: identity.name ?? "Anonymous",
        email: identity.email ?? "",
        image: identity.pictureUrl ?? null,
        isAdmin: identity.email === "you@example.com",
      };
    },
  });
```

Options: `table` (if you registered the table under another name) and `maxPerHour` (notes and replies per person per hour, default 120). `listAll` is an admin-only query for your own dashboard.

### 3. Render the toolbar

```tsx
"use client";

import "@melvynx/ai-feedback/styles.css";
import { FeedbackToolbar } from "@melvynx/ai-feedback";
import { createConvexAdapter } from "@melvynx/ai-feedback/convex";
import { useConvex } from "convex/react";
import { useMemo } from "react";
import { api } from "../convex/_generated/api";

export function Feedback({ pathname }: { pathname: string }) {
  const convex = useConvex();
  const adapter = useMemo(
    () => createConvexAdapter({ client: convex, api: api.aiFeedback }),
    [convex],
  );

  return <FeedbackToolbar adapter={adapter} path={pathname} />;
}
```

With Convex the list is live: a new note or reply shows up for everyone at once.

## Props

| Prop | Default | |
| --- | --- | --- |
| `adapter` | required | Where feedback is read and written. |
| `path` | `location.pathname` | The page the notes belong to. Pass your router's pathname so client-side navigation updates it. |
| `onSignIn` | none | Shown as a "Sign in" button to signed-out visitors. |
| `signInLabel` | `"Sign in to comment"` | Its label. |
| `shareLink` | none | `(path) => url`. Adds a "copy link" button to the list. |
| `focusId` | none | Opens this note on load, e.g. from an `?feedbackId=` link. |
| `notify` | built-in toasts | `{ success, error }` to use your own toasts (sonner, etc.). |
| `storageKey` | `"ai-feedback"` | Prefix of the localStorage keys for position and hidden state. |
| `hotkey` | `"alt+shift+f"` | Shortcut that hides and shows the toolbar. `false` turns it off. |
| `pollInterval` | `30000` | How often to refresh when the adapter has no `subscribe`. |

Render the toolbar only for the people who should see it (admins, reviewers with a link, local dev): it does not decide that for you.

## Write your own adapter

Any backend works. Implement `FeedbackAdapter`:

```ts
import type { FeedbackAdapter } from "@melvynx/ai-feedback";

export const myAdapter: FeedbackAdapter = {
  getViewer: () => fetch("/api/feedback/viewer").then((r) => r.json()),
  list: ({ path }) => fetch(`/api/feedback?path=${encodeURIComponent(path)}`).then((r) => r.json()),
  create: (input) => post("/api/feedback", input),
  reply: (input) => post("/api/feedback/reply", input),
  setStatus: (input) => post("/api/feedback/status", input),
  remove: (input) => post("/api/feedback/delete", input),
  // Optional: push live updates instead of polling. Call onChange once with the
  // current list right away, then again on every change.
  // subscribe: ({ path }, onChange) => unsubscribe,
};
```

Your backend decides permissions: `list` returns what this viewer may see (their own notes, or all of them for an admin), and every write checks who is calling. Types for every record are exported (`FeedbackRecord`, `CreateFeedbackInput`, `FeedbackViewer`…).

## Develop

```bash
pnpm install
pnpm build        # dist/ (ESM + types) and dist/styles.css
pnpm playground   # http://localhost:5173, toolbar on a demo page with an in-memory adapter
```

## License

MIT
