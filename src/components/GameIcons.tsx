import React from 'react';

interface IconProps {
  className?: string;
}

export const SlapHandIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M18.6 6.2a1.3 1.3 0 0 0-1.8.4l-1.9 3.1V4.3a1.3 1.3 0 1 0-2.6 0v4.8h-.7V3.3a1.3 1.3 0 1 0-2.6 0v6h-.7V4.7a1.3 1.3 0 1 0-2.6 0v6.7L4.4 9.7a1.35 1.35 0 0 0-2.1 1.7l3.7 5.8c1.2 1.9 3.1 3.3 5.5 3.3h2.1c3.4 0 6.1-2.7 6.1-6.2V8c0-.8-.4-1.4-1.1-1.8Z" />
    <path d="M2.2 4.5 5 6.3M1.5 8.1l2.8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
  </svg>
);

export const BoltIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M13.6 2 4.5 13.4h6.1L9.4 22l10.1-11.8h-6.1L13.6 2Z" />
  </svg>
);

export const TrophyIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M7 3h10v3h3a1 1 0 0 1 1 1v2a5 5 0 0 1-4.3 4.95A6.01 6.01 0 0 1 13 16.9V19h3.5a1 1 0 1 1 0 2h-9a1 1 0 1 1 0-2H11v-2.1a6.01 6.01 0 0 1-3.7-2.95A5 5 0 0 1 3 9V7a1 1 0 0 1 1-1h3V3Zm-2 5v1a3 3 0 0 0 2 2.82V8H5Zm14 0h-2v3.82A3 3 0 0 0 19 9V8Z" />
  </svg>
);

export const CoinIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" fill="currentColor" opacity="0.22" stroke="currentColor" strokeWidth="2" />
    <path d="M12 7v10M9.5 10c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 1.8-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const FlameIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.9 2.2c.6 3.1-1.3 5-2.6 6.4-1.2 1.3-2 2.5-1.9 4.2.1 1.4 1 2.4 2.1 2.8-.8-1.3-.6-2.9.6-4.1.9-.9 1.6-1.8 1.6-3.1 2.7 1.7 4.7 4.4 4.7 7.6 0 3.7-2.9 6-6.2 6-3.5 0-6.2-2.6-6.2-6.3 0-3.3 1.9-5.8 4.1-8.2 1.6-1.7 3-3.2 3.8-5.3Z" />
  </svg>
);

export const DuelPhonesIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="3" y="4" width="8" height="15" rx="1.8" />
    <rect x="13" y="5" width="8" height="15" rx="1.8" />
    <path d="M6.5 16h1M16.5 17h1" />
  </svg>
);

export const RosterIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="12" cy="7.5" r="3.5" />
    <path d="M5 20a7 7 0 0 1 14 0" />
    <path d="M3 10.5 6 12M21 10.5 18 12" />
  </svg>
);

export const DexBookIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
    <path d="M8 7h8M8 11h6" />
  </svg>
);

export const CrownIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18Zm0 2h18v2H3v-2Z" />
  </svg>
);

export const SoundOnIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4V5Z" fill="currentColor" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
  </svg>
);

export const SoundOffIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4V5Z" fill="currentColor" />
    <path d="m22 9-6 6M16 9l6 6" />
  </svg>
);

export const BackChevronIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="m15 5-7 7 7 7" />
  </svg>
);

export const RefreshIcon: React.FC<IconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
    <path d="M21 3v5h-5" />
  </svg>
);

export const TimerIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 2M9 2h6" />
  </svg>
);

export const SparkIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="m12 2 2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2Z" />
  </svg>
);
