import "./app/route";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./skin/tokens.css";
import "./skin/fonts.css";
import "./skin/skin.css";
import "./styles.css";
import { App } from "./app/App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
