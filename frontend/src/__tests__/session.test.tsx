import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LanguageProvider, useLanguage } from '../context/LanguageContext';
import { demo, health, pendingResponse } from '../test/authFixtures';

const firebase = vi.hoisted(() => ({
  auth: null as null | { currentUser: unknown },
  observe: (_user: unknown) => {},
  signIn: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('../config/firebase', () => ({
  getFirebaseClientAuth: () => firebase.auth,
  isFirebaseClientConfigured: true,
}));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, listener: typeof firebase.observe) => {
    firebase.observe = listener;
    return () => {};
  },
  signInWithEmailAndPassword: firebase.signIn,
  signOut: firebase.signOut,
}));

function Session() {
  const { user, loading, logout, loginWithEmail, loginDemo } = useAuth();
  const { language, setLanguage } = useLanguage();
  return (
    <>
      <output>
        {loading ? 'pending' : (user?.userId ?? 'none')}-{language}
      </output>
      <button onClick={() => void logout()}>logout</button>
      <button onClick={() => void loginDemo('teacher').catch(() => {})}>demo</button>
      <button onClick={() => void loginWithEmail('a@b.c', 'pw').catch(() => {})}>email</button>
      <button onClick={() => setLanguage('ta')}>Tamil</button>
      <button onClick={() => setLanguage('hi')}>Hindi</button>
      <Routes>
        <Route
          path="/teacher"
          element={<ProtectedRoute requiredRole="teacher">sensitive</ProtectedRoute>}
        />
        <Route path="/auth" element={<p>login</p>} />
        <Route path="/dashboard" element={<p>student</p>} />
      </Routes>
    </>
  );
}

function mount(handle: (path: string, request?: RequestInit) => Response | Promise<Response>) {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (path, request) =>
      String(path).endsWith('/health') ? Response.json(health) : handle(String(path), request)
    );
  render(
    <MemoryRouter initialEntries={['/teacher']}>
      <LanguageProvider>
        <AuthProvider>
          <Session />
        </AuthProvider>
      </LanguageProvider>
    </MemoryRouter>
  );
  return fetch;
}

afterEach(() => {
  vi.restoreAllMocks();
  firebase.signIn.mockReset();
  firebase.signOut.mockReset();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
  firebase.auth = null;
});

const teacher = demo('teacher');
const profile = { ...teacher.user, userId: 'fb', preferredLanguage: 'hi', isDemo: false };

it('never renders a forged localStorage teacher and purges legacy credentials', async () => {
  localStorage.setItem('vaanipath_session', JSON.stringify(teacher));
  mount(() => new Response(null, { status: 401 }));
  expect(screen.queryByText('sensitive')).toBeNull();
  expect(await screen.findByText('login')).toBeInTheDocument();
  expect(localStorage.getItem('vaanipath_session')).toBeNull();
});

it('waits for backend verification and uses the returned role, never a stored role', async () => {
  sessionStorage.setItem('vaanipath_session', JSON.stringify(teacher));
  const reply = pendingResponse();
  mount(() => reply.promise);
  expect(screen.queryByText('sensitive')).toBeNull();
  expect(screen.queryByText('login')).toBeNull();
  reply.resolve(Response.json({ user: demo('student').user }));
  expect(await screen.findByText('student')).toBeInTheDocument();
});

it('does not resurrect an interrupted demo login after logout', async () => {
  const reply = pendingResponse();
  mount(() => reply.promise);
  fireEvent.click(screen.getByText('demo'));
  fireEvent.click(screen.getByText('logout'));
  await act(async () => reply.resolve(Response.json(teacher)));
  expect(screen.getByText('none-en')).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
});

it('restores only verified demos, revokes their bearer and clears storage on logout', async () => {
  sessionStorage.setItem('vaanipath_session', JSON.stringify(teacher));
  const fetch = mount((path) =>
    Response.json(path.endsWith('/logout') ? { ok: true } : { user: teacher.user })
  );
  expect(await screen.findByText('sensitive')).toBeInTheDocument();
  fireEvent.click(screen.getByText('logout'));
  expect(await screen.findByText('login')).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
  const logout = fetch.mock.calls.find(([url]) => String(url).endsWith('/logout'));
  expect(logout?.[1]?.method).toBe('POST');
  expect(new Headers(logout?.[1]?.headers).get('Authorization')).toBe('Bearer ' + teacher.token);
});

