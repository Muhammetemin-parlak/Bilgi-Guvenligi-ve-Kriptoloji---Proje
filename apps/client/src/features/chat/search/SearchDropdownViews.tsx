import {
	Calendar,
	Check,
	FileText,
	Film,
	Image,
	Link2,
	Paperclip,
	Search,
	SlidersHorizontal,
	User,
	Volume2,
} from "lucide-react";
import type { ReactNode } from "react";
import { Avatar, ScrollArea } from "@/components/ui";
import type { RoomMember } from "@/types/domain";
import {
	type DateFilterKey,
	FILTER_KEY_LABELS,
	MEDIA_CONTENT_LABELS,
	type MediaContentType,
	normalizeTr,
	type SearchFilterKey,
	type SearchFilters,
} from "./search-filters";
import {
	SearchDropdownOption,
	SearchSubmenuBackButton,
} from "./SearchDropdownPrimitives";

export const ROOT_FILTER_ROWS: Array<{
	key: SearchFilterKey;
	title: string;
	hint: string;
	icon: typeof User;
}> = [
	{
		key: "from",
		title: "Belirli bir kullanıcıdan",
		hint: "gönderen: kullanıcı",
		icon: User,
	},
	{
		key: "has",
		title: "Belirli bir veri türü içerir",
		hint: "içerir: dosya, resim, video, ses, bağlantı",
		icon: Paperclip,
	},
	{
		key: "before",
		title: "Belirli bir tarihten önce",
		hint: "önce: YYYY-AA-GG",
		icon: Calendar,
	},
	{
		key: "during",
		title: "Belirli bir tarihte",
		hint: "sırasında: YYYY-AA-GG",
		icon: Calendar,
	},
	{
		key: "after",
		title: "Belirli bir tarihten sonra",
		hint: "sonra: YYYY-AA-GG",
		icon: Calendar,
	},
];

function getMediaIcon(type: MediaContentType) {
	switch (type) {
		case "image":
			return Image;
		case "video":
			return Film;
		case "link":
			return Link2;
		case "file":
			return FileText;
		case "sound":
			return Volume2;
	}
}

export interface RootFilterMenuViewProps {
	listboxId: string;
	activeOptionId: string | undefined;
	activeHighlightSpan: ReactNode;
	onOptionPointerMove: (optionId: string, isActive: boolean) => void;
	onEnterFilterKey: (key: SearchFilterKey) => void;
	onOpenDrawer: () => void;
}

export function RootFilterMenuView({
	listboxId,
	activeOptionId,
	activeHighlightSpan,
	onOptionPointerMove,
	onEnterFilterKey,
	onOpenDrawer,
}: RootFilterMenuViewProps) {
	return (
		<div
			id={listboxId}
			role="listbox"
			aria-label="Filtreler"
			data-search-list="root"
			className="relative space-y-0.5"
		>
			<div className="px-2 py-1 text-[13px] font-semibold text-muted-foreground">
				Filtreler
			</div>

			{ROOT_FILTER_ROWS.map((row) => {
				const RowIcon = row.icon;
				const optionId = `root-${row.key}`;
				return (
					<SearchDropdownOption
						key={row.key}
						optionId={optionId}
						isActive={activeOptionId === optionId}
						activeHighlightSpan={activeHighlightSpan}
						onOptionPointerMove={onOptionPointerMove}
						onSelect={() => onEnterFilterKey(row.key)}
						className="items-start"
						contentClassName="items-start"
					>
						<RowIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
						<span className="min-w-0 flex-1">
							<span className="block text-[13px] font-medium leading-snug text-foreground">
								{row.title}
							</span>
							<span className="block text-[13px] leading-snug text-muted-foreground">
								{row.hint}
							</span>
						</span>
					</SearchDropdownOption>
				);
			})}

			<div className="my-1.5 border-t border-border" />

			<SearchDropdownOption
				optionId="root-more"
				isActive={activeOptionId === "root-more"}
				activeHighlightSpan={activeHighlightSpan}
				onOptionPointerMove={onOptionPointerMove}
				onSelect={onOpenDrawer}
				className="items-start"
				contentClassName="items-start"
			>
				<SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
				<span className="min-w-0 flex-1">
					<span className="block text-[13px] font-medium leading-snug text-foreground">
						Daha fazla filtre
					</span>
					<span className="block text-[13px] leading-snug text-muted-foreground">
						tarih aralığı, güvenlik durumu ve fazlası
					</span>
				</span>
			</SearchDropdownOption>
		</div>
	);
}

