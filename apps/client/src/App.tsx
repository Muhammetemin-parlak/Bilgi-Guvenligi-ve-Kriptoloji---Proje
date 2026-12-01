import { AES_KEY_LENGTH_BYTES } from "@kripto/crypto";
import {
	KEY_EXCHANGE_METHODS,
	PROTOCOL_VERSION,
	SECURITY_MODES,
} from "@kripto/protocol";
import { useRef, useState } from "react";

type ConnectionState = "idle" | "connecting" | "connected" | "error";

export function App() {
	const [serverUrl, setServerUrl] = useState("ws://localhost:3001");
	const [status, setStatus] = useState<ConnectionState>("idle");
	const [detail, setDetail] = useState("Henüz bağlantı denenmedi.");
	const socketRef = useRef<WebSocket | null>(null);

	function handleToggleConnection() {
		if (socketRef.current) {
			socketRef.current.close();
			socketRef.current = null;
			setStatus("idle");
			setDetail("Bağlantı kapatıldı.");
			return;
		}

		setStatus("connecting");
		setDetail("Sunucuya bağlanılıyor...");

		const ws = new WebSocket(`${serverUrl}?clientId=web-preview`);
		socketRef.current = ws;

		ws.onopen = () => {
			setStatus("connected");
			setDetail(`Bağlantı açıldı (${serverUrl})`);
		};

		ws.onerror = () => {
			setStatus("error");
			setDetail("Sunucuya ulaşılamadı. Önce `pnpm dev:server` çalıştırın.");
			socketRef.current = null;
		};

		ws.onclose = () => {
			if (socketRef.current === ws) {
				socketRef.current = null;
				setStatus("idle");
				setDetail("Bağlantı kapandı.");
			}
		};
	}

	return (
		<main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6 py-12">
			<header className="space-y-2">
				<h1 className="text-2xl font-semibold text-white">
					Güvenli Haberleşme İstemcisi
				</h1>
			</header>

			<section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
				<div className="space-y-1.5">
					<label
						htmlFor="server-url"
						className="block text-xs font-medium text-slate-300"
					>
						Aktarım Sunucusu Adresi (ws://)
					</label>
					<div className="flex gap-2">
						<input
							id="server-url"
							type="text"
							value={serverUrl}
							onChange={(e) => setServerUrl(e.target.value)}
							className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
						/>
						<button
							type="button"
							onClick={handleToggleConnection}
							className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
						>
							{status === "connected" ? "Bağlantıyı Kes" : "Bağlantıyı Test Et"}
						</button>
					</div>
				</div>

				<div className="flex items-center gap-2 text-xs text-slate-300">
					<span
						className={`inline-block h-2.5 w-2.5 rounded-full ${
							status === "connected"
								? "bg-emerald-400"
								: status === "error"
									? "bg-rose-400"
									: status === "connecting"
										? "bg-amber-400"
										: "bg-slate-600"
						}`}
					/>
					<span>{detail}</span>
				</div>
			</section>

			<section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
					<h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
						Tanımlı Çalışma Modları
					</h2>
					<p className="mt-2 font-mono text-sm text-slate-200">
						{SECURITY_MODES.join(" · ")}
					</p>
					<p className="mt-1 text-xs text-slate-400">
						AES anahtar boyutu: {AES_KEY_LENGTH_BYTES * 8} bit
					</p>
				</div>

				<div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
					<h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
						Anahtar Dağıtım Yöntemleri
					</h2>
					<p className="mt-2 font-mono text-sm text-slate-200">
						{KEY_EXCHANGE_METHODS.join(" · ")}
					</p>
				</div>
			</section>
		</main>
	);
}
