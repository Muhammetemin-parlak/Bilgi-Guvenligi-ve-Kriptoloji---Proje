import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FieldApi, FormApi } from "@tanstack/react-form";
import { validateRoomNameField } from "../features/rooms/lib/room-presets.ts";
import {
	MAX_DISPLAY_NAME_LENGTH,
	validateDisplayName,
} from "../features/session/lib/identity.ts";

function createRoomNameTestHarness(onValidSubmit: (name: string) => void) {
	const form = new FormApi({
		defaultValues: { name: "" },
		onSubmit: async ({ value }) => {
			onValidSubmit(value.name);
		},
	});
	const unmountForm = form.mount();

	const mountNameField = () => {
		const field = new FieldApi({
			form,
			name: "name",
			validators: {
				onSubmit: validateRoomNameField,
			},
		});
		const unmountField = field.mount();
		return { field, unmountField };
	};

	return { form, unmountForm, mountNameField };
}

describe("room form name validation with TanStack Form", () => {
	it("rejects empty submit cleanly with minimum length message", async () => {
		const submitted: string[] = [];
		const { form, unmountForm, mountNameField } = createRoomNameTestHarness(
			(name) => submitted.push(name),
		);
		const { field, unmountField } = mountNameField();

		await form.handleSubmit();
		assert.deepEqual(field.state.meta.errors, [
			"Oda adı en az 2 karakter olmalıdır.",
		]);
		assert.equal(submitted.length, 0);

		unmountField();
		unmountForm();
	});

	it("clears max-length error when edited under 40 chars and allows re-submit", async () => {
		const submitted: string[] = [];
		const { form, unmountForm, mountNameField } = createRoomNameTestHarness(
			(name) => submitted.push(name),
		);
		const { field, unmountField } = mountNameField();

		field.handleChange("a".repeat(45));
		await form.handleSubmit();
		assert.deepEqual(field.state.meta.errors, [
			"Oda adı en fazla 40 karakter olabilir.",
		]);
		assert.equal(submitted.length, 0);

		// Fixing the value clears the submit error and lets the user submit cleanly.
		field.handleChange("Kripto Analiz Odası");
		assert.deepEqual(field.state.meta.errors, []);

		await form.handleSubmit();
		assert.deepEqual(field.state.meta.errors, []);
		assert.deepEqual(submitted, ["Kripto Analiz Odası"]);

		unmountField();
		unmountForm();
	});

	it("re-validates updated invalid inputs across consecutive submit attempts before succeeding", async () => {
		const submitted: string[] = [];
		const { form, unmountForm, mountNameField } = createRoomNameTestHarness(
			(name) => submitted.push(name),
		);
		const { field, unmountField } = mountNameField();

		field.handleChange("b".repeat(45));
		await form.handleSubmit();
		assert.deepEqual(field.state.meta.errors, [
			"Oda adı en fazla 40 karakter olabilir.",
		]);

		// Still invalid (42 chars): error clears while typing, re-appears on submit.
		field.handleChange("b".repeat(42));
		assert.deepEqual(field.state.meta.errors, []);
		await form.handleSubmit();
		assert.deepEqual(field.state.meta.errors, [
			"Oda adı en fazla 40 karakter olabilir.",
		]);

		// Switch to too-short input: updates to minimum-length message on submit.
		field.handleChange("x");
		await form.handleSubmit();
		assert.deepEqual(field.state.meta.errors, [
			"Oda adı en az 2 karakter olmalıdır.",
		]);
		assert.equal(submitted.length, 0);

		// Finally fix to valid 40-char boundary name.
		const validMaxName = "c".repeat(40);
		field.handleChange(validMaxName);
		await form.handleSubmit();
		assert.deepEqual(field.state.meta.errors, []);
		assert.deepEqual(submitted, [validMaxName]);

		unmountField();
		unmountForm();
	});

	it("starts clean when reset and remounted across dialog close/reopen", async () => {
		const submitted: string[] = [];
		const { form, unmountForm, mountNameField } = createRoomNameTestHarness(
			(name) => submitted.push(name),
		);

		const firstMount = mountNameField();
		firstMount.field.handleChange("d".repeat(50));
		await form.handleSubmit();
		assert.equal(firstMount.field.state.meta.errors.length, 1);

		form.reset();
		firstMount.unmountField();

		const secondMount = mountNameField();
		assert.deepEqual(secondMount.field.state.meta.errors, []);
		assert.equal(secondMount.field.state.value, "");

		secondMount.field.handleChange("Güvenli Sohbet");
		await form.handleSubmit();
		assert.deepEqual(submitted, ["Güvenli Sohbet"]);

		secondMount.unmountField();
		unmountForm();
	});
});

describe("validateDisplayName", () => {
	it("accepts empty, whitespace, and names up to 80 trimmed characters", () => {
		assert.equal(validateDisplayName(""), undefined);
		assert.equal(validateDisplayName("   "), undefined);
		assert.equal(
			validateDisplayName("a".repeat(MAX_DISPLAY_NAME_LENGTH)),
			undefined,
		);
		assert.equal(
			validateDisplayName(`  ${"b".repeat(MAX_DISPLAY_NAME_LENGTH)}  `),
			undefined,
		);
	});

	it("rejects names longer than 80 trimmed characters in Turkish", () => {
		assert.equal(
			validateDisplayName("a".repeat(MAX_DISPLAY_NAME_LENGTH + 1)),
			`Kullanıcı adı en fazla ${MAX_DISPLAY_NAME_LENGTH} karakter olabilir.`,
		);
	});
});
