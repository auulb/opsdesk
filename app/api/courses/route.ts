import { NextResponse } from 'next/server';
import { COURSE_METAS } from '@/lib/seed';

/**
 * GET /api/courses
 * 返回课程元信息（标题/时长/及格线/题量），不含任何题目与答案。
 */

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ok: true, courses: COURSE_METAS });
}
