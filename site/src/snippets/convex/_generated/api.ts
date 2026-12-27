// Stand-in for the file `npx convex dev` generates, so the snippets typecheck here.
import type { ConvexFeedbackApi } from "@melvynx/ai-feedback/convex";
import { anyApi, type FunctionReference } from "convex/server";

export const api = anyApi as unknown as { aiFeedback: ConvexFeedbackApi };
export const internal = anyApi as unknown as {
  aiFeedback: { agent: FunctionReference<"mutation", "internal"> };
};
