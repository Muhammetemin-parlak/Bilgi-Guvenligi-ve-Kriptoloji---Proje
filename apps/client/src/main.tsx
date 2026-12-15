import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/components/arc/foundation.css";
import { App } from "./app/App.tsx";
import "./index.css";

const rootEl = document.getElementById("root");
if (!rootEl) {
	throw new Error("#root elementi bulunamadı");
}

createRoot(rootEl).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
