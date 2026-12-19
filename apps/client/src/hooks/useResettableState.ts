import {
	type Dispatch,
	type SetStateAction,
	useCallback,
	useState,
} from "react";

function resolveDefault<T>(defaultValue: T | (() => T)): T {
	return typeof defaultValue === "function"
		? (defaultValue as () => T)()
		: defaultValue;
}

/**
 * State that automatically resets to `defaultValue` whenever `resetKey`
 * changes (compared with `Object.is`), using React's render-phase state
 * adjustment pattern without post-render `useEffect` flashes or ref mutations.
 */
export function useResettableState<T>(
	resetKey: unknown,
	defaultValue: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
	const [entry, setEntry] = useState<{ key: unknown; value: T }>(() => ({
		key: resetKey,
		value: resolveDefault(defaultValue),
	}));

	let currentValue = entry.value;
	if (!Object.is(entry.key, resetKey)) {
		currentValue = resolveDefault(defaultValue);
		setEntry({ key: resetKey, value: currentValue });
	}

	const setValue: Dispatch<SetStateAction<T>> = useCallback((action) => {
		setEntry((prev) => {
			const nextValue =
				typeof action === "function"
					? (action as (previous: T) => T)(prev.value)
					: action;
			if (Object.is(prev.value, nextValue)) {
				return prev;
			}
			return { key: prev.key, value: nextValue };
		});
	}, []);

	return [currentValue, setValue];
}