export interface SmartAutocompleteViewProps {
	listboxId: string;
	searchQuery: string;
	filteredMembers: readonly RoomMember[];
	filteredMediaOptions: readonly MediaContentType[];
	smartDateSuggestions: readonly DateFilterKey[];
	activeOptionId: string | undefined;
	activeHighlightSpan: ReactNode;
	onOptionPointerMove: (optionId: string, isActive: boolean) => void;
	onSubmitSearch: () => void;
	onOpenDrawer: () => void;
	onSelectMember: (member: RoomMember) => void;
	onSelectMedia: (type: MediaContentType) => void;
	onSelectSmartDate: (dateKey: DateFilterKey) => void;
}

export function SmartAutocompleteView({
	listboxId,
	searchQuery,
	filteredMembers,
	filteredMediaOptions,
	smartDateSuggestions,
	activeOptionId,
	activeHighlightSpan,
	onOptionPointerMove,
	onSubmitSearch,
	onOpenDrawer,
	onSelectMember,
	onSelectMedia,
	onSelectSmartDate,
}: SmartAutocompleteViewProps) {
	return (
		<ScrollArea
			className="max-h-80"
			label="Arama önerileri"
			viewportClassName="pr-1"
		>
			<div
				id={listboxId}
				role="listbox"
				aria-label="Arama önerileri"
				data-search-list="smart"
				className="relative space-y-1"
			>
				<SearchDropdownOption
					optionId="smart-search"
					isActive={activeOptionId === "smart-search"}
					activeHighlightSpan={activeHighlightSpan}
					onOptionPointerMove={onOptionPointerMove}
					onSelect={onSubmitSearch}
					className="py-2"
					contentClassName="min-w-0"
				>
					<Search className="h-4 w-4 shrink-0 text-primary" />
					<span className="min-w-0 truncate">
						<span className="font-semibold text-foreground">
							&ldquo;{searchQuery.trim()}&rdquo;
						</span>{" "}
						<span className="text-muted-foreground">için ara</span>
					</span>
				</SearchDropdownOption>

				<SearchDropdownOption
					optionId="smart-more"
					isActive={activeOptionId === "smart-more"}
					activeHighlightSpan={activeHighlightSpan}
					onOptionPointerMove={onOptionPointerMove}
					onSelect={onOpenDrawer}
					className="py-2"
				>
					<SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
					<span className="font-medium text-foreground">
						Arama filtresi ekle
					</span>
				</SearchDropdownOption>

				{filteredMembers.length > 0 ? (
					<div className="pt-1">
						<div className="border-t border-border px-2 pb-1 pt-2 text-[13px] font-semibold text-muted-foreground">
							Gönderen
						</div>
						{filteredMembers.slice(0, 4).map((member) => {
							const optionId = `smart-from-${member.clientId}`;
							return (
								<SearchDropdownOption
									key={member.clientId}
									optionId={optionId}
									isActive={activeOptionId === optionId}
									activeHighlightSpan={activeHighlightSpan}
									onOptionPointerMove={onOptionPointerMove}
									onSelect={() => onSelectMember(member)}
									contentClassName="min-w-0 flex-1"
								>
									<Avatar name={member.name} size="sm" />
									<span className="min-w-0 flex-1">
										<span className="block truncate text-[13px] font-medium text-foreground">
											{member.name}
										</span>
										<span className="block truncate text-[13px] text-muted-foreground">
											gönderen: {member.name}
										</span>
									</span>
								</SearchDropdownOption>
							);
						})}
					</div>
				) : null}

				{filteredMediaOptions.length > 0 ? (
					<div className="pt-1">
						<div className="border-t border-border px-2 pb-1 pt-2 text-[13px] font-semibold text-muted-foreground">
							İçerir
						</div>
						{filteredMediaOptions.map((type) => {
							const MediaIcon = getMediaIcon(type);
							const optionId = `smart-has-${type}`;
							return (
								<SearchDropdownOption
									key={type}
									optionId={optionId}
									isActive={activeOptionId === optionId}
									activeHighlightSpan={activeHighlightSpan}
									onOptionPointerMove={onOptionPointerMove}
									onSelect={() => onSelectMedia(type)}
								>
									<MediaIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
									<span className="text-muted-foreground">içerir:</span>
									<span className="font-medium text-foreground">
										{MEDIA_CONTENT_LABELS[type]}
									</span>
								</SearchDropdownOption>
							);
						})}
					</div>
				) : null}

				{smartDateSuggestions.length > 0 ? (
					<div className="pt-1">
						<div className="border-t border-border px-2 pb-1 pt-2 text-[13px] font-semibold text-muted-foreground">
							Tarih
						</div>
						{smartDateSuggestions.map((dateKey) => {
							const optionId = `smart-date-${dateKey}`;
							return (
								<SearchDropdownOption
									key={dateKey}
									optionId={optionId}
									isActive={activeOptionId === optionId}
									activeHighlightSpan={activeHighlightSpan}
									onOptionPointerMove={onOptionPointerMove}
									onSelect={() => onSelectSmartDate(dateKey)}
								>
									<Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
									<span className="font-medium text-foreground">
										{FILTER_KEY_LABELS[dateKey]}:
									</span>
									<span className="text-muted-foreground">tarih seçin</span>
								</SearchDropdownOption>
							);
						})}
					</div>
				) : null}
			</div>
		</ScrollArea>
	);
}

