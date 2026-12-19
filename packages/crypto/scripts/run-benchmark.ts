import { writeFileSync } from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { formatMarkdownTable, runBenchmark } from "./benchmark.ts";

const RUNS = 10; // Ödev: 10 ölçümün ortalaması
const WARMUP = 2; // Isınma turları ölçüme dahil edilmez

const results = await runBenchmark(undefined, RUNS, WARMUP);
const table = formatMarkdownTable(results);

const cpu = os.cpus()[0]?.model ?? "bilinmiyor";
const header = [
	"# Anahtar Dağıtım Yöntemleri — Benchmark Sonuçları",
	"",
	`- Tarih: ${new Date().toISOString()}`,
	`- Ölçüm sayısı: ${RUNS} (ısınma: ${WARMUP}, ölçüme dahil değil)`,
	`- Node.js: ${process.version}`,
	`- İşletim sistemi: ${os.type()} ${os.release()} (${os.arch()})`,
	`- İşlemci: ${cpu}`,
	"",
	"Değerler `ortalama ± standart sapma` biçimindedir. Süreler ağ gecikmesini içermez,",
	"yalnızca sunucu ve istemcinin aynı süreçte yaptığı kriptografik hesabı ölçer.",
	"",
	"- **Anahtar üretme:** Sunucunun anahtar malzemesini üretmesi (RSA/Kyber anahtar çifti, ECDH/DH geçici çifti).",
	"- **Anahtar değişimi:** Üretimden sonra iki tarafın da aynı AES-128 anahtarına ulaşmasına kadar geçen süre (HKDF dahil).",
	"- **Ağa giden paket:** Sunucu verisi + istemci verisi, Base64/JSON öncesi ham bayt.",
	"",
].join("\n");

const markdown = `${header}\n${table}\n`;
console.log(markdown);

const mdPath = fileURLToPath(new URL("../reports/benchmark-results.md", import.meta.url));
const jsonPath = fileURLToPath(new URL("../reports/benchmark-results.json", import.meta.url));
writeFileSync(mdPath, markdown, "utf8");
writeFileSync(jsonPath, `${JSON.stringify(results, null, 2)}\n`, "utf8");
console.log(`Yazıldı: ${mdPath}`);
console.log(`Yazıldı: ${jsonPath}`);
