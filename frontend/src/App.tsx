import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { PageShell } from './components/layout/PageShell';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { AuthPage } from './pages/AuthPage';
import { LandingPage } from './pages/LandingPage';

function PlaceholderPage({ titleKey }: { titleKey: string }) {
  const { t } = useLanguage();
  return (
    <PageShell>
      <div className="rounded-2xl bg-white border border-slate-200 p-6">
        <h1 className="text-2xl font-bold text-[#0F2A4A]">{t(titleKey)}</h1>
      </div>
    </PageShell>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <PlaceholderPage titleKey="dashboard.welcome" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/solve"
              element={
                <ProtectedRoute>
                  <PlaceholderPage titleKey="doubtSolver.title" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/answer/:questionId"
              element={
                <ProtectedRoute>
                  <PlaceholderPage titleKey="answer.title" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/quiz/:quizId"
              element={
                <ProtectedRoute>
                  <PlaceholderPage titleKey="quiz.title" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher"
              element={
                <ProtectedRoute requiredRole="teacher">
                  <PlaceholderPage titleKey="teacher.title" />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}

export default App;