export interface FromSubmenuViewProps {
	listboxId: string;
	searchFilters: SearchFilters;
	filteredMembers: readonly RoomMember[];
	activeOptionId: string | undefined;
	activeHighlightSpan: ReactNode;
	onOptionPointerMove: (optionId: string, isActive: boolean) => void;
	onSelectMember: (member: RoomMember) => void;
	onBackFromSubmenu: () => void;
}

export function FromSubmenuView({
	listboxId,
	searchFilters,
	filteredMembers,
	activeOptionId,
	activeHighlightSpan,
	onOptionPointerMove,
	onSelectMember,
	onBackFromSubmenu,
}: FromSubmenuViewProps) {
	return (
		<div className="space-y-1.5">
			<SearchSubmenuBackButton
				label="Gönderen kullanıcı seçin"
				onBack={onBackFromSubmenu}
			/>

			<ScrollArea
				className="max-h-60"
				label="Üye listesi"
				viewportClassName="pr-1"
			>
				<div
					id={listboxId}
					role="listbox"
					aria-label="Gönderen kullanıcı seçin"
					data-search-list="from"
					className="relative space-y-0.5"
				>
					{filteredMembers.length > 0 ? (
						filteredMembers.map((member) => {
							const optionId = `from-${member.clientId}`;
							const normalizedMemberName = normalizeTr(member.name);
							const isSelected = searchFilters.from.some(
								(item) => normalizeTr(item) === normalizedMemberName,
							);
							return (
								<SearchDropdownOption
									key={member.clientId}
									optionId={optionId}
									isActive={activeOptionId === optionId}
									activeHighlightSpan={activeHighlightSpan}
									onOptionPointerMove={onOptionPointerMove}
									onSelect={() => onSelectMember(member)}
									className="justify-between gap-2"
									contentClassName="justify-between gap-2"
								>
									<span className="flex min-w-0 items-center gap-2">
										<Avatar name={member.name} size="sm" />
										<span className="truncate font-medium text-foreground">
											{member.name}
										</span>
									</span>
									{isSelected ? (
										<Check className="h-4 w-4 shrink-0 text-primary" />
									) : null}
								</SearchDropdownOption>
							);
						})
					) : (
						<div className="px-2 py-3 text-center text-[13px] text-muted-foreground">
							Eşleşen kullanıcı bulunamadı.
						</div>
					)}
				</div>
			</ScrollArea>
		</div>
	);
}

export interface HasSubmenuViewProps {
	listboxId: string;
	searchFilters: SearchFilters;
	filteredMediaOptions: readonly MediaContentType[];
	activeOptionId: string | undefined;
	activeHighlightSpan: ReactNode;
	onOptionPointerMove: (optionId: string, isActive: boolean) => void;
	onSelectMedia: (type: MediaContentType) => void;
	onBackFromSubmenu: () => void;
}

export function HasSubmenuView({
	listboxId,
	searchFilters,
	filteredMediaOptions,
	activeOptionId,
	activeHighlightSpan,
	onOptionPointerMove,
	onSelectMedia,
	onBackFromSubmenu,
}: HasSubmenuViewProps) {
	return (
		<div className="space-y-1">
			<SearchSubmenuBackButton
				label="Mesaj İçeriği"
				onBack={onBackFromSubmenu}
			/>

			<div
				id={listboxId}
				role="listbox"
				aria-label="Mesaj İçeriği"
				data-search-list="has"
				className="relative space-y-0.5"
			>
				{filteredMediaOptions.length > 0 ? (
					filteredMediaOptions.map((type) => {
						const MediaIcon = getMediaIcon(type);
						const optionId = `has-${type}`;
						const isSelected = searchFilters.has.includes(type);
						return (
							<SearchDropdownOption
								key={type}
								optionId={optionId}
								isActive={activeOptionId === optionId}
								activeHighlightSpan={activeHighlightSpan}
								onOptionPointerMove={onOptionPointerMove}
								onSelect={() => onSelectMedia(type)}
								className="justify-between gap-2"
								contentClassName="justify-between gap-2"
							>
								<span className="flex items-center gap-2.5 font-medium text-foreground">
									<MediaIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
									<span>{MEDIA_CONTENT_LABELS[type]}</span>
								</span>
								{isSelected ? (
									<Check className="h-4 w-4 shrink-0 text-primary" />
								) : null}
							</SearchDropdownOption>
						);
					})
				) : (
					<div className="px-2 py-3 text-center text-[13px] text-muted-foreground">
						Eşleşen içerik türü yok.
					</div>
				)}
			</div>
		</div>
	);
}
