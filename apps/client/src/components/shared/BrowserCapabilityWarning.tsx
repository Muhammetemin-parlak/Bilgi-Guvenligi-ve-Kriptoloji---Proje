import { AlertTriangle, ArrowLeft } from "lucide-react";
import { Button, CopyButton } from "@/components/ui";
import type { BrowserCryptoCapabilityReport } from "@/lib/browser-capabilities";
import styles from "./BrowserCapabilityWarning.module.css";

export interface BrowserCapabilityWarningProps {
	report: BrowserCryptoCapabilityReport;
	onBackHome?: () => void;
}

/**
 * Inline warning shown in place of the setup form (and at workspace entry)
 * when the browser lacks the WebCrypto capabilities required by the shared
 * crypto layer. Keeps the existing page layout and height intact.
 */
export function BrowserCapabilityWarning({
	report,
	onBackHome,
}: BrowserCapabilityWarningProps) {
	const showFlagInstructions = report.insecureHttpOrigin;

	return (
		<section role="alert" aria-live="assertive" className={styles.root}>
			<div className={styles.header}>
				<div className={styles.icon} aria-hidden="true">
					<AlertTriangle size={20} strokeWidth={1.75} />
				</div>
				<div className={styles.heading}>
					<h2 className={styles.title}>
						Tarayıcınız gerekli WebCrypto desteğini sağlamıyor
					</h2>
					<p className={styles.description}>
						Kuytu'nun bağlantı ve şifreleme özellikleri için WebCrypto gerekir.{" "}
						{showFlagInstructions
							? "Devam etmek için bu adresi tarayıcınızda güvenli origin olarak işaretleyin."
							: "Devam etmek için tarayıcınızı güncelleyin veya farklı bir tarayıcı kullanın."}
					</p>
				</div>
			</div>

			{showFlagInstructions ? (
				<div className={styles.instructions}>
					<div className={styles.originRow}>
						<code className={styles.code}>{report.origin}</code>
						<CopyButton value={report.origin} label="Kopyala" />
					</div>

					<p className={styles.help}>
						Chromium tabanlı ve aynı çekirdeği paylaşan diğer tarayıcılarda
						adres çubuğuna{" "}
						<code className={styles.inlineCode}>
							{report.insecureOriginFlag}
						</code>{" "}
						yazın; <strong>Insecure origins treated as secure</strong> alanına
						yukarıdaki adresi ekleyip tarayıcıyı yeniden başlatın.
					</p>
				</div>
			) : null}

			{onBackHome ? (
				<div className={styles.actions}>
					<Button type="button" variant="secondary" onClick={onBackHome}>
						<ArrowLeft size={16} aria-hidden="true" />
						<span>Ana Sayfaya Dön</span>
					</Button>
				</div>
			) : null}
		</section>
	);
}
