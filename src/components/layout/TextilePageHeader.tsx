import React, { useState } from 'react';

interface TextilePageHeaderProps {
  kicker?: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  imageUrl?: string;
  imageAlt?: string;
  actions?: React.ReactNode;
}

/**
 * Subtle cropped textile manufacturing page header banner with responsive object-fit: cover,
 * lazy loading, Zero-Broken-Image CSS weave fallback, and high-contrast light/dark scrim overlays.
 */
export const TextilePageHeader: React.FC<TextilePageHeaderProps> = ({
  kicker,
  eyebrow,
  title,
  subtitle,
  imageUrl = '/images/textile-warehouse-rolls.webp',
  imageAlt = 'Organized cotton and textile fabric rolls in manufacturing warehouse',
  actions,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const headerKicker = eyebrow || kicker;

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-[#293548] bg-[#FFFFFF] dark:bg-[#172235] shadow-xs">
      {/* Cropped right-hand textile photographic accent with smooth gradient blend */}
      <div className="absolute inset-y-0 right-0 w-full sm:w-2/3 lg:w-1/2 pointer-events-none select-none overflow-hidden">
        {!imgFailed ? (
          <img
            src={imageUrl}
            alt={imageAlt}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center opacity-22 dark:opacity-25"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-teal-900/20 via-slate-800/20 to-blue-900/20" />
        )}
        {/* Separate Light & Dark directional scrims so text readability is never compromised */}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#FFFFFF] via-[#FFFFFF]/90 to-[#FFFFFF]/40 dark:from-[#172235] dark:via-[#172235]/90 dark:to-[#172235]/45"
          aria-hidden="true"
        />
      </div>

      <div className="relative z-10 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          {headerKicker && (
            <div className="text-xs font-semibold tracking-tight text-[#0F766E] dark:text-[#2DD4BF]">
              {headerKicker}
            </div>
          )}
          <h1 className="text-xl sm:text-2xl font-bold text-[#172B4D] dark:text-[#F1F5F9] tracking-tight">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#A7B4C7] leading-relaxed">
            {subtitle}
          </p>
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
        )}
      </div>
    </div>
  );
};

interface TextileEmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actions?: React.ReactNode;
}

/**
 * Small original manufacturing-themed illustration (woven fabric roll & precision spool SVG)
 * for empty states across tables and filters.
 */
export const TextileEmptyState: React.FC<TextileEmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
  actions,
}) => {
  return (
    <div className="py-10 px-6 text-center flex flex-col items-center justify-center space-y-3">
      <div className="w-14 h-14 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 flex items-center justify-center text-[#0F766E] dark:text-[#2DD4BF]">
        <svg
          viewBox="0 0 48 48"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-8 h-8"
          aria-hidden="true"
        >
          {/* Textile fabric roll cylinder & unrolling woven cloth */}
          <ellipse cx="16" cy="14" rx="8" ry="4" />
          <circle cx="16" cy="14" r="2" />
          <path d="M8 14v20c0 2.2 3.6 4 8 4s8-1.8 8-4V14" />
          <path d="M24 20h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H22" />
          <path d="M28 25h8" />
          <path d="M28 30h8" />
          <path d="M31 22v14" />
        </svg>
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-sm font-bold text-[#172B4D] dark:text-[#F1F5F9]">{title}</h3>
        <p className="text-xs text-[#64748B] dark:text-[#A7B4C7] leading-relaxed">{description}</p>
      </div>
      {actions ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{actions}</div>
      ) : (
        actionLabel &&
        onAction && (
          <button
            type="button"
            onClick={onAction}
            className="mt-1 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-teal-800 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
          >
            {actionLabel}
          </button>
        )
      )}
    </div>
  );
};
