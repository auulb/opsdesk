import { NextResponse } from 'next/server';
import { COURSES } from '@/lib/seed';
import { toPublicQuestions } from '@/lib/grading';

/**
 * GET /api/courses/[courseId]
 * 下发试卷：题目 + 选项 + 分值，但不含 answerIndex。
 * 打开浏览器 Network 面板也看不到正确答案——答案只存在服务端内存。
 */

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await ctx.params;
  const course = COURSES.find((c) => c.id === courseId);
  if (!course) {
    return NextResponse.json({ ok: false, error: `课程不存在：${courseId}` }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    course: {
      id: course.id,
      title: course.title,
      summary: course.summary,
      durationMin: course.durationMin,
      passScore: course.passScore,
      questionCount: course.questionCount,
    },
    questions: toPublicQuestions(course),
  });
}
