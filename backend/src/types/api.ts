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

export interface ChapterRecord {
  chapterId: string;
  class: number;
  subject: string;
  chapterName: string;
  textbookInformation: string;
}

export interface DoubtAnswer {
  directAnswer: string;
  stepByStepExplanation: string[];
  importantConcepts: string[];
  textbookReference: string | null;
  isAvailableInText: boolean;
  evidenceStatus?: 'supported' | 'not_found' | 'unclear';
  outsideMaterialExplanation?: string | null;
  needsClearerUpload?: boolean;
}

export interface QuestionRecord {
  classroomId?: string;
  questionId: string;
  userId: string;
  chapterId: string;
  questionText: string;
  language: LanguageCode;
  studyContext?: {
    classLevel?: string;
    subject?: string;
    board?: string;
    chapter?: string;
  };
  resourceReferences?: Array<{ displayName: string; mimeType: string }>;
  textbookReference: string | null;
  aiResponse: DoubtAnswer;
  createdAt: string;
}

export interface QuizQuestionPublic {
  id: string;
  question: string;
  options: [string, string, string, string];
}

export interface QuizQuestionFull extends QuizQuestionPublic {
  correctIndex: number;
  explanation: string;
}

export interface QuizRecord {
  classroomId?: string;
  quizId: string;
  chapterId: string;
  userId: string;
  language: LanguageCode;
  questions: QuizQuestionFull[];
  score: number | null;
  createdAt: string;
}

export interface QuizEvaluationItem {
  id: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface DoubtCluster {
  topic: string;
  count: number;
  sampleQuestion: string;
}

export interface ChapterStat {
  chapterId: string;
  chapterName: string;
  count: number;
}

export interface ConceptStat {
  concept: string;
  count: number;
}

export interface AnonymisedQuestion {
  questionId: string;
  chapterId: string;
  questionText: string;
  language: LanguageCode;
  createdAt: string;
}

export interface TeacherAnalytics {
  totalQuestions: number;
  topDoubts: DoubtCluster[];
  chapterDistribution: ChapterStat[];
  misunderstoodConcepts: ConceptStat[];
  recentQuestions: AnonymisedQuestion[];
}
