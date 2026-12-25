import React, { useCallback, useEffect, useState } from 'react';
import { GraduationCap, Plus, Loader2, Pencil, Upload, Award, BookOpen, Trash2 } from 'lucide-react';
import { api } from '../services/api';

interface LessonDraft {
  lessonId: string;
  title: string;
  summary: string;
  contentType: 'VIDEO' | 'ARTICLE' | 'PDF';
  mediaUrl: string;
  bodyMarkdown: string;
  durationMinutes: number;
  order: number;
}

interface QuizDraft {
  questionId: string;
  prompt: string;
  optionsText: string;
  correctIndex: number;
}

export const AcademyManagement: React.FC = () => {
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('ONBOARDING');
  const [level, setLevel] = useState('BEGINNER');
  const [estimatedMinutes, setEstimatedMinutes] = useState('15');
  const [rewardPoints, setRewardPoints] = useState('50');
  const [passingScorePercent, setPassingScorePercent] = useState('70');
  const [certificateEnabled, setCertificateEnabled] = useState(true);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [displayOrder, setDisplayOrder] = useState('10');
  const [isFeatured, setIsFeatured] = useState(true);
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED' | 'ARCHIVED'>('PUBLISHED');
  const [lessons, setLessons] = useState<LessonDraft[]>([
    {
      lessonId: 'L1',
      title: 'Getting Started on ADPAYON',
      summary: 'Overview of platform rules and genuine earning channels.',
      contentType: 'ARTICLE',
      mediaUrl: '',
      bodyMarkdown: 'Welcome to ADPAYON Academy. Complete each module honestly to build skills.',
      durationMinutes: 5,
      order: 1,
    },
  ]);
  const [quizQuestions, setQuizQuestions] = useState<QuizDraft[]>([
    {
      questionId: 'Q1',
      prompt: 'How are rewards credited on ADPAYON?',
      optionsText: 'Verified completions only | Automatic fake cash | Password sharing',
      correctIndex: 0,
    },
  ]);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAcademyCourses();
      setCourses(res.data?.courses || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Academy courses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  const openCreate = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCategory('ONBOARDING');
    setLevel('BEGINNER');
    setEstimatedMinutes('15');
    setRewardPoints('50');
    setPassingScorePercent('70');
    setCertificateEnabled(true);
    setThumbnailUrl('');
    setDisplayOrder('10');
    setIsFeatured(true);
    setStatus('PUBLISHED');
    setLessons([
      {
        lessonId: 'L1',
        title: 'Lesson 1: Overview',
        summary: '',
        contentType: 'ARTICLE',
        mediaUrl: '',
        bodyMarkdown: '',
        durationMinutes: 5,
        order: 1,
      },
    ]);
    setQuizQuestions([]);
    setShowForm(true);
  };

  const openEdit = (c: any) => {
    setEditingId(c.id);
    setTitle(c.title || '');
    setDescription(c.description || '');
    setCategory(c.category || 'ONBOARDING');
    setLevel(c.level || 'BEGINNER');
    setEstimatedMinutes(String(c.estimatedMinutes || 15));
    setRewardPoints(String(c.rewardPoints || 0));
    setPassingScorePercent(String(c.passingScorePercent || 70));
    setCertificateEnabled(c.certificateEnabled !== false);
    setThumbnailUrl(c.thumbnailUrl || '');
    setDisplayOrder(String(c.displayOrder ?? 10));
    setIsFeatured(c.isFeatured !== false);
    setStatus(c.status || 'PUBLISHED');
    setLessons(
      (c.lessons || []).map((l: any, i: number) => ({
        lessonId: l.lessonId || `L${i + 1}`,
        title: l.title || '',
        summary: l.summary || '',
        contentType: l.contentType || 'ARTICLE',
        mediaUrl: l.mediaUrl || '',
        bodyMarkdown: l.bodyMarkdown || '',
        durationMinutes: l.durationMinutes || 5,
        order: l.order || i + 1,
      }))
    );
    setQuizQuestions(
      (c.quizQuestions || []).map((q: any, i: number) => ({
        questionId: q.questionId || `Q${i + 1}`,
        prompt: q.prompt || '',
        optionsText: (q.options || []).join(' | '),
        correctIndex: q.correctIndex ?? 0,
      }))
    );
    setShowForm(true);
  };

  const handleLessonMediaUpload = async (idx: number, file: File) => {
    setUploading(true);
    setError('');
    try {
      const uploaded = await api.uploadCampaignMedia(file);
      setLessons((prev) =>
        prev.map((l, i) => (i === idx ? { ...l, mediaUrl: uploaded.url } : l))
      );
      setMsg('Lesson media uploaded.');
    } catch (err: any) {
      setError(err?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      const formattedQuiz = quizQuestions.map((q, idx) => {
        const options = q.optionsText
          .split('|')
          .map((o) => o.trim())
          .filter(Boolean);
        return {
          questionId: q.questionId || `Q${idx + 1}`,
          prompt: q.prompt.trim(),
          options,
          correctIndex: Math.min(Math.max(0, Number(q.correctIndex) || 0), Math.max(0, options.length - 1)),
        };
      });

      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        level,
        estimatedMinutes: Math.max(1, Number(estimatedMinutes) || 15),
        rewardPoints: Math.max(0, Math.round(Number(rewardPoints) || 0)),
        passingScorePercent: Math.min(100, Math.max(1, Number(passingScorePercent) || 70)),
        certificateEnabled,
        thumbnailUrl: thumbnailUrl.trim(),
        displayOrder: Math.max(0, Math.round(Number(displayOrder) || 10)),
        isFeatured,
        status,
        lessons: lessons.map((l, i) => ({ ...l, order: i + 1 })),
        quizQuestions: formattedQuiz,
      };

      if (editingId) {
        await api.updateAcademyCourse(editingId, payload);
        setMsg('Academy course updated.');
      } else {
        await api.createAcademyCourse(payload);
        setMsg('Academy course created.');
      }
      setShowForm(false);
      await loadCourses();
    } catch (err: any) {
      setError(err?.message || 'Failed to save course');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <GraduationCap className="w-6 h-6 text-emerald-400" />
            ADPAYON Academy
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Publish structured courses, video/PDF/article lessons, quizzes, certificates, and rewards.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
        >
          <Plus className="w-4 h-4" /> New Course
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}
      {msg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {msg}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-5">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-white">
              {editingId ? 'Edit Academy Course' : 'Create Academy Course'}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-xs text-slate-400">
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">Course Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="PUBLISHED">PUBLISHED</option>
                <option value="DRAFT">DRAFT</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {['ONBOARDING', 'SOCIAL_GROWTH', 'REFERRAL_MASTERY', 'FINANCIAL_LITERACY', 'COMPLIANCE', 'LEADERSHIP'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Completion Reward (PTS)</label>
              <input
                type="number"
                min={0}
                value={rewardPoints}
                onChange={(e) => setRewardPoints(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Pass Score (%) &amp; Cert</label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={passingScorePercent}
                  onChange={(e) => setPassingScorePercent(e.target.value)}
                  className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={certificateEnabled}
                    onChange={(e) => setCertificateEnabled(e.target.checked)}
                  />
                  Certificate
                </label>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Display Order &amp; Home Featured</label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={0}
                  value={displayOrder}
                  onChange={(e) => setDisplayOrder(e.target.value)}
                  className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                  />
                  Show in Home Recent Courses
                </label>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">Course Thumbnail Image URL</label>
              <div className="flex gap-2">
                <input
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="/api/media/... or https://..."
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 text-xs text-slate-200 cursor-pointer hover:bg-slate-700">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Thumb
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setUploading(true);
                      try {
                        const uploaded = await api.uploadCampaignMedia(f);
                        setThumbnailUrl(uploaded.url);
                        setMsg('Course thumbnail uploaded.');
                      } catch (err: any) {
                        setError(err?.message || 'Thumbnail upload failed');
                      } finally {
                        setUploading(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs text-slate-300 mb-1">Course Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          {/* Lessons builder */}
          <div className="space-y-3 border-t border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Lessons ({lessons.length})</h3>
              <button
                type="button"
                onClick={() =>
                  setLessons((prev) => [
                    ...prev,
                    {
                      lessonId: `L${prev.length + 1}-${Date.now().toString(36).slice(-3)}`,
                      title: '',
                      summary: '',
                      contentType: 'ARTICLE',
                      mediaUrl: '',
                      bodyMarkdown: '',
                      durationMinutes: 5,
                      order: prev.length + 1,
                    },
                  ])
                }
                className="text-xs text-emerald-400 hover:underline"
              >
                + Add Lesson
              </button>
            </div>
            {lessons.map((l, idx) => (
              <div key={idx} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input
                    required
                    placeholder="Lesson title"
                    value={l.title}
                    onChange={(e) =>
                      setLessons((p) => p.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))
                    }
                    className="md:col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <select
                    value={l.contentType}
                    onChange={(e) =>
                      setLessons((p) =>
                        p.map((x, i) => (i === idx ? { ...x, contentType: e.target.value as any } : x))
                      )
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="VIDEO">VIDEO</option>
                    <option value="ARTICLE">ARTICLE</option>
                    <option value="PDF">PDF</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setLessons((p) => p.filter((_, i) => i !== idx))}
                    className="inline-flex items-center justify-center gap-1 text-xs text-rose-400 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    placeholder="Video / PDF URL (or upload below)"
                    value={l.mediaUrl}
                    onChange={(e) =>
                      setLessons((p) => p.map((x, i) => (i === idx ? { ...x, mediaUrl: e.target.value } : x)))
                    }
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Upload Video/PDF'}
                    <input
                      type="file"
                      accept="video/*,application/pdf,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleLessonMediaUpload(idx, f);
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  placeholder="Lesson notes / article content..."
                  value={l.bodyMarkdown}
                  onChange={(e) =>
                    setLessons((p) =>
                      p.map((x, i) => (i === idx ? { ...x, bodyMarkdown: e.target.value } : x))
                    )
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            ))}
          </div>

          {/* Quiz builder */}
          <div className="space-y-3 border-t border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Assessment Quiz ({quizQuestions.length})</h3>
              <button
                type="button"
                onClick={() =>
                  setQuizQuestions((prev) => [
                    ...prev,
                    {
                      questionId: `Q${prev.length + 1}-${Date.now().toString(36).slice(-3)}`,
                      prompt: '',
                      optionsText: 'Option A | Option B | Option C',
                      correctIndex: 0,
                    },
                  ])
                }
                className="text-xs text-emerald-400 hover:underline"
              >
                + Add Question
              </button>
            </div>
            {quizQuestions.map((q, idx) => (
              <div key={idx} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                <input
                  required
                  placeholder="Question prompt"
                  value={q.prompt}
                  onChange={(e) =>
                    setQuizQuestions((p) => p.map((x, i) => (i === idx ? { ...x, prompt: e.target.value } : x)))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input
                    required
                    placeholder="Options separated by |"
                    value={q.optionsText}
                    onChange={(e) =>
                      setQuizQuestions((p) =>
                        p.map((x, i) => (i === idx ? { ...x, optionsText: e.target.value } : x))
                      )
                    }
                    className="md:col-span-3 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    max={5}
                    placeholder="Correct index (0..)"
                    value={q.correctIndex}
                    onChange={(e) =>
                      setQuizQuestions((p) =>
                        p.map((x, i) => (i === idx ? { ...x, correctIndex: Number(e.target.value) } : x))
                      )
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-700 text-sm text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingId ? 'Save Course' : 'Publish Course'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading Academy courses...
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
          No courses created yet.
        </div>
      ) : (
        <div className="grid gap-3">
          {courses.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">{c.title}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
                    {c.category}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                    {c.rewardPoints} PTS
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{c.status}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    Order #{c.displayOrder ?? 10}
                  </span>
                  {c.isFeatured !== false && (
                    <span className="text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                      Featured on Home
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  <BookOpen className="w-3.5 h-3.5 inline mr-1" />
                  {(c.lessons || []).length} lessons • {(c.quizQuestions || []).length} quiz questions •{' '}
                  {c.certificateEnabled ? (
                    <span className="text-amber-300">
                      <Award className="w-3.5 h-3.5 inline mr-0.5" /> Certificate enabled
                    </span>
                  ) : (
                    'No certificate'
                  )}
                </p>
              </div>
              <button
                onClick={() => openEdit(c)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
