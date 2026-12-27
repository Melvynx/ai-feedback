import { feedbackAgentRoute } from "@melvynx/ai-feedback/convex/server";
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";

const http = httpRouter();
http.route(feedbackAgentRoute(internal.aiFeedback.agent));

export default http;
