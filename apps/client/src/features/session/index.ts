export {
	AvatarUploadDropzone,
	type AvatarUploadDropzoneProps,
} from "./components/AvatarUploadDropzone";
export { ProfileDrawer } from "./components/ProfileDrawer";
export {
	SecurityCenterDrawer,
	type SecurityCenterDrawerProps,
} from "./components/SecurityCenterDrawer";
export {
	SidebarUserCard,
	type SidebarUserCardProps,
} from "./components/SidebarUserCard";
export {
	AVATAR_CONFIG,
	type CompressedAvatarResult,
	processAndCompressAvatar,
} from "./lib/avatar-compression";
export {
	isCurrentUserRoomFounder,
	isMemberRoomFounder,
	isRoomFounder,
	isSelfClientId,
	isSelfMember,
	resolveClientDisplayName,
} from "./lib/identity";
export {
	applySessionPreferences,
	cancelPendingHandshake,
	completeSetup,
	connectSession,
	connectTransportOnly,
	disconnectSession,
	ensureSessionHandshake,
	isSetupComplete,
	requestKeyExchange,
	type SessionState,
	sessionStore,
	setAesEngine,
	setAvatarUrl,
	setDisplayName,
	setHandshakeMetrics,
	setKeyExchangeMethod,
	setSecurityMode,
	setSessionStatus,
} from "./store/session-store";
