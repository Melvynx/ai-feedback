import { defineSchema } from "convex/server";
import { feedbackTable } from "@melvynx/ai-feedback/convex/server";

export default defineSchema({
  aiFeedback: feedbackTable,
  // ...your tables
});
