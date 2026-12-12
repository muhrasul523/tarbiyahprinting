import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { BrandLogo } from './components/common/BrandLogo';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OfflineIndicator } from './components/common/PWAInstallButton';
import { PercentBar, TextShimmer, TypingDots } from './components/common/LoadingEffects';
import { useThemeAndLayout } from './hooks/useThemeAndLayout';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { PublicLandingPage } from './pages/PublicLandingPage';
import { api, getCachedAdminBootstrap, getSavedSession } from './services/api';
import type { AuthSession } from './types';
import { applyBrandToDocument, BRAND_UPDATED_EVENT, getCachedBrand, type BrandSnapshot } from './utils/branding';

function resolveRouteFromLocation(): 'public' | 'admin' {
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  if (hash.startsWith('#/admin') || path.startsWith('/admin')) {
    return 'admin';
  }
  return 'public';
}

export default function App() {
  const [route, setRoute] = useState<'public' | 'admin'>(() => resolveRouteFromLocation());
  const [direction, setDirection] = useState<1 | -1>(1);
  const [session, setSession] = useState<AuthSession | null>(() => getSavedSession());
  const [brand, setBrand] = useState<BrandSnapshot>(() => getCachedBrand());
  const [verifyingSession, setVerifyingSession] = useState<boolean>(() =>
    Boolean(resolveRouteFromLocation() === 'admin' && getSavedSession() && !getCachedAdminBootstrap())
  );

  const { theme, setTheme, containerWidth, setContainerWidth, containerClass } =
    useThemeAndLayout();

  // Terapkan favicon & judul dari cache merek segera, lalu perbarui otomatis dari server
  useEffect(() => {
    applyBrandToDocument(getCachedBrand());
    const onBrandUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<BrandSnapshot>).detail;
      if (detail) setBrand(detail);
    };
    window.addEventListener(BRAND_UPDATED_EVENT, onBrandUpdate);

    let active = true;
    api
      .getPublicBootstrap()
      .then((res) => {
        if (!active || !res?.profile) return;
        const updated = applyBrandToDocument({
          businessName: res.profile.businessName,
          tagline: res.profile.tagline,
          city: res.profile.city,
          logoDataUrl: res.profile.logoDataUrl,
          previewTitle: res.profile.previewTitle,
          previewDescription: res.profile.previewDescription,
          previewBadgeEnabled: res.profile.previewBadgeEnabled,
          previewBadgeText: res.profile.previewBadgeText,
          previewAspectRatio: res.profile.previewAspectRatio,
          ogPreviewUrl: res.profile.ogPreviewUrl,
        });
        setBrand(updated);
      })
      .catch(() => {
        // Tetap gunakan cache merek lokal jika jaringan belum tersedia
      });

    return () => {
      active = false;
      window.removeEventListener(BRAND_UPDATED_EVENT, onBrandUpdate);
    };
  }, []);

  useEffect(() => {
    const syncRoute = () => setRoute(resolveRouteFromLocation());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  // Verifikasi sesi tersimpan ("Cukup Masuk Sekali Saja") secara senyap di latar belakang bila cache sudah ada
  useEffect(() => {
    if (route !== 'admin') return;
    const saved = getSavedSession();
    if (!saved) {
      setSession(null);
      setVerifyingSession(false);
      return;
    }

    let mounted = true;
    const hasBootstrapCache = Boolean(getCachedAdminBootstrap());
    if (!hasBootstrapCache) {
      setVerifyingSession(true);
    }

    api
      .verifySession()
      .then((verified) => {
        if (mounted) {
          setSession(verified);
        }
      })
      .finally(() => {
        if (mounted) {
          setVerifyingSession(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [route]);

  const navigateTo = useCallback((target: 'public' | 'admin') => {
    setDirection(target === 'admin' ? 1 : -1);
    window.location.hash = target === 'admin' ? '#/admin' : '#/';
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleLogout = useCallback(async () => {
    setDirection(-1);
    await api.logout();
    setSession(null);
  }, []);

  const activeScreenKey =
    route === 'admin'
      ? verifyingSession
        ? 'admin-verifying'
        : session
          ? 'admin-dashboard'
          : 'admin-login'
      : 'public';

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen overflow-x-clip bg-slate-50 dark:bg-slate-950">
          <AnimatePresence mode="wait" initial={false}>
            {activeScreenKey === 'admin-verifying' && (
              <motion.div
                key="admin-verifying"
                initial={{ opacity: 0, x: direction * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -24 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="min-h-screen flex flex-col items-center justify-center px-4 bg-slate-50 dark:bg-[#0B1120]"
              >
                <div className="w-full max-w-xs rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center flex flex-col items-center space-y-4 shadow-sm">
                  <BrandLogo logoDataUrl={brand.logoDataUrl} businessName={brand.businessName} size="md" />
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">{brand.businessName}</p>
                    <div className="flex items-center justify-center gap-2 text-xs">
                      <TypingDots size="sm" className="text-[#1E2D7D] dark:text-blue-400" />
                      <TextShimmer>Memeriksa sesi masuk...</TextShimmer>
                    </div>
                  </div>
                  <PercentBar percent={65} centered compact />
                </div>
              </motion.div>
            )}

            {activeScreenKey === 'admin-dashboard' && session && (
              <motion.div
                key="admin-dashboard"
                initial={{ opacity: 0, x: direction * 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -30 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <AdminDashboard
                  session={session}
                  theme={theme}
                  onThemeChange={setTheme}
                  containerWidth={containerWidth}
                  onContainerWidthChange={setContainerWidth}
                  containerClass={containerClass}
                  onLogout={handleLogout}
                  onNavigatePublic={() => navigateTo('public')}
                />
              </motion.div>
            )}

            {activeScreenKey === 'admin-login' && (
              <motion.div
                key="admin-login"
                initial={{ opacity: 0, x: direction * 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -30 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <AdminLoginPage
                  brand={brand}
                  onLoginSuccess={(nextSession) => {
                    setDirection(1);
                    setSession(nextSession);
                  }}
                  onBackPublic={() => navigateTo('public')}
                />
              </motion.div>
            )}

            {activeScreenKey === 'public' && (
              <motion.div
                key="public"
                initial={{ opacity: 0, x: direction * 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -30 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <PublicLandingPage
                  theme={theme}
                  onThemeChange={setTheme}
                  containerClass={containerClass}
                  onNavigateAdmin={() => navigateTo('admin')}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <OfflineIndicator />
      </MotionConfig>
    </ErrorBoundary>
  );
}
