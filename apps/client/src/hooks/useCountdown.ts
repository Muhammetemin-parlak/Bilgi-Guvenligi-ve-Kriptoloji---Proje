import { useEffect, useState } from "react";

export interface CountdownState {
	remainingMs: number | null;
	isExpired: boolean;
}

function computeRemaining(expiresAt: number | null | undefined): number | null {
	if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt)) {
		return null;
	}
	return Math.max(0, expiresAt - Date.now());
}

/**
 * Ticks once per second while `expiresAt` is finite and time remains.
 * The timer stops as soon as the countdown reaches zero or on unmount.
 */
export function useCountdown(
	expiresAt: number | null | undefined,
): CountdownState {
	const [remainingMs, setRemainingMs] = useState<number | null>(() =>
		computeRemaining(expiresAt),
	);

	useEffect(() => {
		const initial = computeRemaining(expiresAt);
		setRemainingMs(initial);
		if (initial === null || initial <= 0) {
			return;
		}
		const intervalId = setInterval(() => {
			const next = computeRemaining(expiresAt);
			setRemainingMs(next);
			if (next === null || next <= 0) {
				clearInterval(intervalId);
			}
		}, 1000);
		return () => clearInterval(intervalId);
	}, [expiresAt]);

	return { remainingMs, isExpired: remainingMs !== null && remainingMs <= 0 };
}
