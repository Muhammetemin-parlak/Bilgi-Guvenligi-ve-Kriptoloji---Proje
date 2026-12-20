import path from "node:path";
import {
	defaultTrustGenerateOptions,
	generateTrustMaterial,
	REPO_ROOT,
	type TrustGenerateOptions,
} from "./trust-generate.ts";

const HELP = `trust:generate: geliştirme Root CA'sını ve sunucu sertifikasını üretir.

Kullanım:
  pnpm --filter @kripto/crypto trust:generate [seçenekler]

Seçenekler (göreli yollar, komutun çalıştığı klasöre göredir):
  --out-dir <klasör>     Gizli anahtarlar (varsayılan: <depo kökü>/.local). Git tarafından yok sayılmalıdır.
  --cert-out <dosya>     Açık sunucu sertifikası (varsayılan: packages/crypto/certs/dev-server-cert.json).
                         Sunucunun beklediği yer için: --cert-out ../../apps/server/certs/dev-server-cert.json
  --anchor-out <dosya>   Açık trust anchor (varsayılan: packages/crypto/src/certificates/dev-trust-anchor.ts).
  --subject <ad>         Sunucu sertifikasının subjectId değeri (varsayılan: kripto-server-dev-1).
  --issuer <ad>          Root CA adı (varsayılan: Kripto Dev Root CA).
  --years <sayı>         Sunucu sertifikası geçerlilik süresi (varsayılan: 10).
  --force                Var olan anahtar ve sertifikaların üzerine yazar (paylaşılmış anahtarları GEÇERSİZ KILAR).
  --allow-unignored      Gizli klasör Git tarafından yok sayılmıyorsa bile yazar (önerilmez).
  --help                 Bu yardımı gösterir.
`;

function parseArgs(argv: string[]): TrustGenerateOptions | null {
	const options = defaultTrustGenerateOptions();
	const resolve = (value: string | undefined, flag: string): string => {
		if (value === undefined || value.startsWith("--")) {
			throw new Error(`${flag} bir değer bekliyor`);
		}
		return path.resolve(process.cwd(), value);
	};
	const text = (value: string | undefined, flag: string): string => {
		if (value === undefined || value.startsWith("--")) {
			throw new Error(`${flag} bir değer bekliyor`);
		}
		return value;
	};

	for (let i = 0; i < argv.length; i += 1) {
		const flag = argv[i];
		const value = argv[i + 1];
		switch (flag) {
			case "--help":
			case "-h":
				return null;
			case "--out-dir":
				options.outDir = resolve(value, flag);
				i += 1;
				break;
			case "--cert-out":
				options.certOut = resolve(value, flag);
				i += 1;
				break;
			case "--anchor-out":
				options.anchorOut = resolve(value, flag);
				i += 1;
				break;
			case "--subject":
				options.subjectId = text(value, flag);
				i += 1;
				break;
			case "--issuer":
				options.issuer = text(value, flag);
				i += 1;
				break;
			case "--years":
				options.validityYears = Number(text(value, flag));
				i += 1;
				break;
			case "--force":
				options.force = true;
				break;
			case "--allow-unignored":
				options.requireGitIgnoredOutDir = false;
				break;
			default:
				throw new Error(`Bilinmeyen seçenek: ${String(flag)} (yardım için --help)`);
		}
	}
	return options;
}

const rel = (file: string) => path.relative(REPO_ROOT, file) || file;

try {
	const options = parseArgs(process.argv.slice(2));
	if (options === null) {
		console.log(HELP);
	} else {
		const result = await generateTrustMaterial(options);
		console.log("Güven malzemesi üretildi.\n");
		console.log(`Root CA        : ${result.issuer}`);
		console.log(`Root CA parmak izi (SHA-256): ${result.rootCaFingerprintHex}`);
		console.log(`Sunucu subject : ${result.serverCertificate.subjectId}`);
		console.log(`Sunucu parmak izi (SHA-256): ${result.serverFingerprintHex}`);
		console.log(`Sertifika geçerlilik sonu  : ${new Date(result.serverCertificate.expiresAt).toISOString()}\n`);
		console.log("AÇIK dosyalar (repoya girer):");
		console.log(`  ${rel(result.files.anchor)}`);
		console.log(`  ${rel(result.files.certificate)}`);
		console.log("GİZLİ dosyalar (Git'e GİRMEZ, sohbete/e-postaya yapıştırmayın):");
		console.log(`  ${rel(result.files.rootCaPrivateKey)}   <- yalnızca sende kalır`);
		console.log(`  ${rel(result.files.serverPrivateKey)}   <- yalnızca sunucuyu çalıştıran kişiye, Git dışı yoldan iletilir`);
	}
} catch (error) {
	console.error(`HATA: ${error instanceof Error ? error.message : String(error)}`);
	process.exitCode = 1;
}
