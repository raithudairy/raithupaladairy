import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { ANDROID_APK_URL } from '../lib/appDownload';

export default function LandingPage() {
  const { toggleLang, t } = useLanguage();
  const [showApkNote, setShowApkNote] = useState(false);

  return (
    <div className="bg-background text-on-background font-body min-h-screen flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-surface border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-20 flex items-center justify-between gap-gutter-md">
          <a href="#hero" className="flex items-center gap-gutter-sm">
            <img
              src="/images/logo-256.png"
              alt="RaithuPalaDairy logo"
              className="w-11 h-11 rounded-md object-contain shadow-sm"
            />
            <span className="font-headline text-title-lg text-on-surface">{t('brand')}</span>
          </a>

          <nav className="hidden md:flex items-center gap-gutter-lg" aria-label="Primary navigation">
            <a
              href="#about"
              className="font-label text-label-lg text-on-surface-variant hover:text-primary transition-colors duration-state-change"
            >
              {t('navAbout')}
            </a>
            <a
              href="#features"
              className="font-label text-label-lg text-on-surface-variant hover:text-primary transition-colors duration-state-change"
            >
              {t('navFeatures')}
            </a>
            <a
              href="#how-it-works"
              className="font-label text-label-lg text-on-surface-variant hover:text-primary transition-colors duration-state-change"
            >
              {t('navHow')}
            </a>
            <a
              href="#contact"
              className="font-label text-label-lg text-on-surface-variant hover:text-primary transition-colors duration-state-change"
            >
              {t('navContact')}
            </a>
          </nav>

          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md hover:border-primary transition-colors duration-state-change ease-state-change"
              aria-label="Switch language between English and Telugu"
            >
              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                translate
              </span>
              <span>EN / తె</span>
            </button>

            <Link
              to="/login"
              className="hidden sm:inline-flex items-center justify-center min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-success-container transition-colors duration-state-change ease-state-change"
            >
              <span>{t('login')}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section id="hero" className="py-gutter-xl md:py-section">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
              <div className="inline-flex items-center gap-gutter-xs self-start px-3 py-1.5 rounded-full bg-surface-container text-on-surface">
                <span
                  className="material-symbols-outlined text-body-md text-primary"
                  aria-hidden="true"
                >
                  verified
                </span>
                <span className="font-label text-label-md">{t('locationTag')}</span>
              </div>

              <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface text-balance">
                {t('heroTitle')}
              </h1>

              <p className="font-headline text-headline-md text-secondary text-pretty">
                {t('heroPromise')}
              </p>

              <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
                {t('heroSub')}
              </p>

              <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center min-h-[48px] px-gutter-xl py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-opacity duration-state-change ease-state-change"
                >
                  <span>{t('register')}</span>
                </Link>

                <Link
                  to="/login"
                  className="inline-flex items-center justify-center min-h-[48px] px-gutter-xl py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-success-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                >
                  <span>{t('login')}</span>
                </Link>

                {ANDROID_APK_URL ? (
                  <a
                    href={ANDROID_APK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    onClick={() => setShowApkNote(true)}
                    className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-lg hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                  >
                    <span className="material-symbols-outlined text-title-lg text-primary" aria-hidden="true">
                      android
                    </span>
                    <span>{t('downloadApp')}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowApkNote((prev) => !prev)}
                    className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-lg hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-state-change ease-state-change"
                  >
                    <span className="material-symbols-outlined text-title-lg text-primary" aria-hidden="true">
                      android
                    </span>
                    <span>{t('downloadApp')}</span>
                  </button>
                )}
              </div>

              {showApkNote && (
                <p
                  role="status"
                  className="font-body text-body-md text-on-surface-variant bg-surface-container px-gutter-md py-gutter-sm rounded-md border border-outline-variant max-w-prose"
                >
                  {ANDROID_APK_URL ? t('downloadAppHint') : t('downloadAppUnavailable')}
                </p>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-xl overflow-hidden border border-outline-variant shadow-md bg-surface-container">
                <img
                  src="/images/landing-hero.png"
                  alt="Water buffaloes grazing in a lush green field at sunrise in Andhra Pradesh"
                  className="w-full h-72 md:h-96 object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* About Us Section */}
        <section id="about" className="py-section bg-surface-container">
          <div className="max-w-4xl mx-auto px-gutter-md md:px-gutter-lg text-center flex flex-col items-center gap-gutter-md">
            <h2 className="font-headline text-headline-lg text-on-surface">{t('aboutTitle')}</h2>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
              {t('aboutText')}
            </p>
          </div>
        </section>

        {/* Feature Cards */}
        <section id="features" className="py-section">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-xl">
            <div className="text-center flex flex-col items-center gap-gutter-sm">
              <h2 className="font-headline text-headline-lg text-on-surface">
                {t('featuresTitle')}
              </h2>
              <p className="font-body text-body-lg text-on-surface-variant max-w-prose">
                {t('featuresSub')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              <article className="h-full bg-surface-container-lowest text-on-surface rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
                <div className="w-12 h-12 rounded-md bg-success-container text-on-success-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    wb_sunny
                  </span>
                </div>
                <header className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-title-lg text-on-surface">
                    {t('feat1Title')}
                  </h3>
                </header>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  {t('feat1Body')}
                </p>
              </article>

              <article className="h-full bg-surface-container-lowest text-on-surface rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
                <div className="w-12 h-12 rounded-md bg-warning-container text-on-warning-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    receipt_long
                  </span>
                </div>
                <header className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-title-lg text-on-surface">
                    {t('feat2Title')}
                  </h3>
                </header>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  {t('feat2Body')}
                </p>
              </article>

              <article className="h-full bg-surface-container-lowest text-on-surface rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
                <div className="w-12 h-12 rounded-md bg-secondary-container text-on-secondary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    currency_rupee
                  </span>
                </div>
                <header className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-title-lg text-on-surface">
                    {t('feat3Title')}
                  </h3>
                </header>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  {t('feat3Body')}
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* How It Works (3 Steps) */}
        <section id="how-it-works" className="py-section bg-surface-container">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-xl">
            <div className="text-center">
              <h2 className="font-headline text-headline-lg text-on-surface">{t('howTitle')}</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              <div className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant flex flex-col gap-gutter-sm">
                <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary text-on-primary font-headline text-title-md tabular-nums">
                  1
                </span>
                <h3 className="font-headline text-title-lg text-on-surface">{t('step1Title')}</h3>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  {t('step1Body')}
                </p>
              </div>

              <div className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant flex flex-col gap-gutter-sm">
                <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary text-on-primary font-headline text-title-md tabular-nums">
                  2
                </span>
                <h3 className="font-headline text-title-lg text-on-surface">{t('step2Title')}</h3>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  {t('step2Body')}
                </p>
              </div>

              <div className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant flex flex-col gap-gutter-sm">
                <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary text-on-primary font-headline text-title-md tabular-nums">
                  3
                </span>
                <h3 className="font-headline text-title-lg text-on-surface">{t('step3Title')}</h3>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  {t('step3Body')}
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer id="contact" className="bg-surface-container-lowest border-t border-outline-variant py-gutter-xl">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-headline text-title-lg text-on-surface">RaithuPalaDairy</span>
            <p className="font-body text-body-md text-on-surface-variant">{t('footerAddress')}</p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-gutter-md">
            <a
              href="tel:+919848012345"
              className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-primary hover:underline tabular-nums"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                call
              </span>
              <span>+91 98480 12345</span>
            </a>
            <span className="font-body text-label-sm text-on-surface-variant">
              © 2026 RaithuPalaDairy
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
