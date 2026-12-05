import { z } from "zod";

// Mirrors the backend rules (backend validation is the source of truth).
export const loginSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password: z.string().min(1, "Enter your password.").max(128),
});

export const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  email: z.email("Enter a valid email address.").max(254),
  password: z
    .string()
    .min(12, "Use at least 12 characters.")
    .max(128, "Use at most 128 characters."),
});

export const forgotPasswordSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
});

export const resetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(12, "Use at least 12 characters.")
      .max(128, "Use at most 128 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, {
    path: ["confirm"],
    message: "The passwords do not match.",
  });

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
export type LoginValues = z.infer<typeof loginSchema>;
export type SignupValues = z.infer<typeof signupSchema>;

/**
 * Messages for the ?error= codes the Google / GitHub callbacks can send back. Only these fixed
 * strings are ever shown: nothing from the URL is rendered as-is.
 */
export const OAUTH_ERRORS: Record<string, string> = {
  google_failed: "Google sign-in failed. Please try again.",
  google_cancelled: "Google sign-in was cancelled.",
  google_email_unverified: "Your Google account email is not verified.",
  google_account_mismatch: "This email is already linked to a different Google account.",
  google_already_linked: "That Google account is already linked to another AegisCode user.",
  github_failed: "GitHub sign-in failed. Please try again.",
  github_cancelled: "GitHub sign-in was cancelled.",
  github_email_unverified:
    "Your GitHub account has no verified primary email. Verify it on GitHub (Settings → Emails) and try again.",
  github_account_mismatch: "This email is already linked to a different GitHub account.",
  github_already_linked: "That GitHub account is already linked to another AegisCode user.",
};

/** Own keys only: "?error=constructor" must not reach Object.prototype. */
export function oauthErrorMessage(code: string | null): string | undefined {
  return code && Object.hasOwn(OAUTH_ERRORS, code) ? OAUTH_ERRORS[code] : undefined;
}
