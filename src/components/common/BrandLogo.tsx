import React, { useEffect, useState } from 'react';
import { BRAND_UPDATED_EVENT, getCachedBrand, type BrandSnapshot } from '../../utils/branding';

interface BrandLogoProps {
  logoDataUrl?: string;
  businessName?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoDataUrl,
  businessName,
  size = 'md',
  className = '',
}) => {
  const [cachedLogo, setCachedLogo] = useState<string>(() => getCachedBrand().logoDataUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const onBrandUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<BrandSnapshot>).detail;
      if (detail && detail.logoDataUrl !== undefined) {
        setCachedLogo(detail.logoDataUrl);
        setImgFailed(false);
      }
    };
    window.addEventListener(BRAND_UPDATED_EVENT, onBrandUpdate);
    return () => window.removeEventListener(BRAND_UPDATED_EVENT, onBrandUpdate);
  }, []);

  const resolvedSrc = logoDataUrl !== undefined ? (logoDataUrl || cachedLogo) : cachedLogo;

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const dim =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-10 w-10 rounded-xl';

  if (resolvedSrc && !imgFailed) {
    return (
      <img
        src={resolvedSrc}
        alt={`Logo ${businessName || 'Tarbiyah Printing'}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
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
