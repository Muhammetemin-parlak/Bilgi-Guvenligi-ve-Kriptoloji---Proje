let inspectorModulePromise: Promise<
	typeof import("@/features/inspector")
> | null = null;

export function loadInspectorFeature() {
	if (!inspectorModulePromise) {
		inspectorModulePromise = import("@/features/inspector");
	}
	return inspectorModulePromise;
}

export function preloadInspectorPanel(): void {
	void loadInspectorFeature();
}
