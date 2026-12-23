// The anonymous product test needs each of these server capabilities.
// Never send anything but the challenge's public site key to the form.
// Configuration does not guarantee the services will answer.
const required = [
  "TURNSTILE_SECRET_KEY",
  "EXPORT_ID_KEY",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "LEGIBILITY_EXTRACTOR_URL",
  "LEGIBILITY_EXTRACTOR_TOKEN",
] as const;

export function foundingSiteKey(env: Record<string, string | undefined>): string | null {
  if (required.some((name) => !env[name]?.trim())) return null;
  return env.TURNSTILE_SITE_KEY?.trim() || null;
}
