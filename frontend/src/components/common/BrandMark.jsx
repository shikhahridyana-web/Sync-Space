/**
 * Canonical SyncSpace doorway logo mark extracted from Google Stitch.
 * Supports header (36px), auth hero (52px), and compact public QR (28px) sizes.
 */
export function BrandMark({ size = 'md' }) {
  if (size === 'lg') {
    return (
      <svg
        className="h-[52px] w-[52px] shrink-0"
        viewBox="0 0 52 52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="SyncSpace logo"
      >
        <rect width="52" height="52" rx="14" fill="#0F666C" />
        <rect x="6" y="6" width="40" height="40" rx="10" fill="#F5FAF8" />
        <path
          d="M16 37V17C16 15.9 16.9 15 18 15H30C31.1 15 32 15.9 32 17V37"
          stroke="#0F666C"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M21 37V21.5L29.5 18.5V37"
          fill="#D3ECEA"
          stroke="#0F666C"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M34 24L37.5 27.5L34 31"
          stroke="#0F666C"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="39" cy="13" r="4" fill="#E8623A" className="animate-spark-breathe" />
      </svg>
    )
  }

  const dimension = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9'
  return (
    <svg
      className={`${dimension} shrink-0`}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#F5FAF8" />
      <path
        d="M11 26V14.5C11 11.4624 13.4624 9 16.5 9H19.5C22.5376 9 25 11.4624 25 14.5V26"
        stroke="#0F666C"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M9 26H27" stroke="#0F666C" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M18 15.5V26"
        stroke="#0F666C"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <circle cx="24" cy="12" r="3" fill="#E8623A" className="animate-spark-breathe" />
    </svg>
  )
}
