import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid institutional email address."),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(80, "Full name is too long."),
  email: z.string().trim().email("Enter a valid institutional email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
  role: z.enum(["STUDENT", "TEACHER"], {
    message: "Self-registration is only permitted for Student or Teacher roles.",
  }),
  usn: z
    .string()
    .trim()
    .min(4, "USN must be at least 4 characters.")
    .max(24, "USN must be at most 24 characters.")
    .regex(
      /^[A-Za-z0-9-]+$/,
      "USN may contain only letters, numbers, and hyphens (e.g. 1GD24CS001)."
    )
    .optional(),
  department: z.string().trim().min(2).max(80).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid institutional email address."),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
