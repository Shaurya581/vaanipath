import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { LANGUAGES, translate } from '../i18n';
import { AuthPage } from '../pages/AuthPage';
import { LandingPage } from '../pages/LandingPage';
import { demo, health } from '../test/authFixtures';

function mount(path = '/auth') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <LanguageProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route
              path="/dashboard"
              element={<ProtectedRoute>Student Dashboard Loaded</ProtectedRoute>}
            />
            <Route
              path="/teacher"
              element={
                <ProtectedRoute requiredRole="teacher">Teacher Dashboard Loaded</ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </LanguageProvider>
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

it.each(['student', 'teacher'] as const)(
  'starts a verified demo %s session and routes by role',
  async (role) => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (path) =>
        Response.json(String(path).endsWith('/health') ? health : demo(role))
      );
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: new RegExp('Demo ' + role, 'i') }));
    expect(
      await screen.findByText(
        role === 'teacher' ? 'Teacher Dashboard Loaded' : 'Student Dashboard Loaded'
      )
    ).toBeInTheDocument();
    const post = fetch.mock.calls.find(([url]) => String(url).endsWith('/api/auth/demo'))?.[1];
    expect(post?.method).toBe('POST');
    expect(JSON.parse(String(post?.body))).toEqual({ role, preferredLanguage: 'en' });
  }
);

it.each(['/auth', '/'])('hides demo access when disabled at %s', async (path) => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json({ ...health, demoModeEnabled: false }));
  mount(path);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.queryByText(/demo|teacher dashboard/i)).toBeNull();
});

it('redirects unauthenticated users from ProtectedRoute', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(health));
  mount('/dashboard');
  expect(await screen.findByText('Welcome to VaaniPath')).toBeInTheDocument();
  expect(screen.queryByText('Student Dashboard Loaded')).toBeNull();
});

it('switches the landing page, document title and menu labels across all four languages', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(health));
  const user = userEvent.setup();
  mount('/');
  for (const { code, label, htmlLang } of LANGUAGES) {
    await user.click(screen.getAllByRole('button', { name: label })[0]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      translate(code, 'landing.heroTitle')
    );
    expect(document.title).toContain(translate(code, 'tagline'));
    expect(document.documentElement.lang).toBe(htmlLang);
    expect(
      screen.getByRole('navigation', { name: translate(code, 'nav.main') })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: translate(code, 'nav.toggle') })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  }
});

it('translates a server error live without displaying backend details', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (path) =>
    String(path).endsWith('/health')
      ? Response.json(health)
      : Response.json({ code: 'FORBIDDEN', error: 'sensitive details' }, { status: 403 })
  );
  const user = userEvent.setup();
  mount();
  await user.click(await screen.findByRole('button', { name: /Demo Teacher/i }));
  const alert = await screen.findByRole('alert');
  for (const { code, label } of LANGUAGES) {
    await user.click(screen.getAllByRole('button', { name: label })[0]);
    expect(alert).toHaveTextContent(translate(code, 'errors.FORBIDDEN'));
    expect(alert).not.toHaveTextContent(/sensitive|FORBIDDEN/);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      translate(code, 'auth.title')
    );
  }
});

it('returns home when signing out on a restored protected route', async () => {
  const { App } = await import('../App');
  const teacher = demo('teacher');
  sessionStorage.setItem('vaanipath_session', JSON.stringify(teacher));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (path) => {
    if (String(path).endsWith('/health')) return Response.json(health);
    if (String(path).endsWith('/logout')) return Response.json({ ok: true });
    return Response.json(teacher);
  });
  window.history.replaceState(null, '', '/teacher');
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Sign Out' }));
  await waitFor(() => expect(window.location.pathname).toBe('/'));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Understand Every Textbook');
});
