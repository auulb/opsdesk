import { NextResponse } from 'next/server';
import { COURSES } from '@/lib/seed';
import { gradeExam } from '@/lib/grading';

/**
 * POST /api/exam-grade
 * 服务端判分：前端只提交选项下标，答案比对与合计都在服务端完成。
 * 请求：{ courseId: 'course-mes', employee: '刘涛', answers: { 'mes-q1': 1, ... } }
 */

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  let body: { courseId?: string; employee?: string; answers?: Record<string, number> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: '请求体必须是合法 JSON' }, { status: 400 });
  }

  const course = COURSES.find((c) => c.id === body.courseId);
  if (!course) {
    return NextResponse.json({ ok: false, error: `课程不存在：${body.courseId ?? '(空)'}` }, { status: 404 });
  }

  const answers = body.answers;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    return NextResponse.json({ ok: false, error: 'answers 必须是 { 题目ID: 选项下标 } 对象' }, { status: 422 });
  }

  const answered = Object.keys(answers).length;
  if (answered < course.questions.length) {
    return NextResponse.json(
      { ok: false, error: `还有 ${course.questions.length - answered} 道题未作答`, answered, required: course.questions.length },
      { status: 422 }
    );
  }

  const result = gradeExam(course, answers);
  return NextResponse.json({
    ok: true,
    employee: body.employee ?? '匿名',
    course: { id: course.id, title: course.title, passScore: course.passScore },
    result,
    gradedAt: new Date().toISOString(),
  });
}
