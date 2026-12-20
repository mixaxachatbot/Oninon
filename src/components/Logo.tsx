export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="logo-mark"
    >
      <rect x="1.5" y="1.5" width="37" height="37" rx="11.5" fill="#f4f4f2" />
      <rect
        x="1.5"
        y="1.5"
        width="37"
        height="37"
        rx="11.5"
        stroke="rgba(255,255,255,0.4)"
        strokeWidth="1"
      />
      <path
        d="M7.5 24.5C11.4 16.4 16.1 14.7 20.5 20.1C24.3 24.7 27.3 25.6 32.5 16.6"
        stroke="#0a0a0a"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M9.5 29.4C13.3 24.4 17.4 23.6 21.2 26.8C24.7 29.7 28.2 28.6 31.2 24.3"
        stroke="#0a0a0a"
        strokeOpacity="0.35"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M29.4 7.8Q29.8 10.5 32.7 11.1Q29.8 11.7 29.4 14.4Q29 11.7 26.1 11.1Q29 10.5 29.4 7.8Z"
        fill="#0a0a0a"
      />
    </svg>
  );
}
