import "@web-kits/ui/styles.css";
import "./popup.css";
import { StatusView } from "@web-kits/ui";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";

const root = document.getElementById("root");
if (!root) throw new Error("The popup page has no #root element.");

const name = browser.i18n.getMessage("extName");
document.title = name;

createRoot(root).render(
  <StatusView
    name={name}
    statusTitle={browser.i18n.getMessage("statusTitle")}
    statusDetail={browser.i18n.getMessage("statusDetail")}
  />,
);
