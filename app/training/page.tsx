'use client';

import React, { useState } from 'react';
import { useStore } from '@/lib/store';
import { fmtDateTime, relTime } from '@/lib/format';
import { Badge, Btn, Card, Drawer, Empty, Field, Icon, Progress } from '@/components/ui';
import type { PublicExamQuestion } from '@/lib/types';
import type { GradeResult } from '@/lib/grading';

interface Paper {
  courseId: string;
  title: string;
  summary: string;
  durationMin: number;
  passScore: number;
  questions: PublicExamQuestion[];
}

type GradeResponse = {
  ok: boolean;
  error?: string;
  employee?: string;
  course?: { id: string; title: string; passScore: number };
  result?: GradeResult;
  gradedAt?: string;
};

export default function TrainingPage() {
  const { state, now, toast, addExamRecord } = useStore();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [loading, setLoading] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ grade: GradeResult; title: string; employee: string } | null>(null);
  const [employee, setEmployee] = useState('李思远');
  const [submitting, setSubmitting] = useState(false);

  const startExam = async (courseId: string) => {
    setLoading(true);
    setAnswers({});
    setResult(null);
    setPaper(null);
    try {
      const res = await fetch(`/api/courses/${courseId}`, { cache: 'no-store' });
      const data = (await res.json()) as
        | { ok: true; course: Omit<Paper, 'courseId' | 'questions'>; questions: PublicExamQuestion[] }
        | { ok: false; error: string };
      if (!data.ok) {
        toast(data.error, 'err');
        return;
      }
      setPaper({ courseId, ...data.course, questions: data.questions });
    } catch {
      toast('试卷加载失败，请检查网络', 'err');
    } finally {
      setLoading(false);
    }
  };

  const submit = async () => {
    if (!paper) return;
    if (Object.keys(answers).length < paper.questions.length) {
      toast(`还有 ${paper.questions.length - Object.keys(answers).length} 道题未作答`, 'err');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/exam-grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: paper.courseId, employee, answers }),
      });
      const data = (await res.json()) as GradeResponse;
      if (!res.ok || !data.ok || !data.result) {
        toast(data.error ?? '判分失败', 'err');
        return;
      }
      setResult({ grade: data.result, title: paper.title, employee });
      addExamRecord({
        courseId: paper.courseId,
        employee,
        score: data.result.score,
        total: data.result.total,
        passScore: data.result.passScore,
        passed: data.result.passed,
        wrongCount: data.result.wrongIds.length,
      });
      toast(
        `判分完成：${data.result.score}/${data.result.total} 分，${data.result.passed ? '通过' : '未通过'}`,
        data.result.passed ? 'ok' : 'err'
      );
    } catch {
      toast('提交失败，请检查网络', 'err');
    } finally {
      setSubmitting(false);
    }
  };

  const passRate = () => {
    if (state.exams.length === 0) return 0;
    return Math.round((state.exams.filter((e) => e.passed).length / state.exams.length) * 100);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>培训与测评</h1>
          <p>
            对应岗位职责第三条「负责对公司员工进行信息系统软件使用培训」。
            课程按系统拆分，测评为在线单选自动判分：<b>答案不出浏览器</b>——试卷由
            <span className="code-inline"> /api/courses/[id]</span> 下发且已剔除答案，判分走
            <span className="code-inline"> /api/exam-grade</span>。
          </p>
        </div>
        <div className="page-head-actions">
          <Field label="参训员工">
            <input className="input" style={{ width: 150 }} value={employee} onChange={(e) => setEmployee(e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="grid g4">
        <Card>
          <div className="stat-inline">
            <div>
              <b>{state.courses.length}</b>
              <span>课程数</span>
            </div>
            <div>
              <b>{state.exams.length}</b>
              <span>测评记录</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            <div>
              <b style={{ color: passRate() >= 80 ? 'var(--ok)' : 'var(--warn)' }}>{passRate()}%</b>
              <span>通过率</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            <div>
              <b>{state.exams.filter((e) => !e.passed).length}</b>
              <span>待补考</span>
            </div>
          </div>
        </Card>
        <Card>
          <div className="stat-inline">
            <div>
              <b>{state.courses.reduce((a, c) => a + c.questionCount, 0)}</b>
              <span>题库题目</span>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid g3">
        {state.courses.map((c) => {
          const done = state.exams.filter((e) => e.courseId === c.id);
          const passed = done.some((e) => e.passed);
          return (
            <Card key={c.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {c.systems.map((s) => (
                    <Badge key={s} tone="accent">
                      {s}
                    </Badge>
                  ))}
                </div>
                {passed && <Badge tone="ok">已通过</Badge>}
              </div>
              <h3 className="card-title" style={{ marginTop: 9, fontSize: 14.5 }}>
                {c.title}
              </h3>
              <p className="card-sub" style={{ marginTop: 5 }}>
                {c.summary}
              </p>
              <dl className="kv" style={{ marginTop: 10 }}>
                <dt>时长</dt>
                <dd>{c.durationMin} 分钟</dd>
                <dt>题量</dt>
                <dd>{c.questionCount} 题</dd>
                <dt>及格线</dt>
                <dd>{c.passScore} 分</dd>
                <dt>已考</dt>
                <dd>{done.length} 人次</dd>
              </dl>
              <div className="toolbar" style={{ marginTop: 12 }}>
                <Btn variant="primary" size="sm" onClick={() => startExam(c.id)}>
                  {passed ? '再考一次' : '开始测评'}
                </Btn>
              </div>
            </Card>
          );
        })}
      </div>

      <Card title="培训档案 / 测评记录" subtitle="自动记录得分、是否通过与错题数，可作为培训台账导出" flush>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>学员</th>
                <th>课程</th>
                <th className="num">得分</th>
                <th>结果</th>
                <th className="num">错题</th>
              </tr>
            </thead>
            <tbody>
              {state.exams.map((e) => {
                const course = state.courses.find((c) => c.id === e.courseId);
                return (
                  <tr key={e.id}>
                    <td className="mono">{fmtDateTime(e.at)}</td>
                    <td className="strong">{e.employee}</td>
                    <td>{course?.title ?? e.courseId}</td>
                    <td className="num strong">
                      {e.score}/{e.total}
                    </td>
                    <td>
                      <Badge tone={e.passed ? 'ok' : 'danger'}>{e.passed ? '通过' : '未通过'}</Badge>
                    </td>
                    <td className="num">{e.wrongCount}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {state.exams.length === 0 && <Empty title="还没有测评记录" desc="从上方课程卡片开始一次测评" />}
        </div>
      </Card>

      <Drawer
        open={!!paper || loading}
        title={paper ? paper.title : '正在从服务端获取试卷…'}
        subtitle={paper ? `${paper.questions.length} 题 · 及格 ${paper.passScore} 分 · 建议 ${paper.durationMin} 分钟内完成` : 'GET /api/courses/[id]'}
        onClose={() => {
          setPaper(null);
          setResult(null);
        }}
        footer={
          paper && !result ? (
            <>
              <Btn variant="subtle" onClick={() => setPaper(null)}>
                放弃
              </Btn>
              <Btn variant="primary" onClick={submit} disabled={submitting}>
                {submitting ? '判分中…' : '提交并由服务端判分'}
              </Btn>
            </>
          ) : result ? (
            <>
              <Btn variant="subtle" onClick={() => setPaper(null)}>
                关闭
              </Btn>
              <Btn
                onClick={() => {
                  setAnswers({});
                  setResult(null);
                }}
              >
                重新作答
              </Btn>
            </>
          ) : undefined
        }
      >
        {loading && <div className="empty">正在加载试卷…</div>}

        {paper && !result && (
          <>
            {paper.questions.map((q, idx) => (
              <div className="quiz-q" key={q.id}>
                <div className="quiz-stem">
                  <span className="qn">{idx + 1}</span>
                  {q.stem}
                  <span className="badge tone-muted" style={{ marginLeft: 8 }}>
                    {q.score} 分
                  </span>
                </div>
                <div className="quiz-opts">
                  {q.options.map((opt, i) => (
                    <div
                      key={i}
                      className={`quiz-opt ${answers[q.id] === i ? 'picked' : ''}`}
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
                      role="radio"
                      aria-checked={answers[q.id] === i}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setAnswers((a) => ({ ...a, [q.id]: i }));
                      }}
                    >
                      <span className="k">{String.fromCharCode(65 + i)}</span>
                      <span>{opt}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div className="note-box">
              已作答 {Object.keys(answers).length}/{paper.questions.length} 题。提交后由服务端比对答案并返回得分，
              前端只拿到「总分 / 是否通过 / 错题编号」，拿不到正确答案。
            </div>
          </>
        )}

        {result && (
          <>
            <div className={`kpi tone-${result.grade.passed ? 'ok' : 'danger'}`} style={{ textAlign: 'center' }}>
              <div className="kpi-label">{result.title}</div>
              <div className="kpi-value" style={{ justifyContent: 'center', fontSize: 40 }}>
                {result.grade.score}
                <span className="kpi-unit">/ {result.grade.total} 分</span>
              </div>
              <div className="kpi-hint">
                {result.employee} · {result.grade.passed ? '通过，可签发培训记录' : `未通过，及格线 ${result.grade.passScore} 分`}
              </div>
            </div>
            <div>
              <p className="section-title">正确率</p>
              <Progress value={result.grade.accuracy} tone={result.grade.passed ? 'ok' : 'danger'} />
              <p className="card-sub" style={{ marginTop: 6 }}>
                答对 {result.grade.correctIds.length} 题 / 共 {result.grade.correctIds.length + result.grade.wrongIds.length} 题
                {result.grade.wrongIds.length > 0 && `，错题编号：${result.grade.wrongIds.join('、')}`}
              </p>
            </div>
            <div className="note-box">
              记录已写入培训档案与审计日志。生产环境这里应当回写 HR / OA 培训模块，并可导出为培训台账。
            </div>
          </>
        )}
      </Drawer>

      <div className="note-box">
        <b>信息安全小细节：</b>打开浏览器开发者工具的 Network 面板看
        <span className="code-inline"> /api/courses/course-mes </span>的响应，题目里没有
        <span className="code-inline"> answerIndex </span>字段；正确答案只存在于服务端内存，前端无法通过改 JS 作弊。
        这是很多「考试系统」最容易翻车的地方。
      </div>
    </>
  );
}
