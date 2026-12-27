const moment = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const atTime = (iso: string) => `${moment.format(new Date(iso))} UTC`;
export const onDay = (day: string) => date.format(new Date(day));

export const price = (amount: number | null, currency: string | null) =>
  amount === null ? "Not shown" : `${amount.toFixed(2)}\u00a0${currency ?? ""}`.trim();

/** Saves something this page already holds as a file on the reader's computer. */
export function saveFile(name: string, body: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(body);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
