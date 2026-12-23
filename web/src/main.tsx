import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/base.css";
import "./styles/phone.css";
import "./styles/desktop.css";
createRoot(document.getElementById("root")!).render(<App />);
