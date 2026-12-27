import { z } from "zod";
import {
  ALLOWED_MIME_TYPES,
  DEFAULT_MAX_UPLOAD_BYTES,
  MAX_BIO_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_GROUP_MEMBERS,
  MAX_GROUP_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
} from "@/lib/constants";

/** Normalize + validate a username: lowercase, trimmed, [a-z0-9_]. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(MIN_USERNAME_LENGTH, `Username must be at least ${MIN_USERNAME_LENGTH} characters.`)
  .max(MAX_USERNAME_LENGTH, `Username must be at most ${MAX_USERNAME_LENGTH} characters.`)
  .regex(
    /^[a-z0-9_]+$/,
    "Username may only contain lowercase letters, numbers, and underscores.",
  );

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Display name is required.")
  .max(MAX_DISPLAY_NAME_LENGTH, `Display name must be at most ${MAX_DISPLAY_NAME_LENGTH} characters.`);

export const bioSchema = z
  .string()
  .trim()
  .max(MAX_BIO_LENGTH, `Bio must be at most ${MAX_BIO_LENGTH} characters.`)
  .optional()
  .or(z.literal(""));

export const signUpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
  username: usernameSchema,
  displayName: displayNameSchema,
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters."),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const updateProfileSchema = z.object({
  displayName: displayNameSchema,
  bio: bioSchema,
  avatarUrl: z.string().url("Invalid avatar URL.").optional().or(z.literal("")),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const createDirectConversationSchema = z.object({
  username: usernameSchema,
});
export type CreateDirectConversationInput = z.infer<
  typeof createDirectConversationSchema
>;

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Group name is required.")
    .max(MAX_GROUP_NAME_LENGTH, `Group name must be at most ${MAX_GROUP_NAME_LENGTH} characters.`),
  memberUsernames: z
    .array(usernameSchema)
    .min(1, "Add at least one member.")
    .max(MAX_GROUP_MEMBERS, `A group can have at most ${MAX_GROUP_MEMBERS} members.`),
});
export type CreateGroupInput = z.infer<typeof createGroupSchema>;

export const memberUsernamesSchema = z.object({
  memberUsernames: z
    .array(usernameSchema)
    .min(1, "Add at least one member.")
    .max(MAX_GROUP_MEMBERS, `A group can have at most ${MAX_GROUP_MEMBERS} members.`),
});

export const renameGroupSchema = z.object({
  conversationId: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, "Group name is required.")
    .max(MAX_GROUP_NAME_LENGTH),
});

export const removeMemberSchema = z.object({
  conversationId: z.string().uuid(),
  userId: z.string().uuid(),
});

export const sendMessageSchema = z.object({
  conversationId: z.string().uuid(),
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(MAX_MESSAGE_LENGTH, `Message must be at most ${MAX_MESSAGE_LENGTH} characters.`),
});
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const editMessageSchema = z.object({
  messageId: z.string().uuid(),
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(MAX_MESSAGE_LENGTH),
});

export const deleteMessageSchema = z.object({
  messageId: z.string().uuid(),
});

export const callStartSchema = z.object({
  conversationId: z.string().uuid(),
  type: z.enum(["audio", "video"]),
});

export const callActionSchema = z.object({
  callId: z.string().uuid(),
  action: z.enum(["join", "leave", "decline"]),
});

/** Validate a client-supplied file upload request against our safe list. */
export const attachmentMetaSchema = z.object({
  conversationId: z.string().uuid(),
  // The real path is built server-side; we only accept the metadata the
  // client reports and re-validate media type + size here and on upload.
  fileName: z.string().min(1).max(260),
  contentType: z
    .string()
    .refine(
      (ct) => (ALLOWED_MIME_TYPES as readonly string[]).includes(ct.split(";")[0]?.trim().toLowerCase() ?? ""),
      "File type not allowed.",
    ),
  sizeBytes: z
    .number()
    .int()
    .nonnegative()
    .max(DEFAULT_MAX_UPLOAD_BYTES, "File exceeds the maximum allowed size."),
});

export type AttachmentMeta = z.infer<typeof attachmentMetaSchema>;
