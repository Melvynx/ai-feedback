import "@melvynx/ai-feedback/styles.css";
import "./styles.css";
import { createRoot, hydrateRoot } from "react-dom/client";
import { copies } from "./copy";
import { Page } from "./page";

const root = document.getElementById("root")!;
const page = <Page copy={document.documentElement.lang === "fr" ? copies.fr : copies.en} />;

if (root.firstElementChild) hydrateRoot(root, page);
else createRoot(root).render(page);
