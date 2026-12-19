export type FileCategory =
	| "image"
	| "video"
	| "audio"
	| "spreadsheet"
	| "archive"
	| "code"
	| "document"
	| "file";

export const EXTENSION_MIME_MAP: Record<string, string> = {
	// Images
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	jfif: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	svg: "image/svg+xml",
	svgz: "image/svg+xml",
	bmp: "image/bmp",
	ico: "image/x-icon",
	avif: "image/avif",
	heic: "image/heic",
	heif: "image/heif",
	tiff: "image/tiff",
	tif: "image/tiff",
	raw: "image/x-raw",
	cr2: "image/x-canon-cr2",
	nef: "image/x-nikon-nef",
	arw: "image/x-sony-arw",
	dng: "image/x-adobe-dng",
	psd: "image/vnd.adobe.photoshop",
	ai: "application/postscript",
	eps: "application/postscript",
	jxl: "image/jxl",

	// Video
	mp4: "video/mp4",
	mov: "video/quicktime",
	mkv: "video/x-matroska",
	webm: "video/webm",
	avi: "video/x-msvideo",
	wmv: "video/x-ms-wmv",
	flv: "video/x-flv",
	m4v: "video/x-m4v",
	"3gp": "video/3gpp",
	"3g2": "video/3gpp2",
	ogv: "video/ogg",
	mts: "video/mp2t",
	m2ts: "video/mp2t",
	vob: "video/x-ms-vob",
	asf: "video/x-ms-asf",
	rm: "application/vnd.rn-realmedia",
	rmvb: "application/vnd.rn-realmedia",

	// Audio
	mp3: "audio/mpeg",
	wav: "audio/wav",
	ogg: "audio/ogg",
	oga: "audio/ogg",
	flac: "audio/flac",
	m4a: "audio/mp4",
	aac: "audio/aac",
	wma: "audio/x-ms-wma",
	opus: "audio/opus",
	aiff: "audio/x-aiff",
	aif: "audio/x-aiff",
	mid: "audio/midi",
	midi: "audio/midi",
	amr: "audio/amr",
	ape: "audio/x-ape",
	alac: "audio/alac",
	mka: "audio/x-matroska",

	// Documents & Presentations
	pdf: "application/pdf",
	doc: "application/msword",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	dot: "application/msword",
	dotx: "application/vnd.openxmlformats-officedocument.wordprocessingml.template",
	txt: "text/plain",
	rtf: "application/rtf",
	odt: "application/vnd.oasis.opendocument.text",
	ott: "application/vnd.oasis.opendocument.text-template",
	md: "text/markdown",
	markdown: "text/markdown",
	ppt: "application/vnd.ms-powerpoint",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	pot: "application/vnd.ms-powerpoint",
	potx: "application/vnd.openxmlformats-officedocument.presentationml.template",
	pps: "application/vnd.ms-powerpoint",
	ppsx: "application/vnd.openxmlformats-officedocument.presentationml.slideshow",
	odp: "application/vnd.oasis.opendocument.presentation",
	key: "application/x-iwork-keynote-sffkey",
	pages: "application/x-iwork-pages-sffpages",
	epub: "application/epub+zip",
	mobi: "application/x-mobipocket-ebook",
	tex: "application/x-tex",
	log: "text/plain",

	// Spreadsheets & Tabular Data
	xls: "application/vnd.ms-excel",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
	xlsb: "application/vnd.ms-excel.sheet.binary.macroEnabled.12",
	xlt: "application/vnd.ms-excel",
	xltx: "application/vnd.openxmlformats-officedocument.spreadsheetml.template",
	csv: "text/csv",
	tsv: "text/tab-separated-values",
	ods: "application/vnd.oasis.opendocument.spreadsheet",
	ots: "application/vnd.oasis.opendocument.spreadsheet-template",
	numbers: "application/x-iwork-numbers-sffnumbers",

	// Code, Structured Data & Config
	ts: "text/typescript",
	tsx: "text/typescript",
	js: "text/javascript",
	jsx: "text/javascript",
	mjs: "text/javascript",
	cjs: "text/javascript",
	json: "application/json",
	json5: "application/json5",
	jsonc: "application/json",
	yaml: "text/yaml",
	yml: "text/yaml",
	toml: "application/toml",
	ini: "text/plain",
	cfg: "text/plain",
	conf: "text/plain",
	env: "text/plain",
	xml: "application/xml",
	html: "text/html",
	htm: "text/html",
	xhtml: "application/xhtml+xml",
	css: "text/css",
	scss: "text/x-scss",
	sass: "text/x-sass",
	less: "text/x-less",
	sql: "application/sql",
	py: "text/x-python",
	pyw: "text/x-python",
	ipynb: "application/x-ipynb+json",
	java: "text/x-java-source",
	class: "application/java-vm",
	c: "text/x-c",
	h: "text/x-c",
	cpp: "text/x-c++",
	cc: "text/x-c++",
	cxx: "text/x-c++",
	hpp: "text/x-c++",
	hxx: "text/x-c++",
	cs: "text/x-csharp",
	rs: "text/rust",
	go: "text/x-go",
	php: "application/x-httpd-php",
	rb: "text/x-ruby",
	sh: "application/x-sh",
	bash: "application/x-sh",
	zsh: "application/x-sh",
	bat: "application/x-bat",
	cmd: "application/x-bat",
	ps1: "application/x-powershell",
	psm1: "application/x-powershell",
	kt: "text/x-kotlin",
	kts: "text/x-kotlin",
	swift: "text/x-swift",
	dart: "application/dart",
	lua: "text/x-lua",
	r: "text/x-r",
	scala: "text/x-scala",
	graphql: "application/graphql",
	gql: "application/graphql",
	dockerfile: "text/x-dockerfile",
	proto: "text/x-protobuf",
	vue: "text/x-vue",
	svelte: "text/x-svelte",
	wasm: "application/wasm",
	pl: "text/x-perl",
	pm: "text/x-perl",
	asm: "text/x-asm",
	s: "text/x-asm",
	diff: "text/x-diff",
	patch: "text/x-diff",

	// Archives & Compression
	zip: "application/zip",
	tar: "application/x-tar",
	gz: "application/gzip",
	gzip: "application/gzip",
	tgz: "application/gzip",
	bz2: "application/x-bzip2",
	tbz2: "application/x-bzip2",
	xz: "application/x-xz",
	txz: "application/x-xz",
	rar: "application/x-rar-compressed",
	"7z": "application/x-7z-compressed",
	zst: "application/zstd",
	cab: "application/vnd.ms-cab-compressed",
	deb: "application/vnd.debian.binary-package",
	rpm: "application/x-rpm",
	jar: "application/java-archive",
	war: "application/java-archive",
	ear: "application/java-archive",

	// Disk Images & System Binaries
	iso: "application/x-iso9660-image",
	bin: "application/octet-stream",
	dmg: "application/x-apple-diskimage",
	img: "application/octet-stream",
	vmdk: "application/x-vmdk",
	vdi: "application/x-virtualbox-vdi",
	qcow2: "application/x-qemu-disk",
	exe: "application/x-msdownload",
	msi: "application/x-msi",
	apk: "application/vnd.android.package-archive",
	ipa: "application/octet-stream",
	app: "application/octet-stream",
	so: "application/octet-stream",
	dylib: "application/octet-stream",
	dll: "application/octet-stream",
};

