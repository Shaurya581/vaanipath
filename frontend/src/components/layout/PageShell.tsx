import type { ReactNode } from 'react';
import { Navbar } from './Navbar';

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#0F172A]">
      <Navbar />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
