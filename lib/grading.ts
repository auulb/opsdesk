/**
 * 在线测评判分（只在服务端执行）
 * ------------------------------------------------------------
 * 关键设计：题库的 answerIndex 永远不出现在下发给浏览器的 JSON 里。
 * 前端只提交 { questionId: 选项下标 }，由 Route Handler 用本文件判分。
 */

import type { Course, ExamQuestion, PublicExamQuestion } from './types';

export interface GradeResult {
  score: number;
  total: number;
  passed: boolean;
  passScore: number;
  correctIds: string[];
  wrongIds: string[];
  accuracy: number;
}

/** 剔除答案后的课程数据，可安全下发前端 */
export function toPublicQuestions(course: Course): PublicExamQuestion[] {
  return course.questions.map((q: ExamQuestion) => ({
    id: q.id,
    stem: q.stem,
    options: q.options,
    score: q.score,
  }));
}

export function gradeExam(course: Course, answers: Record<string, number>): GradeResult {
  const correctIds: string[] = [];
  const wrongIds: string[] = [];
  let score = 0;
  let total = 0;

  for (const q of course.questions) {
    total += q.score;
    const picked = answers?.[q.id];
    if (picked === q.answerIndex) {
      score += q.score;
      correctIds.push(q.id);
    } else {
      wrongIds.push(q.id);
    }
  }

  return {
    score,
    total,
    passed: score >= course.passScore,
    passScore: course.passScore,
    correctIds,
    wrongIds,
    accuracy: total === 0 ? 0 : Math.round((score / total) * 100),
  };
}
