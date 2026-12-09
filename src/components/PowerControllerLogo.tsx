import React from 'react';

interface PowerControllerLogoProps {
  className?: string;
  role?: 'client' | 'scheduler';
}

export const PowerControllerLogo: React.FC<PowerControllerLogoProps> = ({
  className = 'w-6 h-6',
  role = 'client',
}) => {
  const isScheduler = role === 'scheduler';
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="PowerController Logo"
    >
      <defs>
        <linearGradient id="pcLogoBg" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isScheduler ? '#0f766e' : '#2563eb'} />
          <stop offset="100%" stopColor={isScheduler ? '#1d4ed8' : '#1e3a8a'} />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="34" height="34" rx="8" fill="url(#pcLogoBg)" />
      <rect x="1.5" y="1.5" width="33" height="33" rx="7.5" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1" />
      {isScheduler ? (
        <>
          <circle cx="18" cy="18" r="9.5" stroke="#e2e8f0" strokeWidth="2.2" strokeDasharray="3 2" />
          <path d="M18 11V17" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
          <path
            d="M12.7 13.5C11.1 15.2 10.5 17.8 11.3 20.3C12.3 23.3 15 25.2 18 25.2C21 25.2 23.7 23.3 24.7 20.3C25.5 17.8 24.9 15.2 23.3 13.5"
            stroke="#67e8f9"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <path
            d="M18 9.2V17.4"
            stroke="#ffffff"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M12.1 12.6C10.4 14.4 9.6 17.1 10.3 19.8C11.3 23.5 14.4 26 18 26C21.6 26 24.7 23.5 25.7 19.8C26.4 17.1 25.6 14.4 23.9 12.6"
            stroke="#e0f2fe"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
          <circle cx="27.5" cy="9" r="2.2" fill="#34d399" />
        </>
      )}
    </svg>
  );
};

export default PowerControllerLogo;
