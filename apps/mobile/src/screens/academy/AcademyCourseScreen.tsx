import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useFocusEffect, useRoute } from '@react-navigation/native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Award, CheckCircle2, ExternalLink } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Button } from '../../components/ui/Button';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { RootStackParamList } from '../../navigation/types';
import {
  completeAcademyLessonApi,
  getAcademyCourseDetailApi,
  resolveMobileMediaUrl,
  submitAcademyQuizApi,
} from '../../services/api/newFeatures.api';
import { useWalletStore } from '../../store/walletStore';
import { appAlert } from '../../utils/feedback';

const InlineLessonVideo: React.FC<{ uri: string }> = ({ uri }) => {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  return (
    <View style={styles.videoFrame}>
      <VideoView style={styles.videoView} player={player} nativeControls />
    </View>
  );
};

export const AcademyCourseScreen: React.FC = () => {
  const route = useRoute<RouteProp<RootStackParamList, 'AcademyCourse'>>();
  const { courseId } = route.params;
  const bottomSpacing = useScreenBottomSpacing(56);
  const { fetchSummary } = useWalletStore();

  const [loading, setLoading] = useState(true);
  const [course, setCourse] = useState<any>(null);
  const [enrollment, setEnrollment] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  const loadCourse = async () => {
    try {
      const res = await getAcademyCourseDetailApi(courseId);
      setCourse(res.course);
      setEnrollment(res.enrollment);
    } catch (err: any) {
      appAlert('Error', err?.message || 'Unable to load course.');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadCourse();
    }, [courseId])
  );

  const handleCompleteLesson = async (lessonId: string) => {
    try {
      const res = await completeAcademyLessonApi(courseId, lessonId);
      await loadCourse();
      if (res.rewardPointsGranted > 0) {
        fetchSummary().catch(() => {});
        appAlert('Course Completed!', `Certificate issued & +${res.rewardPointsGranted} PTS credited!`);
      }
    } catch (err: any) {
      appAlert('Error', err?.message || 'Could not update lesson progress.');
    }
  };

  const handleSubmitQuiz = async () => {
    setSubmittingQuiz(true);
    try {
      const res = await submitAcademyQuizApi(courseId, answers);
      await loadCourse();
      if (res.passed) {
        if (res.rewardPointsGranted > 0) {
          fetchSummary().catch(() => {});
        }
        appAlert(
          'Quiz Passed!',
          `Score: ${res.scorePercent}% (Pass: ${res.passingScorePercent}%). ${
            res.certificateCode ? `Certificate: ${res.certificateCode}` : ''
          }`
        );
      } else {
        appAlert(
          'Try Again',
          `Score: ${res.scorePercent}%. You need ${res.passingScorePercent}% to pass.`
        );
      }
    } catch (err: any) {
      appAlert('Quiz Error', err?.message || 'Unable to submit quiz.');
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const completedIds = new Set<string>(enrollment?.completedLessonIds || []);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header title={course?.title || 'Academy Course'} subtitle="Lessons, Quiz & Certificate" />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}>
        {loading || !course ? (
          <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
        ) : (
          <>
            {enrollment?.certificateCode && (
              <View style={styles.certCard}>
                <Award size={28} color="#FACC15" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.certTitle}>Certificate Earned</Text>
                  <Text style={styles.certCode}>Code: {enrollment.certificateCode}</Text>
                </View>
              </View>
            )}

            <Text style={styles.sectionTitle}>Lessons ({course.lessons?.length || 0})</Text>
            {(course.lessons || []).map((lesson: any, idx: number) => {
              const done = completedIds.has(lesson.lessonId);
              return (
                <View key={lesson.lessonId} style={styles.lessonCard}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.lessonType}>
                      Lesson {idx + 1} • {lesson.contentType} • {lesson.durationMinutes} min
                    </Text>
                    {done && <CheckCircle2 size={18} color="#059669" />}
                  </View>
                  <Text style={styles.lessonTitle}>{lesson.title}</Text>
                  {lesson.bodyMarkdown ? (
                    <Text style={styles.lessonBody}>{lesson.bodyMarkdown}</Text>
                  ) : null}
                  {lesson.contentType === 'VIDEO' && lesson.mediaUrl ? (
                    <InlineLessonVideo uri={resolveMobileMediaUrl(lesson.mediaUrl)} />
                  ) : null}
                  <View style={styles.actionRow}>
                    {lesson.mediaUrl ? (
                      <TouchableOpacity
                        style={styles.mediaBtn}
                        onPress={() =>
                          Linking.openURL(resolveMobileMediaUrl(lesson.mediaUrl)).catch(() => {})
                        }
                      >
                        <ExternalLink size={14} color="#7C3AED" />
                        <Text style={styles.mediaBtnText}>Open {lesson.contentType}</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      disabled={done}
                      style={[styles.doneBtn, done && styles.doneBtnCompleted]}
                      onPress={() => handleCompleteLesson(lesson.lessonId)}
                    >
                      <Text style={styles.doneBtnText}>{done ? 'Completed ✓' : 'Mark Complete'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}

            {(course.quizQuestions || []).length > 0 && (
              <View style={styles.quizSection}>
                <Text style={styles.sectionTitle}>
                  Assessment Quiz (Pass: {course.passingScorePercent}%)
                </Text>
                {course.quizQuestions.map((q: any, qIdx: number) => (
                  <View key={q.questionId} style={styles.quizCard}>
                    <Text style={styles.quizPrompt}>
                      {qIdx + 1}. {q.prompt}
                    </Text>
                    {q.options.map((opt: string, oIdx: number) => {
                      const selected = answers[q.questionId] === oIdx;
                      return (
                        <TouchableOpacity
                          key={oIdx}
                          style={[styles.optRow, selected && styles.optSelected]}
                          onPress={() =>
                            setAnswers((prev) => ({ ...prev, [q.questionId]: oIdx }))
                          }
                        >
                          <Text style={[styles.optText, selected && styles.optTextSelected]}>
                            {opt}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}
                <Button
                  title={submittingQuiz ? 'Grading...' : enrollment?.quizPassed ? 'Retake Quiz' : 'Submit Quiz'}
                  onPress={handleSubmitQuiz}
                  disabled={submittingQuiz}
                />
              </View>
            )}
            <AdaptiveBannerAd screenName="AcademyCourse" placement="courseDetailsBanner" />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  scroll: { padding: 16, gap: 14 },
  certCard: {
    backgroundColor: '#5B21B6',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  certTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  certCode: { color: '#FACC15', fontSize: 13, fontWeight: '800', marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#211A35' },
  lessonCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lessonType: { fontSize: 11, fontWeight: '800', color: '#7C3AED' },
  lessonTitle: { fontSize: 15, fontWeight: '800', color: '#211A35' },
  lessonBody: { fontSize: 13, color: '#475569', lineHeight: 19 },
  videoFrame: { height: 190, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0F172A' },
  videoView: { width: '100%', height: '100%' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  mediaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mediaBtnText: { color: '#7C3AED', fontWeight: '700', fontSize: 12.5 },
  doneBtn: { flex: 1, backgroundColor: '#7C3AED', borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  doneBtnCompleted: { backgroundColor: '#059669' },
  doneBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  quizSection: { gap: 12, marginTop: 6 },
  quizCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  quizPrompt: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  optRow: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10 },
  optSelected: { borderColor: '#7C3AED', backgroundColor: '#F3E8FF' },
  optText: { fontSize: 13, color: '#334155', fontWeight: '600' },
  optTextSelected: { color: '#5B21B6', fontWeight: '800' },
});
