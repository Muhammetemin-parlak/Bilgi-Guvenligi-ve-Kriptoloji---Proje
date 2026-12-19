import {
	ComparisonTable,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/components/ui";
import {
	ASYMMETRIC_COMPARISON_COLUMNS,
	ASYMMETRIC_COMPARISON_SECTIONS,
	ASYMMETRIC_MATH_FOUNDATIONS,
	PAGE_CONTAINER,
	SYMMETRIC_COMPARISON_COLUMNS,
	SYMMETRIC_COMPARISON_SECTIONS,
} from "../data/landing-content";
import { MathFormulaHoverCard } from "./MathFormulaHoverCard";

const ASYMMETRIC_SECTIONS_WITH_MATH = ASYMMETRIC_COMPARISON_SECTIONS.map(
	(section) =>
		section.id === "asymmetric-props"
			? {
					...section,
					rows: [
						{
							id: "math-foundation",
							feature: "Matematiksel Dayanak",
							hint: "Formülleri görmek için tıklayın",
							values: {
								ecdh: {
									value: ASYMMETRIC_MATH_FOUNDATIONS.ecdh.label,
									content: (
										<MathFormulaHoverCard
											info={ASYMMETRIC_MATH_FOUNDATIONS.ecdh}
										/>
									),
								},
								kyber: {
									value: ASYMMETRIC_MATH_FOUNDATIONS.kyber.label,
									content: (
										<MathFormulaHoverCard
											info={ASYMMETRIC_MATH_FOUNDATIONS.kyber}
										/>
									),
								},
								dh: {
									value: ASYMMETRIC_MATH_FOUNDATIONS.dh.label,
									content: (
										<MathFormulaHoverCard
											info={ASYMMETRIC_MATH_FOUNDATIONS.dh}
										/>
									),
								},
								rsa: {
									value: ASYMMETRIC_MATH_FOUNDATIONS.rsa.label,
									content: (
										<MathFormulaHoverCard
											info={ASYMMETRIC_MATH_FOUNDATIONS.rsa}
										/>
									),
								},
							},
						},
						...section.rows,
					],
				}
			: section,
);

export function AlgorithmComparisonSection() {
	return (
		<section
			id="yontemler"
			className={`${PAGE_CONTAINER} scroll-mt-20 py-20 md:py-24`}
		>
			<div className="mb-10 max-w-2xl space-y-2.5">
				<h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
					Asimetrik ve Simetrik Algoritma Karşılaştırması
				</h2>
				<p className="text-base leading-relaxed text-pretty text-muted-foreground">
					Tüm ölçümler proje içindeki @kripto/crypto benchmark paketinden
					alınmıştır.
				</p>
			</div>

			<Tabs defaultValue="asymmetric">
				<TabsList>
					<TabsTrigger value="asymmetric">
						Asimetrik (Anahtar Değişimi)
					</TabsTrigger>
					<TabsTrigger value="symmetric">Simetrik (AES-128-CBC)</TabsTrigger>
				</TabsList>

				<TabsContent value="asymmetric" className="mt-6">
					<ComparisonTable
						className="[&>div]:!max-w-none [&>div]:!px-0 [&>div]:!py-0"
						title=""
						description="Her yöntem anahtar türetme (HKDF-SHA256) ile 128-bit AES oturum anahtarı üretir."
						columns={ASYMMETRIC_COMPARISON_COLUMNS}
						sections={ASYMMETRIC_SECTIONS_WITH_MATH}
					/>
				</TabsContent>

				<TabsContent value="symmetric" className="mt-6">
					<ComparisonTable
						className="[&>div]:!max-w-none [&>div]:!px-0 [&>div]:!py-0"
						title=""
						description="Aynı anahtar ve başlangıç değeri (IV) ile bayt düzeyinde özdeş çıktı üreten iki AES-128-CBC motoru."
						columns={SYMMETRIC_COMPARISON_COLUMNS}
						sections={SYMMETRIC_COMPARISON_SECTIONS}
					/>
				</TabsContent>
			</Tabs>
		</section>
	);
}
