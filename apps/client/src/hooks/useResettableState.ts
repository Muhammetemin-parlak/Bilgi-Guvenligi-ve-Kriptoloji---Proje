import {
	type Dispatch,
	type SetStateAction,
	useCallback,
	useRef,
	useState,
} from "react";

function resolveDefault<T>(defaultValue: T | (() => T)): T {
	return typeof defaultValue === "function"
		? (defaultValue as () => T)()
		: defaultValue;
}

/**
 * State that automatically resets to `defaultValue` whenever `resetKey`
 * changes (compared with `Object.is`), synchronously during render without
 * a post-render `useEffect` flash.
 */
export function useResettableState<T>(
	resetKey: unknown,
	defaultValue: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
	const [entry, setEntry] = useState<{ key: unknown; value: T }>(() => ({
		key: resetKey,
		value: resolveDefault(defaultValue),
	}));

	const resetKeyRef = useRef(resetKey);
	resetKeyRef.current = resetKey;
	const defaultValueRef = useRef(defaultValue);
	defaultValueRef.current = defaultValue;

	const currentValue = Object.is(entry.key, resetKey)
		? entry.value
		: resolveDefault(defaultValue);

	const setValue: Dispatch<SetStateAction<T>> = useCallback((action) => {
		setEntry((prev) => {
			const activeKey = resetKeyRef.current;
			const baseValue = Object.is(prev.key, activeKey)
				? prev.value
				: resolveDefault(defaultValueRef.current);
			const nextValue =
				typeof action === "function"
					? (action as (previous: T) => T)(baseValue)
					: action;
			if (Object.is(prev.key, activeKey) && Object.is(prev.value, nextValue)) {
				return prev;
			}
			return { key: activeKey, value: nextValue };
		});
	}, []);

	return [currentValue, setValue];
}