it('drops the active demo at expiry', async () => {
  vi.useFakeTimers();
  sessionStorage.setItem(
    'vaanipath_session',
    JSON.stringify({ ...teacher, expiresAt: new Date(Date.now() + 500).toISOString() })
  );
  mount(() => Response.json({ user: teacher.user }));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText('sensitive')).toBeInTheDocument();
  await act(async () => vi.advanceTimersByTimeAsync(501));
  expect(screen.getByText('login')).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
});

it('uses fresh Firebase credentials for language PATCH and clears on observer sign-out', async () => {
  let idToken = 'first';
  const currentUser = { uid: 'fb', getIdToken: async () => idToken };
  firebase.auth = { currentUser };
  const fetch = mount((_, request) =>
    Response.json({
      user: {
        ...profile,
        preferredLanguage: request?.method === 'PATCH' ? 'ta' : 'hi',
      },
    })
  );
  await act(async () => firebase.observe(currentUser));
  expect(await screen.findByText('sensitive')).toBeInTheDocument();
  expect(screen.getByText('fb-hi')).toBeInTheDocument();
  expect(localStorage.getItem('vaanipath_session')).toBeNull();
  expect(sessionStorage.length).toBe(0);
  idToken = 'second';
  fireEvent.click(screen.getByText('Tamil'));
  await waitFor(() =>
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true)
  );
  const patch = fetch.mock.calls.find(([, init]) => init?.method === 'PATCH')![1]!;
  expect(new Headers(patch.headers).get('Authorization')).toBe('Bearer second');
  expect(JSON.parse(String(patch.body))).toEqual({ preferredLanguage: 'ta' });
  firebase.auth.currentUser = null;
  await act(async () => firebase.observe(null));
  expect(screen.getByText('none-ta')).toBeInTheDocument();
  expect(screen.getByText('login')).toBeInTheDocument();
});

it('ignores a delayed Firebase profile after switching to demo, then clears demo on email login', async () => {
  const fb = { uid: 'fb', getIdToken: async () => 'id' };
  firebase.auth = { currentUser: fb };
  firebase.signOut.mockImplementation(async () => {
    firebase.auth!.currentUser = null;
    firebase.observe(null);
  });
  firebase.signIn.mockImplementation(async () => {
    firebase.auth!.currentUser = fb;
    firebase.observe(fb);
    return { user: fb };
  });
  const delayed = pendingResponse();
  let first = true;
  mount((path) => {
    if (path.endsWith('/demo')) return Response.json(teacher);
    if (path.endsWith('/logout')) return Response.json({ ok: true });
    if (first) {
      first = false;
      return delayed.promise;
    }
    return Response.json({ user: profile });
  });
  act(() => {
    firebase.observe(fb);
  });
  await waitFor(() => expect(first).toBe(false));
  fireEvent.click(screen.getByText('demo'));
  expect(await screen.findByText('demo-id-en')).toBeInTheDocument();
  await act(async () => delayed.resolve(Response.json({ user: profile })));
  expect(screen.getByText('demo-id-en')).toBeInTheDocument();
  expect(firebase.auth.currentUser).toBeNull();
  const stored = JSON.parse(sessionStorage.getItem('vaanipath_session')!);
  expect(stored).toEqual({ token: teacher.token, expiresAt: teacher.expiresAt });
  fireEvent.click(screen.getByText('email'));
  expect(await screen.findByText('fb-hi')).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
});

