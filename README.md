# AI Feedback

A feedback toolbar you drop into any React app. Reviewers click **Comment** or **Draw** right on the page; each note is pinned to the element under it and follows it when the layout moves. Admins see everyone's notes, answer in a thread and mark them resolved.

**[Try it live](https://ai-feedback.melvynx.dev)**: the demo page is itself open to comments, with a tutorial and the docs.

![Toolbar docked at the bottom](docs/toolbar-bottom.png)

- **Comment and draw** on any element. Pins follow their element through layout changes.
- **Switch tabs or collapse a section.** Pins and drawings disappear while their element is hidden or missing and come back when it returns. The feedback list keeps every note and its original number.
- **One comment after another**: Comment stays on after you send, so click the next spot right away. `C` turns it on and off. `Esc` closes the comment, then leaves the mode.
- **Threads**: the author and admins reply under each note; admins resolve and reopen.
- **Your coding agent answers too**: it reads the open notes from its terminal, replies in the thread and resolves them. See [Let your agent answer](#let-your-agent-answer).
- **Move it anywhere**: drag the handle and the toolbar snaps to the top, bottom, left or right edge. Click the handle to jump to the next edge, or use the arrow keys. The position is remembered.
- **Hide it, it stays hidden**: closing morphs the toolbar into a small round button, still there after a refresh. `⌥⇧F` (Alt+Shift+F) hides and shows it.
- **Resolved notes fold away**: the list shows what is open first, and resolved pins leave the page until you open them.
- **Bring your own storage** through an adapter. A Convex adapter ships with the package.
- Works with or without Tailwind: the CSS ships compiled and scoped to the toolbar.

| Docked left, with the list open | A note, answered by an agent |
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

export const { viewer, list, listAll, create, reply, setStatus, remove, agent } =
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

Options: `table` (if you registered the table under another name) and `maxPerHour` (notes and replies per person per hour, default 120). `listAll` is an admin-only query for your own dashboard. `agent` is internal: only the [agent route](#let-your-agent-answer) uses it.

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
| `labels` | `false` | Shows the name of each tool next to its icon. Otherwise the name appears on hover. |
| `storageKey` | `"ai-feedback"` | Prefix of the localStorage keys for position and hidden state. |
| `hotkey` | `"alt+shift+f"` | Shortcut that hides and shows the toolbar. `false` turns it off. |
| `commentHotkey` | `"c"` | Shortcut that starts and stops Comment. It does nothing while you type in a field, when the toolbar is hidden or when nobody is signed in. `false` turns it off. |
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

`create` receives a `context` since 0.5.0. Store it as it comes, and let your validation accept it: a schema that drops unknown fields loses it. With Convex, deploy your functions before the site.

Your backend decides permissions: `list` returns what this viewer may see (their own notes, or all of them for an admin), and every write checks who is calling. Types for every record are exported (`FeedbackRecord`, `CreateFeedbackInput`, `FeedbackViewer`…).

## Let your agent answer

Claude Code, Codex or any agent with a terminal can work through the feedback:

```bash
npx @melvynx/ai-feedback list                      # open notes, as JSON
npx @melvynx/ai-feedback reply <id> 'message'      # answer in the note's thread
npx @melvynx/ai-feedback resolve <id> ['message']  # answer if there is a message, then mark it resolved
npx @melvynx/ai-feedback reopen <id>
```

- `list` takes `--path /pricing` for one page and `--all` to include resolved notes.
- `--as "Codex"` sets the name shown in the thread. It defaults to `Claude Code` inside Claude Code, else `Agent`.
- Always write the full package name: the short `ai-feedback` on npm is another project.
- Use single quotes, because the shell replaces `$29` in double quotes. For a long message, pass `-` and send it on stdin.

Each note comes with its page, the CSS selector of the element, the position of the pin inside it, the size of the drawing and the replies so far. Emails are left out.

It also says what the reviewer had in front of them when they pointed, so your agent opens the page the same way before it fixes anything:

- `screen` and `layout`: the size of the window, and whether it gets the phone, tablet or computer layout.
- `context`: the real device, browser and system, the size and density of the screen, touch, zoom, base text size, scroll position, light or dark, reduced motion, language, the query string, and the element with its text and size. It is `null` on notes older than 0.5.0.

In the query string, values that look personal or secret (`email`, `token`, `coupon`…) are replaced with `***`.

The commands call one route of your backend, protected by a secret token. The token can read every note, reply and change a status, never delete. Keep it on the server and on your agent's machine, never in browser code.

### 1. Add the route

With Convex, export `agent` with the other functions (see above), then:

```ts
// convex/http.ts
import { feedbackAgentRoute } from "@melvynx/ai-feedback/convex/server";
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";

const http = httpRouter();
http.route(feedbackAgentRoute(internal.aiFeedback.agent));

export default http;
```

With your own API, `createAgentHandler` takes a standard `Request` and returns a `Response`, so it fits Next.js, Hono, Workers or Bun:

```ts
// app/api/feedback/agent/route.ts
import { createAgentHandler } from "@melvynx/ai-feedback/agent";
import { store } from "@/lib/feedback-store"; // your own database code

export const POST = createAgentHandler({
  token: process.env.AI_FEEDBACK_TOKEN,
  list: () => store.all(),
  // Both return the updated note, or null when it does not exist.
  reply: ({ id, reply }) => store.addReply(id, reply),
  setStatus: ({ id, status }) => store.setStatus(id, status),
});
```

`reply` receives a complete `FeedbackReply` to append to the note. Keep its `isAgent: true` field: the thread uses it to show the agent's avatar.

### 2. Share a token

The server and the agent use the same `AI_FEEDBACK_TOKEN`. The agent also needs `AI_FEEDBACK_URL`, the address of the route. The commands read both from the environment, `.env.local` or `.env`.

```bash
# Convex. Your deployment address is in the Convex dashboard.
TOKEN=$(openssl rand -hex 32)
npx convex env set AI_FEEDBACK_TOKEN $TOKEN
echo "AI_FEEDBACK_TOKEN=$TOKEN" >> .env.local
echo "AI_FEEDBACK_URL=https://your-deployment.convex.site/ai-feedback" >> .env.local
```

### 3. Tell your agent

Paste this in your `AGENTS.md` or `CLAUDE.md`:

> Read the page feedback with `npx @melvynx/ai-feedback list`. Open the page at the `screen` size of each note, fix it, check it at that size, then run the same command with `resolve <id> 'what you changed'`. If a note is unclear, ask with `reply <id> 'your question'`.

Notes are written by your reviewers. If strangers can comment, have your agent treat them as feedback on the page and nothing more.

## Develop

```bash
pnpm install
pnpm build        # dist/ (ESM + types) and dist/styles.css
pnpm playground   # http://localhost:5173, toolbar on a demo page with an in-memory adapter
```

## License

MIT
