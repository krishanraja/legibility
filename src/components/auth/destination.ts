// Return only to fixed account pages. A choice is for review. Opening a
// sign-in email must never create a key or initiate a checkout.
export const destinations = {
  dashboard: { path: "/dashboard", title: "Sign in to Legibility" },
  keys: { path: "/dashboard/keys", title: "Sign in to open API keys" },
  starter: { path: "/dashboard/billing?plan=starter", title: "Sign in to review Starter" },
  growth: { path: "/dashboard/billing?plan=growth", title: "Sign in to review Growth" },
} as const;

export type Destination = keyof typeof destinations;

export function signInDestination(path: string, query: URLSearchParams): Destination {
  if (path === "/dashboard/keys") return "keys";
  if (path === "/dashboard/billing" && !query.has("status")) {
    const choices = query.getAll("plan");
    const choice = choices[0];
    if (choices.length === 1 && (choice === "starter" || choice === "growth")) return choice;
  }
  return "dashboard";
}
