import type { KeyExchangeMethod } from "@kripto/protocol";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import {
	setSecurityCenterOpen,
	workspaceUiStore,
} from "@/app/workspace-ui-store";
import {
	Drawer,
	DrawerContent,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/components/ui";
import { useActiveRoomId } from "@/hooks";
import { sessionStore } from "../store/session-store";
import { SecurityIdentitiesTab } from "./SecurityIdentitiesTab";
import { SecuritySettingsTab } from "./SecuritySettingsTab";

export interface SecurityCenterDrawerProps {
	onKeyExchangeMethodConfirmed?: (
		roomId: string,
		method: KeyExchangeMethod,
	) => void;
	onKeyRefreshed?: (roomId: string, method: KeyExchangeMethod) => void;
}

type SecurityCenterTab = "settings" | "identities";

export function SecurityCenterDrawer({
	onKeyExchangeMethodConfirmed,
	onKeyRefreshed,
}: SecurityCenterDrawerProps = {}) {
	const open = useSelector(
		workspaceUiStore,
		(state) => state.isSecurityCenterOpen,
	);
	const status = useSelector(sessionStore, (state) => state.status);
	const mode = useSelector(sessionStore, (state) => state.mode);
	const method = useSelector(sessionStore, (state) => state.method);
	const aesEngine = useSelector(sessionStore, (state) => state.aesEngine);
	const metrics = useSelector(sessionStore, (state) => state.metrics);
	const handshakeCount = useSelector(
		sessionStore,
		(state) => state.handshakeCount,
	);
	const lastHandshakeAt = useSelector(
		sessionStore,
		(state) => state.lastHandshakeAt,
	);
	const sessionKeyHex = useSelector(
		sessionStore,
		(state) => state.sessionKeyHex,
	);
	const serverTrust = useSelector(sessionStore, (state) => state.serverTrust);
	const handshakeError = useSelector(
		sessionStore,
		(state) => state.handshakeError,
	);
	const keyFingerprintHex = useSelector(
		sessionStore,
		(state) => state.keyFingerprintHex,
	);
	const publicKeyBase64 = useSelector(
		sessionStore,
		(state) => state.publicKeyBase64,
	);

	const activeRoomId = useActiveRoomId();
	const [activeTab, setActiveTab] = useState<SecurityCenterTab>("settings");

	return (
		<Drawer open={open} onOpenChange={setSecurityCenterOpen}>
			<DrawerContent
				side="right"
				title="Güvenlik Merkezi"
				description="Oturum şifrelemesi, anahtar değişimi ve kimlik doğrulama."
			>
				<Tabs
					value={activeTab}
					onValueChange={(next) => setActiveTab(next as SecurityCenterTab)}
				>
					<TabsList>
						<TabsTrigger value="settings">Ayarlar</TabsTrigger>
						<TabsTrigger value="identities">Kimlikler</TabsTrigger>
					</TabsList>

					<TabsContent value="settings">
						<SecuritySettingsTab
							drawerOpen={open}
							mode={mode}
							method={method}
							aesEngine={aesEngine}
							isHandshaking={status === "handshaking"}
							activeRoomId={activeRoomId}
							sessionKeyHex={sessionKeyHex}
							handshakeCount={handshakeCount}
							lastHandshakeAt={lastHandshakeAt}
							metrics={metrics}
							onKeyExchangeMethodConfirmed={onKeyExchangeMethodConfirmed}
							onKeyRefreshed={onKeyRefreshed}
						/>
					</TabsContent>

					<TabsContent value="identities">
						<SecurityIdentitiesTab
							serverTrust={serverTrust}
							handshakeError={handshakeError}
							keyFingerprintHex={keyFingerprintHex}
							publicKeyBase64={publicKeyBase64}
						/>
					</TabsContent>
				</Tabs>
			</DrawerContent>
		</Drawer>
	);
}
