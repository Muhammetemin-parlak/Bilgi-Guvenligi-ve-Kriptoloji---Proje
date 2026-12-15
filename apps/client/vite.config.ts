import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	plugins: [react(), tailwindcss()],
	build: {
		rollupOptions: {
			output: {
				manualChunks(id) {
					if (id.includes("/src/components/arc/")) {
						return "arc-ui";
					}
					if (!id.includes("node_modules")) {
						return undefined;
					}
					if (
						id.includes("/react/") ||
						id.includes("/react-dom/") ||
						id.includes("/scheduler/")
					) {
						return "vendor-react";
					}
					if (id.includes("/@tanstack/")) {
						return "vendor-tanstack";
					}
					if (id.includes("/motion/") || id.includes("/framer-motion/")) {
						return "vendor-motion";
					}
					if (id.includes("/@radix-ui/")) {
						return "vendor-radix";
					}
					if (id.includes("/lucide-react/")) {
						return "vendor-lucide";
					}
					if (id.includes("/zod/")) {
						return "vendor-zod";
					}
					return undefined;
				},
			},
		},
	},
	server: {
		host: true,
		port: 3000,
	},
});