export const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
	"png",
	"jpg",
	"jpeg",
	"jfif",
	"gif",
	"webp",
	"svg",
	"svgz",
	"avif",
	"bmp",
	"ico",
	"heic",
	"heif",
	"tiff",
	"tif",
	"raw",
	"cr2",
	"nef",
	"arw",
	"dng",
	"psd",
	"jxl",
]);

export const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set([
	"mp4",
	"webm",
	"mov",
	"mkv",
	"avi",
	"m4v",
	"ogv",
	"wmv",
	"flv",
	"3gp",
	"3g2",
	"mts",
	"m2ts",
	"vob",
	"asf",
	"rm",
	"rmvb",
]);

export const SOUND_EXTENSIONS: ReadonlySet<string> = new Set([
	"mp3",
	"wav",
	"ogg",
	"m4a",
	"flac",
	"aac",
	"opus",
	"weba",
	"oga",
	"wma",
	"aiff",
	"aif",
	"mid",
	"midi",
	"amr",
	"ape",
	"alac",
	"mka",
]);

const SPREADSHEET_EXTENSIONS = new Set([
	"xls",
	"xlsx",
	"xlsm",
	"xlsb",
	"xlt",
	"xltx",
	"csv",
	"tsv",
	"ods",
	"ots",
	"numbers",
]);

const ARCHIVE_EXTENSIONS = new Set([
	"zip",
	"tar",
	"7z",
	"gz",
	"rar",
	"bz2",
	"xz",
	"gzip",
	"tgz",
	"tbz2",
	"txz",
	"zst",
	"cab",
	"deb",
	"rpm",
	"jar",
	"war",
	"ear",
	"apk",
]);

