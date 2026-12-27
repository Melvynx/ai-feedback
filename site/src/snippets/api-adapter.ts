import type { FeedbackAdapter } from "@melvynx/ai-feedback";

async function call(url: string, body?: unknown) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error("Feedback request failed");
  return response.json();
}

export const apiAdapter: FeedbackAdapter = {
  getViewer: () => call("/api/feedback/viewer"),
  list: ({ path }) => call(`/api/feedback?path=${encodeURIComponent(path)}`),
  create: (input) => call("/api/feedback", input),
  reply: (input) => call("/api/feedback/reply", input),
  setStatus: (input) => call("/api/feedback/status", input),
  remove: (input) => call("/api/feedback/delete", input),
};
