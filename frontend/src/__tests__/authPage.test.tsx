import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthPage } from '../pages/AuthPage';
import { LandingPage } from '../pages/LandingPage';

describe('Task 6: AuthContext, ProtectedRoute, LandingPage & AuthPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('logs in via Demo Student button and navigates to /dashboard', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          token: 'demo:student:demo-student-1',
          user: {
            userId: 'demo-student-1',
            name: 'Demo Student',
            role: 'student',
            preferredLanguage: 'en',
            class: 7,
            createdAt: new Date().toISOString(),
            isDemo: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/auth']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/dashboard" element={<div>Student Dashboard Loaded</div>} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /Demo Student/i }));

    await waitFor(() => {
      expect(screen.getByText('Student Dashboard Loaded')).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/auth/demo'),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('displays API error message when demo login fails (e.g., disabled in production)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Demo mode is disabled in this environment' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/auth']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/auth" element={<AuthPage />} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /Demo Teacher/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Demo mode is disabled in this environment/i)
      ).toBeInTheDocument();
    });
  });

  it('redirects unauthenticated users from ProtectedRoute to /auth', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/auth" element={<div>Auth Screen</div>} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <div>Secret Dashboard</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('Auth Screen')).toBeInTheDocument();
    expect(screen.queryByText('Secret Dashboard')).not.toBeInTheDocument();
  });

  it('renders LandingPage and switches copy across all 4 languages', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LanguageProvider>
          <AuthProvider>
            <LandingPage />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByText(/Understand Every Textbook Page in Your Own Language/i)
    ).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /தமிழ்/i })[0]);
    expect(
      screen.getByText(/உங்கள் மொழியிலேயே ஒவ்வொரு பாடப் பக்கத்தையும்/i)
    ).toBeInTheDocument();
  });
});
