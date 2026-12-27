import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import {
	Badge,
	CodeBlock,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/components/ui";
import { PAGE_CONTAINER } from "../data/landing-content";

interface ModePanelProps {
	tone: "success" | "warning" | "info";
	icon: ReactNode;
	label: string;
	title: string;
	description: ReactNode;
	children: ReactNode;
}

function ModePanel({
	tone,
	icon,
	label,
	title,
	description,
	children,
}: ModePanelProps) {
	return (
		<div className="mt-4 grid min-w-0 gap-6 rounded-2xl border border-border bg-surface-1 p-5 sm:p-6 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:items-center md:gap-8 md:p-8">
			<div className="min-w-0 space-y-4">
				<Badge size="lg" tone={tone} icon={icon}>
					{label}
				</Badge>
				<div className="space-y-2">
					<h3 className="text-lg font-semibold leading-snug text-foreground sm:text-xl">
						{title}
					</h3>
					<p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
						{description}
					</p>
				</div>
			</div>
			<div className="min-w-0">{children}</div>
		</div>
	);
}

const SECURE_WIRE_EXAMPLE = `{
  "v": 1,
  "kind": "req",
  "type": "message.send",
  "data": {
    "mode": "SECURE",
    "seq": 14,
    "nonce": "ABEiM0RVZneImaq7",
    "payload": "BZQynldb1Oher10o3hB2e7+M9xK4pL2vR8nQ1wT5"
  }
}`;

const INSECURE_WIRE_EXAMPLE = `{
  "v": 1,
  "kind": "req",
  "type": "message.send",
  "data": {
    "mode": "INSECURE",
    "nonce": null,
    "payload": "Merhaba Dünya"
  }
}`;

export function ModesComparisonSection() {
	return (
		<section
			id="mimari"
			className={`${PAGE_CONTAINER} scroll-mt-20 py-20 md:py-24`}
		>
			<div className="mb-10 max-w-2xl space-y-2.5">
				<h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
					Çalışma modları
				</h2>
				<p className="text-base leading-relaxed text-pretty text-muted-foreground">
					Ağ trafiği analiz aracı Wireshark ile şifreli ve açık metin paketleri
					arasındaki farkı doğrudan gözlemleyin.
				</p>
			</div>

			<Tabs defaultValue="secure">
				<TabsList>
					<TabsTrigger value="secure">Şifreli mod</TabsTrigger>
					<TabsTrigger value="insecure">Şifresiz mod</TabsTrigger>
				</TabsList>

				<TabsContent value="secure">
					<ModePanel
						tone="success"
						icon={<ShieldCheck className="h-4 w-4" />}
						label="AES-128-GCM"
						title="Her mesajda yeni bir nonce"
						description="Her gönderimde rastgele 12 baytlık nonce üretilir; böylece aynı mesaj tekrar gönderilse bile ağda tamamen farklı şifreli çıktı görünür. İstemci tarafında Manuel AES veya Kütüphane AES motoru seçilebilir."
					>
						<CodeBlock
							filename="message.send"
							language="json"
							copyButtonMode="icon"
							code={SECURE_WIRE_EXAMPLE}
						/>
					</ModePanel>
				</TabsContent>

				<TabsContent value="insecure">
					<ModePanel
						tone="warning"
						icon={<ShieldAlert className="h-4 w-4" />}
						label="Açık metin karşılaştırması"
						title="Şifresiz trafiği ağda doğrudan görün"
						description="Esnek bir odada Şifresiz mod seçildiğinde mesaj tek kullanımlık değer olmadan (nonce: null) açık metin olarak iletilir. Böylece şifreli ve şifresiz paketlerin ağdaki farkını yan yana kıyaslayabilirsiniz."
					>
						<CodeBlock
							filename="message.send"
							language="json"
							copyButtonMode="icon"
							code={INSECURE_WIRE_EXAMPLE}
						/>
					</ModePanel>
				</TabsContent>
			</Tabs>
		</section>
	);
}
