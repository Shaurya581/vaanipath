import { AnswerPage } from './pages/AnswerPage';
import { DoubtSolverPage } from './pages/DoubtSolverPage';
import { StudentDashboard } from './pages/StudentDashboard';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { QuizPage } from './pages/QuizPage';
import { TeacherDashboard } from './pages/TeacherDashboard';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { AuthPage } from './pages/AuthPage';
import { LandingPage } from './pages/LandingPage';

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
                <ProtectedRoute requiredRole="student">
                  <StudentDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/solve"
              element={
                <ProtectedRoute requiredRole="student">
                  <DoubtSolverPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/answer/:questionId"
              element={
                <ProtectedRoute requiredRole="student">
                  <AnswerPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/quiz/:quizId"
              element={
                <ProtectedRoute requiredRole="student">
                  <QuizPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teacher"
              element={
                <ProtectedRoute requiredRole="teacher">
                  <TeacherDashboard />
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
