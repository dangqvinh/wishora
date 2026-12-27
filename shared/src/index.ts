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

const birthdayFieldsObjectSchema = z
  .object({
    full_name: z.string().trim().min(1).max(120),
    birth_day: z.number().int().min(1).max(31),
    birth_month: z.number().int().min(1).max(12),
    birth_year: z.number().int().min(1).max(9999).nullable(),
    relationship: z.string().trim().min(1).max(80),
    note: z.string().trim().max(2000),
  })
  .strict();

type BirthdayFields = z.infer<typeof birthdayFieldsObjectSchema>;

function validateBirthdayDate(
  birthday: Pick<BirthdayFields, "birth_day" | "birth_month" | "birth_year">,
  context: z.RefinementCtx,
) {
  const validationYear = birthday.birth_year ?? 2000;
  const date = new Date(
    Date.UTC(validationYear, birthday.birth_month - 1, birthday.birth_day),
  );
  if (
    date.getUTCFullYear() !== validationYear ||
    date.getUTCMonth() !== birthday.birth_month - 1 ||
    date.getUTCDate() !== birthday.birth_day
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["birth_day"],
      message: "Ngày sinh không hợp lệ.",
    });
  }
}

export const birthdayFieldsSchema =
  birthdayFieldsObjectSchema.superRefine(validateBirthdayDate);

export const birthdayCreateSchema = birthdayFieldsObjectSchema
  .extend({ id: z.string().uuid() })
  .superRefine(validateBirthdayDate);

export const birthdayUpdateSchema = birthdayFieldsObjectSchema
  .partial()
  .extend({ version: z.number().int().min(1) })
  .strict()
  .superRefine((update, context) => {
    const changedFields = Object.keys(update).filter(
      (field) => field !== "version",
    );
    if (changedFields.length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [],
        message: "Cần cung cấp ít nhất một trường để cập nhật.",
      });
    }
  });

export const birthdayDeleteSchema = z
  .object({ version: z.number().int().min(1) })
  .strict();

export const birthdayRecordSchema = birthdayFieldsObjectSchema
  .extend({
    id: z.string().uuid(),
    created_at: z.string().datetime({ offset: true }),
    updated_at: z.string().datetime({ offset: true }),
    deleted_at: z.string().datetime({ offset: true }).nullable(),
    version: z.number().int().min(1),
    row_hash: z.string(),
    synced_hash: z.string().nullable(),
    sync_status: z.enum(["pending", "synced", "failed"]),
    retry_count: z.number().int().min(0),
    last_attempt_at: z.string().datetime({ offset: true }).nullable(),
    last_synced_at: z.string().datetime({ offset: true }).nullable(),
    sync_error: z.string().nullable(),
  })
  .superRefine(validateBirthdayDate);

export type BirthdayInput = z.infer<typeof birthdayFieldsSchema>;
export type BirthdayCreate = z.infer<typeof birthdayCreateSchema>;
export type BirthdayUpdate = z.infer<typeof birthdayUpdateSchema>;
export type BirthdayRecord = z.infer<typeof birthdayRecordSchema>;
