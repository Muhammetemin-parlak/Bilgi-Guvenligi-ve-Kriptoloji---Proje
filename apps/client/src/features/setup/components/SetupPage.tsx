import { AES_ENGINES, KEY_EXCHANGE_METHODS } from "@kripto/protocol";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { type SubmitEvent, useState } from "react";
import { BackdropCursorGrid } from "@/components/shared/BackdropCursorGrid";
import { BrowserCapabilityWarning } from "@/components/shared/BrowserCapabilityWarning";
import { KuytuWordmark } from "@/components/shared/KuytuWordmark";
import { Button, Input, SegmentedControl } from "@/components/ui";
import {
	AvatarUploadDropzone,
	completeSetup,
	sessionStore,
	setAesEngine,
	setAvatarUrl,
	setDisplayName,
	setKeyExchangeMethod,
	setSecurityMode,
	validateDisplayName,
} from "@/features/session";
import { checkBrowserCryptoCapabilities } from "@/lib/browser-capabilities";
import { AES_ENGINE_OPTIONS, KEY_EXCHANGE_OPTIONS } from "@/lib/crypto-labels";
import { PAGE_CONTAINER } from "@/lib/layout";
import { SetupProtocolVisual } from "./SetupProtocolVisual";

export function SetupPage() {
	const navigate = useNavigate();
	const { redirect } = useSearch({ from: "/setup" });
	const displayName = useSelector(sessionStore, (state) => state.displayName);
	const avatarUrl = useSelector(sessionStore, (state) => state.avatarUrl);
	const method = useSelector(sessionStore, (state) => state.method);
	const aesEngine = useSelector(sessionStore, (state) => state.aesEngine);
	const [nameDraft, setNameDraft] = useState(displayName);
	const [nameError, setNameError] = useState<string | null>(null);
	const capabilityReport = checkBrowserCryptoCapabilities();

	function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		const validationError = validateDisplayName(nameDraft);
		if (validationError) {
			setNameError(validationError);
			return;
		}
		setNameError(null);
		setDisplayName(nameDraft);
		setSecurityMode("SECURE");
		completeSetup();
		if (redirect?.startsWith("/") && !redirect.startsWith("//")) {
			void navigate({ href: redirect });
			return;
		}
		void navigate({ to: "/rooms" });
	}

	return (
		<main className="relative isolate min-h-screen min-h-dvh overflow-y-auto bg-background text-foreground lg:h-screen lg:h-dvh lg:overflow-hidden">
			<BackdropCursorGrid />

			<div
				className={`${PAGE_CONTAINER} relative z-10 flex min-h-dvh flex-col lg:h-full lg:min-h-0`}
			>
				<nav
					aria-label="Üst gezinme"
					className="flex h-16 shrink-0 items-center"
				>
					<button
						type="button"
						onClick={() => void navigate({ to: "/" })}
						aria-label="Kuytu ana sayfasına dön"
						className="inline-flex cursor-pointer items-center py-2 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<KuytuWordmark decorative className="block h-7 w-auto" />
					</button>
				</nav>

				<div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2 lg:gap-16">
					<section className="flex min-h-0 flex-col py-4 sm:py-6 lg:overflow-y-auto lg:py-8">
						<div className="mx-auto my-auto flex w-full max-w-xl flex-col lg:mx-0">
							<header className="mb-6 sm:mb-8">
								<h1 className="text-2xl font-semibold sm:text-3xl">
									Oturumunu Hazırla
								</h1>
							</header>

							{capabilityReport.supported ? (
								<form
									onSubmit={handleSubmit}
									className="flex min-h-0 min-w-0 flex-col gap-6 py-1 sm:pr-2"
								>
									<section className="space-y-4">
										<h2 className="text-base font-semibold">Kimlik</h2>
										<AvatarUploadDropzone
											value={avatarUrl}
											displayName={nameDraft || displayName}
											onChange={setAvatarUrl}
										/>
										<Input
											label="Kullanıcı Adı"
											value={nameDraft}
											onChange={(event) => {
												if (nameError) {
													setNameError(null);
												}
												setNameDraft(event.target.value);
											}}
											error={nameError ?? undefined}
											placeholder="Örn. Yiğit"
											autoComplete="nickname"
										/>
									</section>

									<section className="space-y-5">
										<h2 className="text-base font-semibold">Şifreleme</h2>
										<div className="space-y-3">
											<h3 className="text-sm font-medium">Anahtar Değişimi</h3>
											<SegmentedControl
												label="Anahtar Değişimi Yöntemi"
												fullWidth
												value={method}
												onValueChange={(next) => {
													const matched = KEY_EXCHANGE_METHODS.find(
														(item) => item === next,
													);
													if (matched) {
														setKeyExchangeMethod(matched);
													}
												}}
												options={[...KEY_EXCHANGE_OPTIONS]}
											/>
										</div>
										<div className="space-y-3">
											<h3 className="text-sm font-medium">
												AES-128-GCM Motoru
											</h3>
											<SegmentedControl
												label="AES-128-GCM Motoru"
												fullWidth
												value={aesEngine}
												onValueChange={(next) => {
													const matched = AES_ENGINES.find(
														(item) => item === next,
													);
													if (matched) {
														setAesEngine(matched);
													}
												}}
												options={[...AES_ENGINE_OPTIONS]}
											/>
										</div>
									</section>

									<div className="pt-1">
										<Button
											type="submit"
											variant="primary"
											size="lg"
											className="w-full"
										>
											Lobiye Gir
										</Button>
									</div>
								</form>
							) : (
								<BrowserCapabilityWarning
									report={capabilityReport}
									onBackHome={() => void navigate({ to: "/" })}
								/>
							)}
						</div>
					</section>

					<aside
						className="hidden min-h-0 lg:block"
						aria-label="Anahtar değişimi yöntemi"
					>
						<SetupProtocolVisual method={method} />
					</aside>
				</div>
			</div>
		</main>
	);
}
