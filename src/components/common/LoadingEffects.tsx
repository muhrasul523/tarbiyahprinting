import React from 'react';

interface TypingDotsProps {
  className?: string;
  dotClassName?: string;
  size?: 'sm' | 'md';
}

export const TypingDots: React.FC<TypingDotsProps> = ({
  className = '',
  dotClassName = 'bg-current',
  size = 'sm',
}) => {
  const dim = size === 'md' ? 'h-2 w-2' : 'h-1.5 w-1.5';
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-hidden="true">
      <span className={`tp-typing-dot rounded-full ${dim} ${dotClassName}`} style={{ animationDelay: '0ms' }} />
      <span className={`tp-typing-dot rounded-full ${dim} ${dotClassName}`} style={{ animationDelay: '160ms' }} />
      <span className={`tp-typing-dot rounded-full ${dim} ${dotClassName}`} style={{ animationDelay: '320ms' }} />
    </span>
  );
};

interface TextShimmerProps {
  children: React.ReactNode;
  light?: boolean;
  className?: string;
}

export const TextShimmer: React.FC<TextShimmerProps> = ({
  children,
  light = false,
  className = '',
}) => (
  <span className={`${light ? 'tp-text-shimmer-light' : 'tp-text-shimmer'} font-semibold ${className}`}>
    {children}
  </span>
);

interface SkeletonBlockProps {
  className?: string;
}

export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({ className = 'h-4 w-full rounded-lg' }) => (
  <div className={`tp-skeleton bg-slate-200/85 dark:bg-slate-800/90 ${className}`} aria-hidden="true" />
);

interface PercentBarProps {
  percent: number;
  label?: string;
  showPercent?: boolean;
  compact?: boolean;
  centered?: boolean;
  tone?: 'brand' | 'emerald' | 'red';
  className?: string;
}

export const PercentBar: React.FC<PercentBarProps> = ({
  percent,
  label,
  showPercent = true,
  compact = false,
  centered = false,
  tone = 'brand',
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const useCentered = centered || !label;
  const fillClass =
    tone === 'emerald'
      ? 'bg-emerald-500'
      : tone === 'red'
        ? 'bg-[#D91B24]'
        : 'bg-gradient-to-r from-[#1E2D7D] via-[#3B52C4] to-[#D91B24]';

  return (
    <div className={`w-full ${className}`}>
      {useCentered ? (
        <>
          {label && (
            <div className="mb-1.5 flex items-center justify-center text-center text-xs">
              <TextShimmer className="truncate">{label}</TextShimmer>
            </div>
          )}
          <div
            className={`w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-800 ${
              compact ? 'h-1.5' : 'h-2.5'
            }`}
            role="progressbar"
            aria-valuenow={clamped}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ease-out ${fillClass}`}
              style={{ width: `${clamped}%` }}
            />
          </div>
          {showPercent && (
            <div className="mt-2 flex items-center justify-center">
              <span className="font-mono text-xs font-extrabold text-[#1E2D7D] dark:text-blue-300 tabular-nums">
                {clamped}%
              </span>
            </div>
          )}
        </>
      ) : (
        <>
          {(label || showPercent) && (
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <TextShimmer className="truncate">{label}</TextShimmer>
              {showPercent && (
                <span className="font-mono font-bold text-[#1E2D7D] dark:text-slate-200 tabular-nums shrink-0">
                  {clamped}%
                </span>
              )}
            </div>
          )}
          <div
            className={`w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-800 ${
              compact ? 'h-1.5' : 'h-2.5'
            }`}
            role="progressbar"
            aria-valuenow={clamped}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ease-out ${fillClass}`}
              style={{ width: `${clamped}%` }}
            />
          </div>
        </>
      )}
    </div>
  );
};

export const SkeletonCatalogGrid: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="space-y-4">
    <div className="flex items-center gap-2 text-xs">
      <TypingDots className="text-[#1E2D7D] dark:text-blue-400" />
      <TextShimmer>Menyiapkan daftar produk &amp; patokan harga...</TextShimmer>
    </div>
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <SkeletonBlock className="h-44 w-full rounded-none" />
          <div className="space-y-3 p-5">
            <SkeletonBlock className="h-3.5 w-24 rounded-md" />
            <SkeletonBlock className="h-5 w-4/5 rounded-lg" />
            <SkeletonBlock className="h-3.5 w-full rounded-md" />
            <SkeletonBlock className="h-3.5 w-2/3 rounded-md" />
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
              <SkeletonBlock className="h-6 w-28 rounded-lg" />
              <SkeletonBlock className="h-9 w-24 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const SkeletonOrderList: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-3">
    <div className="flex items-center gap-2 text-xs">
      <TypingDots className="text-[#1E2D7D] dark:text-blue-400" />
      <TextShimmer>Memuat daftar pesanan terbaru...</TextShimmer>
    </div>
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2 flex-1 min-w-[200px]">
            <SkeletonBlock className="h-3.5 w-32 rounded-md" />
            <SkeletonBlock className="h-5 w-56 rounded-lg" />
            <SkeletonBlock className="h-3 w-44 rounded-md" />
          </div>
          <div className="space-y-2 w-28">
            <SkeletonBlock className="h-5 w-full rounded-lg" />
            <SkeletonBlock className="h-3.5 w-20 ml-auto rounded-md" />
          </div>
        </div>
      </div>
    ))}
  </div>
);
