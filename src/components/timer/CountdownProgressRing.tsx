import React from 'react';
import { computeProgressRingGeometry } from '../../utils/timerHelpers';

export interface CountdownProgressRingProps {
  remainingSeconds: number;
  totalSeconds: number;
  size: number;
  strokeWidth: number;
  trackClassName: string;
  progressClassName: string;
  glowClassName?: string;
  isPaused?: boolean;
  isFinalMinute?: boolean;
  isFinalTenSeconds?: boolean;
  ariaLabel: string;
  className?: string;
  children: React.ReactNode;
}

export const CountdownProgressRing: React.FC<CountdownProgressRingProps> = ({
  remainingSeconds,
  totalSeconds,
  size,
  strokeWidth,
  trackClassName,
  progressClassName,
  glowClassName,
  isPaused = false,
  isFinalMinute = false,
  isFinalTenSeconds = false,
  ariaLabel,
  className = '',
  children,
}) => {
  const geometry = computeProgressRingGeometry(remainingSeconds, totalSeconds, size, strokeWidth);
  const center = size / 2;
  const hasProgress = geometry.progress > 0;
  const isFinalTenPulse = !isPaused && isFinalTenSeconds && hasProgress;
  const isFinalMinutePulse = !isPaused && isFinalMinute && !isFinalTenSeconds && hasProgress;
  const isRingPulseActive = isFinalTenPulse || isFinalMinutePulse;

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={geometry.percent}
      aria-label={ariaLabel}
      style={{ width: `${size}px`, height: `${size}px` }}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {isRingPulseActive && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 pointer-events-none ${
            isFinalTenPulse ? 'animate-ring-halo-10s' : 'animate-ring-halo-60s'
          }`}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="w-full h-full -rotate-90"
          >
            <circle
              cx={center}
              cy={center}
              r={geometry.radius}
              fill="none"
              strokeWidth={strokeWidth + (isFinalTenPulse ? 7 : 5)}
              strokeDasharray={geometry.circumference}
              strokeDashoffset={geometry.dashOffset}
              strokeLinecap="round"
              className={`${glowClassName || progressClassName} blur-[4px] transition-[stroke-dashoffset,stroke] duration-1000 ease-linear`}
            />
          </svg>
        </div>
      )}
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
        aria-hidden="true"
      >
        <circle
          cx={center}
          cy={center}
          r={geometry.radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackClassName}
        />
        {glowClassName && hasProgress && (
          <circle
            cx={center}
            cy={center}
            r={geometry.radius}
            fill="none"
            strokeWidth={strokeWidth + 2}
            strokeDasharray={geometry.circumference}
            strokeDashoffset={geometry.dashOffset}
            strokeLinecap="round"
            className={`${glowClassName} blur-[2px] will-change-[stroke-dashoffset] transition-[stroke-dashoffset,stroke,opacity] duration-1000 ease-linear ${
              isPaused
                ? 'opacity-30'
                : isFinalTenPulse
                ? 'animate-ring-glow-10s'
                : isFinalMinutePulse
                ? 'animate-ring-glow-60s'
                : 'opacity-50'
            }`}
          />
        )}
        <circle
          cx={center}
          cy={center}
          r={geometry.radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeDasharray={geometry.circumference}
          strokeDashoffset={geometry.dashOffset}
          strokeLinecap="round"
          className={`${progressClassName} will-change-[stroke-dashoffset] transition-[stroke-dashoffset,stroke,opacity] duration-1000 ease-linear ${
            isPaused ? 'opacity-70' : 'opacity-100'
          } ${
            isFinalTenPulse
              ? 'animate-ring-stroke-10s'
              : isFinalMinutePulse
              ? 'animate-ring-stroke-60s'
              : ''
          }`}
        />
      </svg>
      <div className="relative z-10 flex flex-col items-center justify-center text-center px-3 max-w-full">
        {children}
      </div>
    </div>
  );
};
