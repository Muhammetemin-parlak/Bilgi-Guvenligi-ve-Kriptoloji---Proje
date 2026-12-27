import { writeFileSync } from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { benchmarkAes, compareOutputs, formatAesTable } from "./aes-benchmark.ts";

const RUNS = 10;
const WARMUP = 2;

const comparison = await compareOutputs();
const rows = await benchmarkAes(undefined, RUNS, WARMUP);

const cpu = os.cpus()[0]?.model ?? "bilinmiyor";
const markdown = [
	"# Manuel AES-128-GCM ve WebCrypto AES-128-GCM Karşılaştırması",
	"",
	`- Tarih: ${new Date().toISOString()}`,
	`- Ölçüm sayısı: ${RUNS} (ısınma: ${WARMUP}, ölçüme dahil değil)`,
	`- Node.js: ${process.version}`,
	`- İşletim sistemi: ${os.type()} ${os.release()} (${os.arch()})`,
	`- İşlemci: ${cpu}`,
	"",
	"## 1. Aynı girdi, aynı çıktı",
	"",
	`- Açık metin: \`${comparison.plaintextUtf8}\``,
	`- Anahtar (hex): \`${comparison.keyHex}\``,
	`- Nonce (hex, 12 bayt): \`${comparison.nonceHex}\``,
	`- AAD: \`${comparison.aadUtf8}\``,
	`- Manuel AES-GCM çıktısı (şifreli veri + 16 bayt etiket, hex): \`${comparison.manualHex}\``,
	`- WebCrypto AES-GCM çıktısı (şifreli veri + 16 bayt etiket, hex): \`${comparison.libraryHex}\``,
	`- Sonuç: ${comparison.identical ? "**BİREBİR AYNI**" : "**FARKLI**"}`,
	"",
	"## 2. Hız karşılaştırması",
	"",
	"Değerler `ortalama ± standart sapma` biçimindedir. 64 KiB, protokoldeki dosya parça boyutudur.",
	"Şifreleme süresi etiket üretimini (GHASH), çözme süresi etiket doğrulamasını da içerir.",
	"",
	formatAesTable(rows),
	"",
].join("\n");

console.log(markdown);

const mdPath = fileURLToPath(new URL("../reports/aes-benchmark-results.md", import.meta.url));
const jsonPath = fileURLToPath(new URL("../reports/aes-benchmark-results.json", import.meta.url));
writeFileSync(mdPath, markdown, "utf8");
writeFileSync(jsonPath, `${JSON.stringify({ comparison, rows }, null, 2)}\n`, "utf8");
console.log(`Yazıldı: ${mdPath}`);
console.log(`Yazıldı: ${jsonPath}`);
