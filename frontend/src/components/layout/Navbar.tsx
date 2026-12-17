import { BookOpenCheck, LogOut, Menu, X } from 'lucide-react';
import { startTransition, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSelector } from '../common/LanguageSelector';

export function Navbar() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    // Match BrowserRouter's transition so the auth guard cannot redirect first.
    startTransition(() => {
      void logout();
      setMenuOpen(false);
      navigate('/', { replace: true });
    });
  };

  const navLinkClass = (path: string) =>
    `inline-flex items-center min-h-11 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
      location.pathname === path ? 'bg-teal-dark text-white' : 'text-slate-100 hover:bg-white/10'
    }`;

  return (
    <header className="bg-navy text-white border-b border-navy-light">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-2 text-lg font-extrabold tracking-tight text-white"
        >
          <span className="p-1.5 rounded-lg bg-soft-yellow text-navy">
            <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>{t('appName')}</span>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex flex-wrap items-center gap-2" aria-label={t('nav.main')}>
          <Link to="/" className={navLinkClass('/')}>
            {t('nav.home')}
          </Link>
          {user && user.role === 'student' && (
            <>
              <Link to="/dashboard" className={navLinkClass('/dashboard')}>
                {t('nav.dashboard')}
              </Link>
              <Link to="/solve" className={navLinkClass('/solve')}>
                {t('nav.askDoubt')}
              </Link>
            </>
          )}
          {user && user.role === 'teacher' && (
            <Link to="/teacher" className={navLinkClass('/teacher')}>
              {t('nav.teacher')}
            </Link>
          )}
        </nav>

        <div className="hidden lg:flex flex-wrap items-center gap-3">
          <LanguageSelector compact />
          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-semibold text-white transition-colors"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{t('nav.logout')}</span>
            </button>
          ) : (
            <Link
              to="/auth"
              className="inline-flex items-center min-h-11 px-4 py-1.5 rounded-lg bg-soft-yellow text-navy hover:bg-soft-yellow-dark text-sm font-bold transition-colors"
            >
              {t('nav.login')}
            </Link>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          className="lg:hidden p-2 rounded-lg text-white hover:bg-white/10 min-h-11 min-w-11 inline-flex items-center justify-center"
          aria-expanded={menuOpen}
          aria-label={t('nav.toggle')}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <nav
          aria-label={t('nav.main')}
          className="lg:hidden px-4 pb-4 space-y-3 border-t border-white/10 pt-3"
        >
          <div className="flex flex-col gap-1">
            <Link to="/" onClick={() => setMenuOpen(false)} className={navLinkClass('/')}>
              {t('nav.home')}
            </Link>
            {user && user.role === 'student' && (
              <>
                <Link
                  to="/dashboard"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/dashboard')}
                >
                  {t('nav.dashboard')}
                </Link>
                <Link
                  to="/solve"
                  onClick={() => setMenuOpen(false)}
                  className={navLinkClass('/solve')}
                >
                  {t('nav.askDoubt')}
                </Link>
              </>
            )}
            {user && user.role === 'teacher' && (
              <Link
                to="/teacher"
                onClick={() => setMenuOpen(false)}
                className={navLinkClass('/teacher')}
              >
                {t('nav.teacher')}
              </Link>
            )}
          </div>
          <LanguageSelector />
          <div>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-semibold text-white"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{t('nav.logout')}</span>
              </button>
            ) : (
              <Link
                to="/auth"
                onClick={() => setMenuOpen(false)}
                className="w-full inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-lg bg-soft-yellow text-navy text-sm font-bold"
              >
                {t('nav.login')}
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
