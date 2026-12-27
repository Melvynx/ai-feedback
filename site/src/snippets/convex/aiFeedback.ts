import { feedbackFunctions } from "@melvynx/ai-feedback/convex/server";

export const { viewer, list, listAll, create, reply, setStatus, remove, agent } =
  feedbackFunctions({
    getViewer: async (ctx) => {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) return null;
      return {
        id: identity.subject,
        name: identity.name ?? "Anonymous",
        email: identity.email ?? "",
        image: identity.pictureUrl ?? null,
        isAdmin: identity.email === "you@example.com",
      };
    },
  });
