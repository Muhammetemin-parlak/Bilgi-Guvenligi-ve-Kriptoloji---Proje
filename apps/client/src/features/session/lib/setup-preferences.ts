export const SETUP_COMPLETE_STORAGE_KEY = "kripto:setup-complete:v1";

export function readSetupComplete(storage?: Storage): boolean {
	try {
		const resolved =
			storage ??
			(typeof window === "undefined" ? undefined : window.localStorage);
		return resolved?.getItem(SETUP_COMPLETE_STORAGE_KEY) === "true";
	} catch {
		return false;
	}
}

export function writeSetupComplete(storage?: Storage): void {
	try {
		const resolved =
			storage ??
			(typeof window === "undefined" ? undefined : window.localStorage);
		resolved?.setItem(SETUP_COMPLETE_STORAGE_KEY, "true");
	} catch {
		// Ignore storage quota or private-mode errors.
	}
}
