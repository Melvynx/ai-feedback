# AI Feedback

The package is in `src/`, its landing page and docs in `site/` (English at `/`, French at `/fr/`).

- `pnpm build` at the root first: the site runs the built package (`link:..`).
- `cd site && pnpm build`, then `pnpm preview` on port 5393.
- Deploy = push to `main`. Watch it with `gh run watch`, never deploy by hand.
- Code shown in the tutorial lives in `site/src/snippets/` and is typechecked. Edit it there.
