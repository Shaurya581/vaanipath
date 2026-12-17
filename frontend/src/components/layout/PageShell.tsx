import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Navbar } from './Navbar';

export function PageShell({ children }: { children: ReactNode }) {
  const { error } = useAuth();
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen flex flex-col bg-warm-white text-ink">
      <Navbar />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6 sm:py-8">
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
