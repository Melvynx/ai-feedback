import { renderToString } from "react-dom/server";
import { copies } from "./copy";
import { Page } from "./page";

export const render = (lang: "fr" | "en") => renderToString(<Page copy={copies[lang]} />);