const CODE_EXTENSIONS = new Set([
	"json",
	"json5",
	"jsonc",
	"ts",
	"tsx",
	"js",
	"jsx",
	"mjs",
	"cjs",
	"py",
	"rs",
	"go",
	"java",
	"c",
	"cpp",
	"h",
	"hpp",
	"cs",
	"html",
	"css",
	"scss",
	"xml",
	"xhtml",
	"htm",
	"yaml",
	"yml",
	"toml",
	"ini",
	"cfg",
	"conf",
	"env",
	"sass",
	"less",
	"sh",
	"bash",
	"zsh",
	"bat",
	"cmd",
	"ps1",
	"psm1",
	"sql",
	"php",
	"rb",
	"swift",
	"kt",
	"kts",
	"pyw",
	"ipynb",
	"class",
	"cc",
	"cxx",
	"hxx",
	"dart",
	"lua",
	"r",
	"scala",
	"graphql",
	"gql",
	"dockerfile",
	"proto",
	"vue",
	"svelte",
	"wasm",
	"pl",
	"pm",
	"asm",
	"s",
	"diff",
	"patch",
]);

const DOCUMENT_EXTENSIONS = new Set([
	"pdf",
	"doc",
	"docx",
	"odt",
	"rtf",
	"txt",
	"md",
	"markdown",
	"dot",
	"dotx",
	"ott",
	"ppt",
	"pptx",
	"pot",
	"potx",
	"pps",
	"ppsx",
	"odp",
	"key",
	"pages",
	"epub",
	"mobi",
	"tex",
	"log",
	"ai",
	"eps",
]);

export function getFileExtension(fileName: string): string {
	const lastDot = fileName.lastIndexOf(".");
	if (lastDot === -1 || lastDot === fileName.length - 1) {
		return "";
	}
	return fileName
		.slice(lastDot + 1)
		.trim()
		.toLowerCase();
}

export function deriveMimeTypeFromFilename(
	fileName: string,
	fallbackMime = "application/octet-stream",
): string {
	const ext = getFileExtension(fileName);
	if (ext) {
		return EXTENSION_MIME_MAP[ext] ?? fallbackMime;
	}

	const basename = fileName.trim().toLowerCase();
	return basename === "dockerfile"
		? EXTENSION_MIME_MAP.dockerfile
		: fallbackMime;
}

export const AUTO_DOWNLOAD_IMAGE_MAX_BYTES = 25 * 1024 * 1024;

const PREVIEWABLE_IMAGE_EXTENSIONS = new Set([
	"png",
	"jpg",
	"jpeg",
	"jfif",
	"gif",
	"webp",
	"bmp",
	"ico",
	"avif",
	"svg",
]);

const PREVIEWABLE_IMAGE_MIME_TYPES = new Set([
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"image/bmp",
	"image/x-icon",
	"image/vnd.microsoft.icon",
	"image/avif",
	"image/svg+xml",
]);

export function isImageFile(fileName: string, mimeType = ""): boolean {
	return (
		mimeType.toLowerCase().startsWith("image/") ||
		IMAGE_EXTENSIONS.has(getFileExtension(fileName))
	);
}

/**
 * Checks whether an image file can be rendered natively via `<img>` in the browser,
 * excluding non-web formats like PSD/RAW/HEIC that stay on manual download cards.
 */
export function isPreviewableImageFile(
	fileName: string,
	mimeType = "",
): boolean {
	const mime = mimeType.trim().toLowerCase();
	if (PREVIEWABLE_IMAGE_MIME_TYPES.has(mime)) {
		return true;
	}
	return PREVIEWABLE_IMAGE_EXTENSIONS.has(getFileExtension(fileName));
}

export function classifyFile(fileName: string, mimeType = ""): FileCategory {
	const ext = getFileExtension(fileName);
	const mime = mimeType.toLowerCase();

	if (isImageFile(fileName, mime)) {
		return "image";
	}
	if (mime.startsWith("video/") || VIDEO_EXTENSIONS.has(ext)) {
		return "video";
	}
	if (mime.startsWith("audio/") || SOUND_EXTENSIONS.has(ext)) {
		return "audio";
	}
	if (
		SPREADSHEET_EXTENSIONS.has(ext) ||
		mime.includes("spreadsheet") ||
		mime.includes("excel") ||
		mime.includes("csv")
	) {
		return "spreadsheet";
	}
	if (
		ARCHIVE_EXTENSIONS.has(ext) ||
		mime.includes("zip") ||
		mime.includes("compressed") ||
		mime.includes("tar") ||
		mime.includes("rar") ||
		mime.includes("7z")
	) {
		return "archive";
	}
	if (
		CODE_EXTENSIONS.has(ext) ||
		mime.includes("json") ||
		mime.includes("javascript") ||
		mime.includes("typescript") ||
		mime.includes("xml") ||
		mime.includes("yaml") ||
		mime.includes("x-sh") ||
		mime.includes("x-python")
	) {
		return "code";
	}
	if (
		DOCUMENT_EXTENSIONS.has(ext) ||
		mime.includes("pdf") ||
		mime.includes("word") ||
		mime.includes("document") ||
		mime.startsWith("text/")
	) {
		return "document";
	}
	return "file";
}
