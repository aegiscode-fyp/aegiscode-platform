import { FieldSeparator } from "@/components/ui/field";
import { Button } from "@/components/ui/button";

export type OAuthProvider = "google" | "github";

export const OAUTH_LABELS: Record<OAuthProvider, string> = { google: "Google", github: "GitHub" };

export function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
    </svg>
  );
}

/** The GitHub mark, in the current text colour so it works in light and dark mode. */
export function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="currentColor">
      <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.3 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3Z" />
    </svg>
  );
}

export const OAUTH_ICONS: Record<OAuthProvider, () => React.JSX.Element> = { google: GoogleIcon, github: GitHubIcon };

/**
 * Plain links (full-page navigation) to the backend, which starts the OAuth flow with PKCE
 * and redirects to the provider. The same flow signs in existing users and creates new
 * accounts. Renders nothing when no provider is configured on the server.
 */
export function OAuthButtons({
  providers,
  next,
  verb,
  separator = "or with email",
}: {
  providers: { google: boolean; github: boolean } | undefined;
  next: string;
  verb: "Continue with" | "Sign up with";
  separator?: string | null;
}) {
  const enabled = (["github", "google"] as const).filter((p) => providers?.[p]);
  if (!enabled.length) return null;
  return (
    <>
      <div className="grid gap-2">
        {enabled.map((provider) => {
          const Icon = OAUTH_ICONS[provider];
          return (
            <Button key={provider} asChild variant="outline" size="lg" className="w-full">
              <a href={`/api/v1/auth/${provider}/login?next=${encodeURIComponent(next)}`}>
                <Icon />
                {verb} {OAUTH_LABELS[provider]}
              </a>
            </Button>
          );
        })}
      </div>
      {separator ? <FieldSeparator className="my-2 text-xs">{separator}</FieldSeparator> : null}
    </>
  );
}
