import React from 'react';

interface BrandLogoProps {
  logoDataUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ logoDataUrl, size = 'md', className = '' }) => {
  const dim =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-10 w-10 rounded-xl';

  if (logoDataUrl) {
    return (
      <img
        src={logoDataUrl}
        alt="Logo Tarbiyah Printing"
        referrerPolicy="no-referrer"
        className={`${dim} object-contain bg-white border border-slate-200 dark:border-slate-700 p-1 shrink-0 ${className}`}
      />
    );
  }

  return (
    <div className={`${dim} bg-[#1E2D7D] flex items-center justify-center shrink-0 overflow-hidden shadow-xs ${className}`}>
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#1E2D7D" />
        <path d="M12 16H52V25H36.5V49H27.5V25H12V16Z" fill="#FFFFFF" />
        <path
          d="M39 28H49.5C53 28 55.8 30.8 55.8 34.3C55.8 37.8 53 40.5 49.5 40.5H44V49H39V28ZM44 32.3V36.3H48.8C50 36.3 51 35.4 51 34.3C51 33.2 50 32.3 48.8 32.3H44Z"
          fill="#D91B24"
        />
        <rect x="12" y="43" width="12" height="6" rx="1.5" fill="#D91B24" />
      </svg>
    </div>
  );
};
