import { z } from "zod";
import { KEY_EXCHANGE_METHODS, SECURITY_MODES } from "./session.ts";

export const ROOM_VISIBILITIES = ["public", "private"] as const;
export type RoomVisibility = (typeof ROOM_VISIBILITIES)[number];

export const ROOM_BANNER_PRESETS = [
  "indigo",
  "emerald",
  "amber",
  "rose",
  "sky",
] as const;
export type RoomBannerPreset = (typeof ROOM_BANNER_PRESETS)[number];

export const roomJoinCodeSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  createdAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative().nullable(),
});
export type RoomJoinCode = z.infer<typeof roomJoinCodeSchema>;

export const roomSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  banner: z.enum(ROOM_BANNER_PRESETS).optional(),
  bannerImageUrl: z.string().optional(),
  visibility: z.enum(ROOM_VISIBILITIES),
  mode: z.enum(SECURITY_MODES),
  ttlMs: z.number().positive().nullable().optional(),
  ownerId: z.string().min(1),
  bannedClientIds: z.array(z.string().min(1)),
  memberCount: z.number().int().nonnegative(),
  joinCode: z.string().optional(),
  joinCodes: z.array(roomJoinCodeSchema).optional(),
  createdAt: z.number().int().nonnegative(),
});
export type RoomSummary = z.infer<typeof roomSummarySchema>;

export const roomMemberSchema = z.object({
  clientId: z.string().min(1),
  name: z.string().min(1),
  avatarUrl: z.string().optional(),
  secure: z.boolean(),
  method: z.enum(KEY_EXCHANGE_METHODS).nullable(),
  online: z.boolean(),
  publicKeyBase64: z.string().min(1).optional(),
});
export type RoomMember = z.infer<typeof roomMemberSchema>;

export const roomListPayloadSchema = z.object({});
export type RoomListPayload = z.infer<typeof roomListPayloadSchema>;

export const roomCreatePayloadSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().optional(),
  visibility: z.enum(ROOM_VISIBILITIES),
  mode: z.enum(SECURITY_MODES),
  banner: z.enum(ROOM_BANNER_PRESETS).optional(),
  bannerImageUrl: z.string().optional(),
  ttlMs: z.number().positive().nullable().optional(),
});
export type RoomCreatePayload = z.infer<typeof roomCreatePayloadSchema>;

export const roomUpdatePayloadSchema = z.object({
  roomId: z.string().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().optional(),
  visibility: z.enum(ROOM_VISIBILITIES).optional(),
  mode: z.enum(SECURITY_MODES).optional(),
  banner: z.enum(ROOM_BANNER_PRESETS).optional(),
  bannerImageUrl: z.string().nullable().optional(),
  ttlMs: z.number().positive().nullable().optional(),
});
export type RoomUpdatePayload = z.infer<typeof roomUpdatePayloadSchema>;

export const roomJoinPayloadSchema = z
  .object({
    roomId: z.string().min(1).optional(),
    joinCode: z.string().nullable().optional(),
  })
  .refine(
    (data) => Boolean(data.roomId?.trim() || data.joinCode?.trim()),
    "roomId veya joinCode gereklidir.",
  );
export type RoomJoinPayload = z.infer<typeof roomJoinPayloadSchema>;

export const roomLeavePayloadSchema = z.object({
  roomId: z.string().min(1),
});
export type RoomLeavePayload = z.infer<typeof roomLeavePayloadSchema>;

export const roomDestroyPayloadSchema = z.object({
  roomId: z.string().min(1),
  reason: z.string().nullable().optional(),
});
export type RoomDestroyPayload = z.infer<typeof roomDestroyPayloadSchema>;

export const roomCodeCreatePayloadSchema = z.object({
  roomId: z.string().min(1),
  ttlMs: z.number().positive().nullable().optional(),
});
export type RoomCodeCreatePayload = z.infer<typeof roomCodeCreatePayloadSchema>;

export const roomCodeRevokePayloadSchema = z.object({
  roomId: z.string().min(1),
  codeId: z.string().min(1),
});
export type RoomCodeRevokePayload = z.infer<typeof roomCodeRevokePayloadSchema>;

export const roomKickPayloadSchema = z.object({
  roomId: z.string().min(1),
  clientId: z.string().min(1),
});
export type RoomKickPayload = z.infer<typeof roomKickPayloadSchema>;

export const roomBanPayloadSchema = z.object({
  roomId: z.string().min(1),
  clientId: z.string().min(1),
});
export type RoomBanPayload = z.infer<typeof roomBanPayloadSchema>;

export const roomPreviewPayloadSchema = z.object({
  roomId: z.string().min(1),
  joinCode: z.string().nullable().optional(),
});
export type RoomPreviewPayload = z.infer<typeof roomPreviewPayloadSchema>;

export const roomPreviewSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  banner: z.enum(ROOM_BANNER_PRESETS).optional(),
  bannerImageUrl: z.string().optional(),
  visibility: z.enum(ROOM_VISIBILITIES),
  mode: z.enum(SECURITY_MODES),
  memberCount: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative(),
});
export type RoomPreviewSummary = z.infer<typeof roomPreviewSummarySchema>;

export const roomPreviewResultSchema = z.object({
  exists: z.boolean(),
  roomId: z.string().min(1),
  visibility: z.enum(ROOM_VISIBILITIES).optional(),
  requiresCode: z.boolean(),
  codeValid: z.boolean(),
  banned: z.boolean(),
  alreadyMember: z.boolean(),
  isOwner: z.boolean(),
  room: roomPreviewSummarySchema.optional(),
});
export type RoomPreviewResult = z.infer<typeof roomPreviewResultSchema>;
