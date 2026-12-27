// Stand-in for the file `npx convex dev` generates, so the snippets typecheck here.
import type { ConvexFeedbackApi } from "@melvynx/ai-feedback/convex";
import { anyApi } from "convex/server";

export const api = anyApi as unknown as { aiFeedback: ConvexFeedbackApi };
