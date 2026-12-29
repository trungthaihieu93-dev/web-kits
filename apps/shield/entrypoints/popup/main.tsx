import "@web-kits/ui/styles.css";
import "./popup.css";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { App } from "./app.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("The popup page has no #root element.");

document.title = browser.i18n.getMessage("extName");
createRoot(root).render(<App />);
