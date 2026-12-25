import React, { useCallback, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BookOpen, ChevronRight, Clock, GraduationCap, Play } from 'lucide-react-native';
import { listAcademyCoursesApi, resolveMobileMediaUrl } from '../../services/api/newFeatures.api';
import { RootStackParamList } from '../../navigation/types';

export const HomeRecentCoursesSection: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [courses, setCourses] = useState<any[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      listAcademyCoursesApi()
        .then((data) => {
          if (!active) return;
          setEnabled(data?.featureEnabled !== false);
          setCourses((data?.courses || []).slice(0, 5));
        })
        .catch(() => {
          if (active) setCourses([]);
        })
        .finally(() => {
          if (active) setLoaded(true);
        });
      return () => {
        active = false;
      };
    }, [])
  );

  if (!enabled || (loaded && courses.length === 0)) {
    return null;
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <View style={styles.iconBadge}>
            <GraduationCap size={17} color="#7C3AED" />
          </View>
          <View>
            <Text style={styles.sectionTitle}>Recent Courses</Text>
            <Text style={styles.sectionSubtitle}>ADPAYON Academy से सीखें और सर्टिफिकेट पाएं</Text>
          </View>
        </View>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => navigation.navigate('Academy')}
          style={styles.seeAllBtn}
        >
          <Text style={styles.seeAllText}>See More</Text>
          <ChevronRight size={14} color="#7C3AED" />
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.carousel}
      >
        {courses.map((course) => {
          const thumbUri = resolveMobileMediaUrl(course.thumbnailUrl);
          const progress = Math.max(0, Math.min(100, Number(course.progressPercent || 0)));
          const ctaLabel =
            progress >= 100 ? 'Review Course' : progress > 0 ? 'Continue Learning' : 'Start Learning';
          return (
            <TouchableOpacity
              key={course.id}
              activeOpacity={0.88}
              style={styles.card}
              onPress={() => navigation.navigate('AcademyCourse', { courseId: course.id })}
            >
              <View style={styles.thumbWrap}>
                {thumbUri ? (
                  <Image source={{ uri: thumbUri }} style={styles.thumbImage} resizeMode="cover" />
                ) : (
                  <View style={styles.thumbFallback}>
                    <GraduationCap size={28} color="#FDE047" />
                  </View>
                )}
                <View style={styles.playOverlay}>
                  <Play size={16} color="#211A35" fill="#211A35" />
                </View>
                <View style={styles.durationPill}>
                  <Clock size={10} color="#FFFFFF" />
                  <Text style={styles.durationText}>{course.estimatedMinutes || 10}m</Text>
                </View>
                {course.rewardPoints > 0 && (
                  <View style={styles.ptsPill}>
                    <Text style={styles.ptsPillText}>+{course.rewardPoints} PTS</Text>
                  </View>
                )}
              </View>

              <View style={styles.cardBody}>
                <View style={styles.catPill}>
                  <Text numberOfLines={1} style={styles.catPillText}>
                    {String(course.category || 'ACADEMY').replace(/_/g, ' ')}
                  </Text>
                </View>

                <Text numberOfLines={2} style={styles.courseTitle}>
                  {course.title}
                </Text>

                <View style={styles.metaRow}>
                  <BookOpen size={12} color="#64748B" />
                  <Text style={styles.metaText}>
                    {course.lessonCount || 0} lessons • {progress}% done
                  </Text>
                </View>

                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${progress}%` }]} />
                </View>

                <View style={styles.continueBtn}>
                  <Text style={styles.continueBtnText}>{ctaLabel}</Text>
                  <ChevronRight size={13} color="#7C3AED" />
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#211A35',
  },
  sectionSubtitle: {
    fontSize: 11.5,
    color: '#716A80',
    fontWeight: '500',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#7C3AED',
  },
  carousel: {
    paddingHorizontal: 16,
    gap: 12,
  },
  card: {
    width: 248,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  thumbWrap: {
    height: 112,
    width: '100%',
    backgroundColor: '#3B1578',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4C1D95',
  },
  playOverlay: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  durationPill: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 10, 40, 0.78)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  durationText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  cardBody: {
    padding: 12,
    gap: 7,
  },
  catPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    maxWidth: 160,
  },
  catPillText: {
    color: '#7C3AED',
    fontSize: 10,
    fontWeight: '800',
  },
  ptsPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#FEF08A',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  ptsPillText: {
    color: '#854D0E',
    fontSize: 10,
    fontWeight: '900',
  },
  courseTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#211A35',
    minHeight: 38,
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
  },
  progressTrack: {
    height: 5,
    backgroundColor: '#EDE9FE',
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#7C3AED',
    borderRadius: 999,
  },
  continueBtn: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  continueBtnText: {
    color: '#6D28D9',
    fontSize: 12,
    fontWeight: '800',
  },
});
