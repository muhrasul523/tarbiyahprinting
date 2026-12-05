import { useEffect, useState } from 'react';
import type { ContainerWidth, ThemeMode } from '../types';

const THEME_KEY = 'tp_theme_mode';
const WIDTH_KEY = 'tp_container_width';

export function useThemeAndLayout() {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    return 'system';
  });

  const [containerWidth, setContainerWidthState] = useState<ContainerWidth>(() => {
    const saved = localStorage.getItem(WIDTH_KEY);
    if (saved === 'full95' || saved === 'standard' || saved === 'full') return saved;
    if (saved === 'wide') return 'full95';
    return 'full95';
  });

  useEffect(() => {
    const applyTheme = () => {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', isDark ? '#0B1120' : '#1E2D7D');
    };

    applyTheme();
    localStorage.setItem(THEME_KEY, theme);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      if (theme === 'system') applyTheme();
    };
    media.addEventListener?.('change', listener);
    return () => media.removeEventListener?.('change', listener);
  }, [theme]);

  const setContainerWidth = (width: ContainerWidth) => {
    setContainerWidthState(width);
    localStorage.setItem(WIDTH_KEY, width);
  };

  // Default 95% penuh di desktop/tablet, tetap penuh & nyaman di layar HP sempit
  const containerClass =
    containerWidth === 'standard'
      ? 'w-full max-w-6xl'
      : containerWidth === 'full'
        ? 'w-full max-w-full'
        : 'w-full md:max-w-[95%]';

  return {
    theme,
    setTheme: setThemeState,
    containerWidth,
    setContainerWidth,
    containerClass,
  };
}
