// Provider messages can contain an address or implementation detail. Only
// display known recovery instructions, including on an empty gateway error.
export function signInErrorMessage(error: {
  code?: string;
  message?: string;
  status?: number;
}): string {
  if (error.status === 429 || error.code === "over_email_send_rate_limit") {
    return "Too many sign-in emails just now. Wait a minute, then try again.";
  }
  if (error.code === "email_address_invalid" || error.code === "validation_failed") {
    return "Check your email address and try again.";
  }
  if (error.code === "signup_disabled") {
    return "New accounts are closed. Use the email address you signed up with.";
  }
  if (error.status === 422 && error.message === "Signups not allowed") {
    return "Signups not allowed";
  }
  return "We could not send your sign-in email. Try again shortly, or write to founders@legibility.io.";
}
