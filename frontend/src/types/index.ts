export type LanguageCode = 'en' | 'hi' | 'hinglish' | 'ta';

export type UserRole = 'student' | 'teacher';

export interface UserProfile {
  userId: string;
  name: string;
  role: UserRole;
  preferredLanguage: LanguageCode;
  class: number;
  createdAt: string;
  isDemo?: boolean;
}

export interface DoubtAnswer {
  directAnswer: string;
  stepByStepExplanation: string[];
  importantConcepts: string[];
  textbookReference: string | null;
  isAvailableInText: boolean;
}

export interface QuestionRecord {
  questionId: string;
  userId: string;
  chapterId: string;
  questionText: string;
  language: LanguageCode;
  textbookReference: string | null;
  aiResponse: DoubtAnswer;
  createdAt: string;
}

export interface QuizQuestionPublic {
  id: string;
  question: string;
  options: [string, string, string, string];
}

export interface QuizEvaluationItem {
  id: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface TeacherAnalytics {
  totalQuestions: number;
  topDoubts: { topic: string; count: number; sampleQuestion: string }[];
  chapterDistribution: { chapterId: string; chapterName: string; count: number }[];
  misunderstoodConcepts: { concept: string; count: number }[];
  recentQuestions: {
    questionId: string;
    chapterId: string;
    questionText: string;
    language: LanguageCode;
    createdAt: string;
  }[];
}
