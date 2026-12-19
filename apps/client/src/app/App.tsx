import { RouterProvider } from "@tanstack/react-router";
import { useEffect } from "react";
import { checkBrowserCryptoCapabilities } from "@/lib/browser-capabilities";
import { router } from "@/routes/router";
import { startRelayBridge } from "./relay-bridge";

export function App() {
	const capabilityReport = checkBrowserCryptoCapabilities();

	useEffect(() => {
		if (!capabilityReport.supported) {
			return;
		}
		return startRelayBridge();
	}, [capabilityReport.supported]);

	return <RouterProvider router={router} />;
}