it('clears active sessions on unauthorized API responses', async () => {
  sessionStorage.setItem('vaanipath_session', JSON.stringify(teacher));
  mount((_, init) =>
    init?.method === 'PATCH' ? new Response(null, { status: 401 }) : Response.json(teacher)
  );
  expect(await screen.findByText('sensitive')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Tamil'));
  expect(await screen.findByText('login')).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
});

it('serializes rapid language changes without replaying the latest write', async () => {
  const delayed = pendingResponse();
  const writes: string[] = [];
  const final = pendingResponse();
  sessionStorage.setItem('vaanipath_session', JSON.stringify(teacher));
  mount((_, init) => {
    if (init?.method !== 'PATCH') return Response.json(teacher);
    const { preferredLanguage } = JSON.parse(String(init.body));
    writes.push(preferredLanguage);
    return preferredLanguage === 'ta' ? delayed.promise : final.promise;
  });
  await screen.findByText('sensitive');
  await act(async () => {
    fireEvent.click(screen.getByText('Tamil'));
  });
  fireEvent.click(screen.getByText('Hindi'));
  expect(screen.getByText('demo-id-hi')).toBeInTheDocument();
  expect(writes).toEqual(['ta']);
  await act(async () =>
    delayed.resolve(Response.json({ user: { ...teacher.user, preferredLanguage: 'ta' } }))
  );
  await act(async () =>
    final.resolve(Response.json({ user: { ...teacher.user, preferredLanguage: 'hi' } }))
  );
  expect(writes).toEqual(['ta', 'hi']);
  expect(screen.getByText('demo-id-hi')).toBeInTheDocument();
});

it('signs out an abandoned Firebase login that resolves after logout', async () => {
  const fb = { uid: 'fb', getIdToken: async () => 'id' };
  const reply = pendingResponse();
  firebase.auth = { currentUser: null };
  firebase.signIn.mockImplementation(async () => {
    await reply.promise;
    firebase.auth!.currentUser = fb;
    firebase.observe(fb);
    return { user: fb };
  });
  firebase.signOut.mockImplementation(async () => {
    firebase.auth!.currentUser = null;
  });
  mount(() => Response.json({ user: profile }));
  fireEvent.click(screen.getByText('email'));
  fireEvent.click(screen.getByText('logout'));
  await act(async () => reply.resolve(Response.json({})));
  expect(screen.getByText('none-en')).toBeInTheDocument();
  expect(firebase.auth.currentUser).toBeNull();
});

it('does not let a preference response change the verified role', async () => {
  sessionStorage.setItem('vaanipath_session', JSON.stringify(teacher));
  mount((_, init) =>
    init?.method === 'PATCH'
      ? Response.json({ user: { ...teacher.user, preferredLanguage: 'ta', role: 'student' } })
      : Response.json(teacher)
  );
  await screen.findByText('sensitive');
  await act(async () => {
    fireEvent.click(screen.getByText('Tamil'));
  });
  expect(screen.queryByText('student')).toBeNull();
  expect(screen.getByText('sensitive')).toBeInTheDocument();
});

it('clears a protected view on a Firebase refresh rejection and signs out the invalid account', async () => {
  const currentUser = {
    uid: 'fb',
    getIdToken: vi
      .fn()
      .mockResolvedValueOnce('id')
      .mockRejectedValueOnce({ code: 'auth/user-token-expired' }),
  };
  firebase.auth = { currentUser };
  firebase.signOut.mockImplementation(async () => {
    firebase.auth!.currentUser = null;
  });
  mount(() => Response.json({ user: profile }));
  await act(async () => firebase.observe(currentUser));
  await screen.findByText('sensitive');
  await act(async () => {
    fireEvent.click(screen.getByText('Tamil'));
  });
  expect(screen.queryByText('sensitive')).toBeNull();
  expect(firebase.auth.currentUser).toBeNull();
});

it('revokes a newly issued demo bearer when logout wins the login race', async () => {
  const reply = pendingResponse();
  const fetch = mount((path) =>
    path.endsWith('/logout') ? Response.json({ ok: true }) : reply.promise
  );
  fireEvent.click(screen.getByText('demo'));
  fireEvent.click(screen.getByText('logout'));
  await act(async () => reply.resolve(Response.json(teacher)));
  expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/logout'))).toBe(true);
  expect(sessionStorage.length).toBe(0);
});
