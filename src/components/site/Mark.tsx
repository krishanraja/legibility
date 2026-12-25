/**
 * The mark: three bars on a base, drawn with square ends in the text colour.
 * Size it by height. The header draws it 44px tall and the footer 92px.
 */
export function Mark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 34 56"
      width="34"
      height="56"
      fill="currentColor"
      aria-hidden
      focusable="false"
      className={className}
    >
      <rect x="3" y="14" width="6" height="32" />
      <rect x="14" y="0" width="6" height="46" />
      <rect x="25" y="8" width="6" height="38" />
      <rect x="0" y="50" width="34" height="6" />
    </svg>
  );
}
