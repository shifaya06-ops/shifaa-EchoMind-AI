export function EchoMindLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="echomindGrad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="55%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="32" height="32" rx="9" fill="url(#echomindGrad)" fillOpacity="0.16" stroke="url(#echomindGrad)" strokeWidth="1.5" />
      <circle cx="18" cy="18" r="3.5" fill="url(#echomindGrad)" />
      <path
        d="M11.5 13.5C9.8 16.2 9.8 19.8 11.5 22.5M24.5 13.5C26.2 16.2 26.2 19.8 24.5 22.5"
        stroke="url(#echomindGrad)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M7.5 10.5C5 15 5 21 7.5 25.5M28.5 10.5C31 15 31 21 28.5 25.5"
        stroke="#818CF8"
        strokeOpacity="0.65"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
