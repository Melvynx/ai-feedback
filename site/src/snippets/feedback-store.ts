// Stand-in for the reader's own database code, so the route snippet typechecks here.
import type { FeedbackRecord, FeedbackReply, FeedbackStatus } from "@melvynx/ai-feedback";

export declare const store: {
  all: () => Promise<FeedbackRecord[]>;
  addReply: (id: string, reply: FeedbackReply) => Promise<FeedbackRecord | null>;
  setStatus: (id: string, status: FeedbackStatus) => Promise<FeedbackRecord | null>;
};
