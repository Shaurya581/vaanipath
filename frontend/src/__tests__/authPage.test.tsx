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

const recordings = vi.hoisted(() => ({ languages: [] as string[] }));
vi.mock('../services/landingAudioAssets', async (original) => ({
  ...(await original<typeof import('../services/landingAudioAssets')>()),
  hasLandingRecording: (language: string) => recordings.languages.includes(language),
}));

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
  recordings.languages = [];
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
    await user.click(await screen.findByRole('button', { name: new RegExp('Continue as a ' + role, 'i') }));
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
    await user.selectOptions(screen.getByRole('combobox'), label);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      translate(code, 'landing.heroTitle')
    );
    expect(screen.getByText(translate(code, 'landing.question'))).toBeVisible();
    expect(screen.getByText(translate(code, 'landing.explanation'))).toBeVisible();
    expect(
      screen.getByRole('link', { name: translate(code, 'landing.cycleTitle') })
    ).toHaveAttribute('href', '#lesson');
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
  await user.click(await screen.findByRole('button', { name: /Continue as a teacher/i }));
  const alert = await screen.findByRole('alert');
  for (const { code, label } of LANGUAGES) {
    await user.selectOptions(screen.getByRole('combobox'), label);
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
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Your study material, in your language.'
  );
});

it.each(['teacher', 'student'] as const)('opens the %s demo from the showcase', async (role) => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    Response.json(String(url).endsWith('/health') ? health : demo(role))
  );
  mount('/');
  await userEvent.click(
    await screen.findByRole('button', {
      name: role === 'teacher' ? 'For teachers' : 'Try student demo',
    })
  );
  expect(
    await screen.findByText(
      role === 'teacher' ? 'Teacher Dashboard Loaded' : 'Student Dashboard Loaded'
    )
  ).toBeVisible();
});

it('plays the controlled language asset and stops it when the language changes', async () => {
  recordings.languages = ['en', 'ta'];
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(health));
  mount('/');
  await userEvent.click(screen.getByRole('button', { name: 'Play' }));
  expect(play).toHaveBeenCalledOnce();
  expect(document.querySelector('audio')).toHaveAttribute('src', '/audio/landing-demo/en.wav');
  await userEvent.selectOptions(screen.getByRole('combobox'), 'ta');
  await waitFor(() => expect(pause).toHaveBeenCalled());
  expect(document.querySelector('audio')).toHaveAttribute('src', '/audio/landing-demo/ta.wav');
});

it('moves through the mobile menu by keyboard and returns focus on Escape', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(health));
  mount('/');
  const toggle = screen.getByRole('button', { name: 'Toggle navigation menu' });
  await userEvent.click(toggle);
  await userEvent.tab();
  expect(screen.getByRole('link', { name: 'How it works' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

it.each(LANGUAGES.map((l) => l.code))(
  'disables the homepage demo with a translated reason until %s is recorded',
  async (code) => {
    localStorage.setItem('vaanipath_language', code);
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(health));
    mount('/');
    const button = screen.getByRole('button', { name: translate(code, 'answer.play') });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(translate(code, 'landing.audioUnavailable'));
    expect(screen.getByText(translate(code, 'landing.audioUnavailable'))).toBeVisible();
    expect(document.querySelector('audio')).toBeNull();
    await userEvent.click(button);
    expect(play).not.toHaveBeenCalled();
  }
);

it('enables the homepage demo only for the languages that are recorded', async () => {
  recordings.languages = ['ta'];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(health));
  mount('/');
  expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled();
  await userEvent.selectOptions(screen.getByRole('combobox'), 'ta');
  expect(screen.getByRole('button', { name: translate('ta', 'answer.play') })).toBeEnabled();
  expect(screen.queryByText(translate('ta', 'landing.audioUnavailable'))).toBeNull();
});

it('keeps the sample answer available without speech support', async () => {
  recordings.languages = ['en'];
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('Recording missing'));
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(health));
  mount('/');
  await userEvent.click(screen.getByRole('button', { name: 'Play' }));
  expect(await screen.findByRole('status')).toHaveTextContent(
    translate('en', 'landing.audioUnavailable')
  );
  expect(screen.getByText(translate('en', 'landing.explanation'))).toBeVisible();
});
