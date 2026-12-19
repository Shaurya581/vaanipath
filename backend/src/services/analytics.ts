import type { ChapterRecord, QuestionRecord, QuizRecord, TeacherAnalytics } from '../types/api.js';

// Only these canonical labels may leave the classroom query. Never echo untrusted model text.
const terms = {
  Chlorophyll: /chlorophyll|क्लोरोफिल|हरितलवक|குளோரோபில்|பச்சையம்/iu,
  Photosynthesis: /photosynthesis|प्रकाश संश्लेषण|ஒளிச்சேர்க்கை|prakash sanshleshan/iu,
  Stomata: /stomata|रंध्र|स्टोमेटा|இலைத்துளை|ஸ்டோமாட்டா/iu,
  Parasitism: /parasit|cuscuta|amarbel|परजीवी|ஒட்டுண்ணி/iu,
  Symbiosis: /symbiosis|सहजीव|கூட்டுயிர்/iu,
  'Nitrogen fixation': /nitrogen fixation|rhizobium|नाइट्रोजन स्थिरीकरण|ரைசோபியம்/iu,
  Saprotrophs: /saprotroph|मृतजीवी|சாறுண்ணி/iu,
  Nutrition: /nutrition|पोषण|ஊட்டச்சத்து/iu,
};
function concept(text: string) {
  return Object.entries(terms).find(([, pattern]) => pattern.test(text))?.[0];
}

export function missedConcepts(quiz: QuizRecord, answers: number[]) {
  return quiz.questions.flatMap((q, i) => {
    if (q.correctIndex === answers[i]) return [];
    const label = concept(q.options[q.correctIndex]) ?? concept(q.question);
    return label ? [label] : [];
  });
}

export type Summary = Pick<QuestionRecord, 'questionId' | 'chapterId' | 'language' | 'createdAt'> & {
  aiResponse: Pick<QuestionRecord['aiResponse'], 'importantConcepts'>;
};

export function buildAnalytics(
  records: Summary[],
  chapters: Map<string, ChapterRecord>,
  mistakes: string[]
): TeacherAnalytics {
  const counts = new Map<string, number>();
  const chapterCounts = new Map<string, number>();
  const missed = new Map<string, number>();
  for (const name of mistakes) {
    if (Object.hasOwn(terms, name)) missed.set(name, (missed.get(name) ?? 0) + 1);
  }
  const summaries = records.map((q) => {
    const topic = q.aiResponse.importantConcepts.map(concept).find(Boolean) ?? 'General Doubt';
    counts.set(topic, (counts.get(topic) ?? 0) + 1);
    chapterCounts.set(q.chapterId, (chapterCounts.get(q.chapterId) ?? 0) + 1);
    return {
      questionId: q.questionId,
      chapterId: q.chapterId,
      language: q.language,
      createdAt: q.createdAt,
      questionText: topic,
    };
  });
  return {
    totalQuestions: records.length,
    topDoubts: [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([topic, count]) => ({ topic, count, sampleQuestion: topic })),
    chapterDistribution: [...chapterCounts].map(([chapterId, count]) => ({
      chapterId,
      chapterName: chapters.get(chapterId)?.chapterName ?? chapterId,
      count,
    })),
    misunderstoodConcepts: [...missed]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([concept, count]) => ({ concept, count })),
    recentQuestions: summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10),
  };
}
