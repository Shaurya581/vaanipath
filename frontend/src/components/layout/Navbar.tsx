import { LogOut, Menu, X } from 'lucide-react';
import { startTransition, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSelector } from '../common/LanguageSelector';

export function Navbar({ teacherDemo }: { teacherDemo?: () => void }) {
  const { user, logout, loading } = useAuth();
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  function signOut() {
    startTransition(() => {
      void logout();
      close();
      navigate('/', { replace: true });
    });
  }
  function link(path: string, label: string) {
    return (
      <Link to={path} onClick={close} aria-current={pathname === path ? 'page' : undefined}>
        {t(label)}
      </Link>
    );
  }
  return (
    <header
      className="site-header"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          close();
          menuButton.current?.focus();
        }
      }}
    >
      <div className="masthead">
        <Link to="/" onClick={close} className="wordmark">
          <svg aria-hidden="true" viewBox="0 0 60 46" width="48" fill="currentColor">
            <path d="M2 32Q17 32 29 44Q16 38 0 39ZM58 32Q43 32 31 44Q44 38 60 39Z" />
            <path
              fill="var(--color-teal-dark)"
              d="M6 21Q23 23 29 41Q20 31 4 29ZM54 21Q37 23 31 41Q40 31 56 29Z"
            />
            <path
              stroke="#efa600"
              strokeWidth="4.6"
              strokeLinecap="round"
              d="M16 13v4m7-10v14m7-18v24m7-18v12m7-8v4"
            />
          </svg>
          {t('appName')}
        </Link>
        <button
          ref={menuButton}
          type="button"
          className="order-2 lg:hidden grid place-items-center"
          aria-controls="site-nav"
          aria-expanded={open}
          aria-label={t('nav.toggle')}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          id="site-nav"
          className={open ? 'site-links expanded' : 'site-links'}
          aria-label={t('nav.main')}
        >
          {pathname === '/' ? (
            <a href="#lesson" onClick={close}>
              {t('landing.cycleTitle')}
            </a>
          ) : (
            link('/', 'nav.home')
          )}
          {user?.role === 'student' && (
            <>
              {link('/dashboard', 'nav.dashboard')}
              {link('/solve', 'nav.askDoubt')}
            </>
          )}
          {user?.role === 'teacher' && link('/teacher', 'nav.teacher')}
          {teacherDemo && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                close();
                teacherDemo();
              }}
            >
              {t('landing.ctaDemoTeacher')}
            </button>
          )}
          {user ? (
            <button className="account" type="button" onClick={signOut}>
              <LogOut size={17} />
              {t('nav.logout')}
            </button>
          ) : (
            <Link className="account" to="/auth" onClick={close}>
              {t('nav.login')}
            </Link>
          )}
        </nav>
        <LanguageSelector />
      </div>
    </header>
  );
}
