import type { FunctionReference } from "convex/server";
import type { FeedbackAdapter, FeedbackRecord, FeedbackViewer } from "../../types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyQuery = FunctionReference<"query", "public", any, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyMutation = FunctionReference<"mutation", "public", any, any>;

/** The functions you exported with `feedbackFunctions`, e.g. `api.aiFeedback`. */
export type ConvexFeedbackApi = {
  viewer: AnyQuery;
  list: AnyQuery;
  create: AnyMutation;
  reply: AnyMutation;
  setStatus: AnyMutation;
  remove: AnyMutation;
};

/**
 * What the adapter needs from a Convex client. Both `ConvexReactClient`
 * (`watchQuery`) and the browser `ConvexClient` (`onUpdate`) fit.
 */
export type ConvexLikeClient = {
  query: (query: AnyQuery, args: Record<string, unknown>) => Promise<unknown>;
  mutation: (
    mutation: AnyMutation,
    args: Record<string, unknown>,
  ) => Promise<unknown>;
  watchQuery?: (
    query: AnyQuery,
    args: Record<string, unknown>,
  ) => { onUpdate: (callback: () => void) => () => void; localQueryResult: () => unknown };
  onUpdate?: (
    query: AnyQuery,
    args: Record<string, unknown>,
    callback: (result: unknown) => void,
  ) => (() => void) | { unsubscribe: () => void };
};

/**
 * Feedback stored in Convex, live: the toolbar updates the moment someone
 * adds, answers or resolves feedback.
 */
export function createConvexAdapter(options: {
  client: ConvexLikeClient;
  api: ConvexFeedbackApi;
}): FeedbackAdapter {
  const { client, api } = options;

  return {
    getViewer: () => client.query(api.viewer, {}) as Promise<FeedbackViewer | null>,
    list: ({ path }) => client.query(api.list, { path }) as Promise<FeedbackRecord[]>,
    create: (input) =>
      client.mutation(api.create, input) as Promise<FeedbackRecord>,
    reply: (input) => client.mutation(api.reply, input),
    setStatus: (input) => client.mutation(api.setStatus, input),
    remove: (input) => client.mutation(api.remove, input),
    subscribe: ({ path }, onChange) => {
      const args = { path };
      if (client.watchQuery) {
        const watch = client.watchQuery(api.list, args);
        const emit = () => {
          try {
            const result = watch.localQueryResult();
            if (result !== undefined) onChange(result as FeedbackRecord[]);
          } catch {
            // The query threw on the server; keep the last list.
          }
        };
        emit();
        return watch.onUpdate(emit);
      }
      if (client.onUpdate) {
        const handle = client.onUpdate(api.list, args, (result) =>
          onChange(result as FeedbackRecord[]),
        );
        return typeof handle === "function" ? handle : () => handle.unsubscribe();
      }
      throw new Error("This Convex client cannot subscribe to queries.");
    },
  };
}
