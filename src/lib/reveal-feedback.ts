// Keyboard users should land on the result, unless they have already moved on.
export function focusFeedback(element: HTMLElement) {
  const active = document.activeElement;
  if (active !== document.body && !element.closest("[data-feedback]")?.contains(active))
    return false;
  // Focusing a plain text alert already announces it. Keep live delivery
  // if someone moved on, or the alert contains other elements.
  if (!element.childElementCount && element.getAttribute("role") === "alert")
    element.setAttribute("aria-live", "off");
  element.focus({ preventScroll: true });
  return document.activeElement === element;
}

export function revealFeedback(element: HTMLElement | null) {
  if (!element || !focusFeedback(element)) return;
  element.scrollIntoView({ block: element.matches("h2") ? "start" : "nearest" });
}
