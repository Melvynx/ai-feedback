"use client";

import "@melvynx/ai-feedback/styles.css";
import { FeedbackToolbar } from "@melvynx/ai-feedback";
import { localAdapter } from "../local-adapter";

export function Feedback({ pathname }: { pathname: string }) {
  return <FeedbackToolbar adapter={localAdapter} path={pathname} />;
}
