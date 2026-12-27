import { createAgentHandler } from "@melvynx/ai-feedback/agent";
import { store } from "@/lib/feedback-store"; // your own database code

export const POST = createAgentHandler({
  token: process.env.AI_FEEDBACK_TOKEN,
  list: () => store.all(),
  // Both return the updated note, or null when it does not exist.
  reply: ({ id, reply }) => store.addReply(id, reply),
  setStatus: ({ id, status }) => store.setStatus(id, status),
});
