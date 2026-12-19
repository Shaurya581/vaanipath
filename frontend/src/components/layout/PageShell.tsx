import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Navbar } from './Navbar';

export function PageShell({
  children,
  teacherDemo,
}: {
  children: ReactNode;
  teacherDemo?: () => void;
}) {
  const { error, user, sampleAnswers } = useAuth();
  const { t } = useLanguage();
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen flex flex-col bg-warm-white text-ink">
      <Navbar teacherDemo={teacherDemo} />
      <main
        className={
          pathname === '/' ? 'flex-1 w-full' : 'flex-1 w-full max-w-6xl mx-auto px-4 py-7 sm:py-12'
        }
      >
        {sampleAnswers && user && pathname !== '/' && (
          <p role="note" className="mb-5 rounded-lg bg-soft-yellow-light px-4 py-3 text-sm text-navy">
            {t('common.sampleMode')}
          </p>
        )}
        {error && !['/', '/auth'].includes(pathname) && (
          <div role="alert" className="mb-4 text-red-700">
            {error}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
