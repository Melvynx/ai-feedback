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
