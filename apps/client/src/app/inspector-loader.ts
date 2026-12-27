let inspectorModulePromise: Promise<
	typeof import("@/features/inspector")
> | null = null;

export function loadInspectorFeature() {
	if (!inspectorModulePromise) {
		const pending = import("@/features/inspector").catch((error) => {
			if (inspectorModulePromise === pending) {
				inspectorModulePromise = null;
			}
			throw error;
		});
		inspectorModulePromise = pending;
	}
	return inspectorModulePromise;
}

export function preloadInspectorPanel(): void {
	void loadInspectorFeature().catch(() => undefined);
}
