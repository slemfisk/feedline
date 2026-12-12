import React from 'react';

export const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M5 11C8.5 8.2 12 13.8 16 11C20 8.2 23.5 13.8 27 11"
      stroke="var(--accent)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M5 16.5C8.5 13.7 12 19.3 16 16.5C20 13.7 23.5 19.3 27 16.5"
      stroke="var(--accent)"
      strokeOpacity="0.82"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M5 22C8.5 19.2 12 24.8 16 22C20 19.2 23.5 24.8 27 22"
      stroke="var(--accent)"
      strokeOpacity="0.62"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
