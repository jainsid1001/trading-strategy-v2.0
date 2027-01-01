export function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="3.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6.5 16.5L10.2 12.2L13.2 14.3L17.5 8" stroke="var(--ql-accent)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17.5" cy="8" r="1.5" fill="var(--ql-accent)" />
    </svg>
  );
}
