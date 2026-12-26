import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Award, BookOpen, CheckCircle2, ChevronRight, GraduationCap } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import { RootStackParamList } from '../../navigation/types';
import { listAcademyCoursesApi } from '../../services/api/newFeatures.api';
import { appAlert } from '../../utils/feedback';

export const AcademyScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useScreenBottomSpacing(56);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [summary, setSummary] = useState({ totalCourses: 0, completedCount: 0, certificatesEarned: 0, totalAcademyPoints: 0 });
  const [courses, setCourses] = useState<any[]>([]);
  const [featureEnabled, setFeatureEnabled] = useState(true);

  const loadData = async () => {
    try {
      const data = await listAcademyCoursesApi();
      setFeatureEnabled(data?.featureEnabled !== false);
      setSummary(data?.summary || { totalCourses: 0, completedCount: 0, certificatesEarned: 0, totalAcademyPoints: 0 });
      setCourses(data?.courses || []);
    } catch (err: any) {
      appAlert('ADPAYON Academy', err?.message || 'Unable to load courses.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header title="ADPAYON Academy" subtitle="Courses, quizzes & verified certificates" />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
            tintColor="#7C3AED"
          />
        }
      >
        <View style={styles.heroCard}>
          <View style={styles.heroRow}>
            <GraduationCap size={26} color="#FACC15" />
            <View>
              <Text style={styles.heroTitle}>Learning & Mastery</Text>
              <Text style={styles.heroSub}>Complete lessons + pass quizzes to unlock certificates</Text>
            </View>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{summary.completedCount}/{summary.totalCourses}</Text>
              <Text style={styles.statLbl}>Completed</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{summary.certificatesEarned}</Text>
              <Text style={styles.statLbl}>Certificates</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{summary.totalAcademyPoints}</Text>
              <Text style={styles.statLbl}>PTS Earned</Text>
            </View>
          </View>
        </View>

        {!featureEnabled && (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>ADPAYON Academy is currently paused by Administrator.</Text>
          </View>
        )}
        <AdaptiveBannerAd screenName="Academy" placement="academyCoursesBanner" />
        <NativeFeedAd screenName="Academy" placement="academyCoursesNative" />

        {loading ? (
          <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
        ) : courses.length === 0 ? (
          <View style={styles.emptyCard}>
            <BookOpen size={30} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No courses published yet</Text>
          </View>
        ) : (
          courses.map((c) => (
            <TouchableOpacity
              key={c.id}
              activeOpacity={0.85}
              style={styles.courseCard}
              onPress={() => navigation.navigate('AcademyCourse', { courseId: c.id })}
            >
              <View style={styles.rowBetween}>
                <View style={styles.catBadge}>
                  <Text style={styles.catBadgeText}>{c.category.replace(/_/g, ' ')} • {c.level}</Text>
                </View>
                {c.rewardPoints > 0 && (
                  <View style={styles.ptsBadge}>
                    <Text style={styles.ptsBadgeText}>+{c.rewardPoints} PTS</Text>
                  </View>
                )}
              </View>
              <Text style={styles.courseTitle}>{c.title}</Text>
              {c.description ? <Text numberOfLines={2} style={styles.courseDesc}>{c.description}</Text> : null}

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${c.progressPercent || 0}%` }]} />
              </View>

              <View style={styles.rowBetween}>
                <Text style={styles.metaText}>
                  {c.lessonCount} lessons • {c.estimatedMinutes} min • {c.progressPercent || 0}%
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  {c.completed && <CheckCircle2 size={15} color="#059669" />}
                  {c.certificateCode && <Award size={15} color="#D97706" />}
                  <ChevronRight size={17} color="#7C3AED" />
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  scroll: { padding: 16, gap: 14 },
  heroCard: { backgroundColor: '#5B21B6', borderRadius: 20, padding: 18, gap: 14 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  heroSub: { color: '#DDD6FE', fontSize: 12 },
  statsRow: { flexDirection: 'row', gap: 10 },
  statBox: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 10, alignItems: 'center' },
  statNum: { color: '#FACC15', fontSize: 16, fontWeight: '900' },
  statLbl: { color: '#FFFFFF', fontSize: 11 },
  noticeCard: { backgroundColor: '#FEF3C7', padding: 12, borderRadius: 12 },
  noticeText: { color: '#92400E', fontSize: 12, fontWeight: '600' },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 28, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#211A35' },
  courseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catBadge: { backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  catBadgeText: { color: '#7C3AED', fontSize: 10.5, fontWeight: '800' },
  ptsBadge: { backgroundColor: '#FEF9C3', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  ptsBadgeText: { color: '#A16207', fontSize: 11, fontWeight: '800' },
  courseTitle: { fontSize: 16, fontWeight: '800', color: '#211A35' },
  courseDesc: { fontSize: 12.5, color: '#64748B' },
  progressTrack: { height: 6, backgroundColor: '#EDE9FE', borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#7C3AED', borderRadius: 999 },
  metaText: { fontSize: 11.5, color: '#64748B', fontWeight: '600' },
});
