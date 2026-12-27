import { z } from "zod";

export const googleCredentialSchema = z.object({
  credential: z.string().min(1).max(8192),
});

export const authUserSchema = z.object({
  email: z.string().email(),
  name: z.string().optional(),
  picture: z.string().url().optional(),
});

export type AuthUser = z.infer<typeof authUserSchema>;
