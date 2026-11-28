import React, { useState, useEffect } from 'react';
import { appAlert } from '../../utils/feedback';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, Brain, CheckCircle2 } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { getQuizQuestionsApi, submitQuizAnswersApi } from '../../services/api/features.api';

interface QuizQuestion {
  id?: string;
  question: string;
  options: string[];
  correctIndex: number;
}

export const DailyQuizScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { availablePoints, fetchSummary } = useWalletStore();

  const [hasStarted, setHasStarted] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, number>>({});
  const [correctCount, setCorrectCount] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);

  useEffect(() => {
    getQuizQuestionsApi()
      .then((res) => {
        if (Array.isArray(res?.questions) && res.questions.length > 0) {
          setQuestions(
            res.questions.map((q: any) => ({
              id: q.id,
              question: q.question,
              options: q.options || [],
              correctIndex: q.correctOptionIndex ?? 0,
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  const handleNext = async () => {
    if (selectedOption === null) {
      appAlert('कृपया विकल्प चुनें', 'आगे बढ़ने से पहले एक जवाब चुनें।');
      return;
    }

    const q = questions[currentIdx];
    const nextAnswers = { ...answersMap, [q?.id || `q${currentIdx + 1}`]: selectedOption };
    setAnswersMap(nextAnswers);

    const isCorrect = selectedOption === q?.correctIndex;
    const newCorrectCount = isCorrect ? correctCount + 1 : correctCount;
    setCorrectCount(newCorrectCount);

    if (currentIdx + 1 < questions.length) {
      setCurrentIdx(currentIdx + 1);
      setSelectedOption(null);
    } else {
      setIsFinished(true);
      try {
        await submitQuizAnswersApi(nextAnswers);
        await fetchSummary();
      } catch {
        // Error surfaced by API
      }
    }
  };

  const optionLabels = ['A', 'B', 'C', 'D'];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <ArrowLeft size={20} color="#211A35" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Daily Quiz</Text>
            <Text style={styles.headerSubtitle}>रोज़ 1 बार • हर सही जवाब पर 10 Points</Text>
          </View>
        </View>

        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      <View style={styles.content}>
        {!hasStarted ? (
          // Intro Card
          <View style={styles.introCard}>
            <View style={styles.brainIconCircle}>
              <Brain size={44} color="#7C3AED" />
            </View>
            <Text style={styles.introTitle}>आज का Quiz तैयार है!</Text>
            <Text style={styles.introSubtitle}>
              5 सवाल • हर सही जवाब पर 10 Points
            </Text>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => setHasStarted(true)}
              style={styles.startBtn}
            >
              <Text style={styles.startBtnText}>Quiz शुरू करें</Text>
            </TouchableOpacity>
          </View>
        ) : !isFinished ? (
          // Active Question
          <View style={styles.questionCard}>
            <View style={styles.progressRow}>
              <Text style={styles.questionProgress}>
                सवाल {currentIdx + 1}/{questions.length}
              </Text>
              <View style={styles.rewardPill}>
                <Text style={styles.rewardPillText}>+10</Text>
                <View style={styles.coinTiny}>
                  <Text style={styles.coinTinyText}>A</Text>
                </View>
              </View>
            </View>

            <Text style={styles.questionText}>{questions[currentIdx].question}</Text>

            <View style={styles.optionsList}>
              {questions[currentIdx].options.map((opt, i) => {
                const isSelected = selectedOption === i;
                return (
                  <TouchableOpacity
                    key={i}
                    activeOpacity={0.85}
                    onPress={() => setSelectedOption(i)}
                    style={[
                      styles.optionItem,
                      isSelected && styles.optionItemSelected,
                    ]}
                  >
                    <View
                      style={[
                        styles.optLabelBox,
                        isSelected && styles.optLabelBoxSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.optLabelText,
                          isSelected && styles.optLabelTextSelected,
                        ]}
                      >
                        {optionLabels[i]}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.optText,
                        isSelected && styles.optTextSelected,
                      ]}
                    >
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={handleNext}
              style={styles.nextBtn}
            >
              <Text style={styles.nextBtnText}>
                {currentIdx + 1 === questions.length ? 'Quiz पूरा करें' : 'अगला सवाल'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          // Completion View
          <View style={styles.introCard}>
            <CheckCircle2 size={54} color="#10B981" />
            <Text style={styles.introTitle}>Quiz पूरा हुआ! 🎉</Text>
            <Text style={styles.introSubtitle}>
              आपने 5 में से {correctCount} सही जवाब दिए!
            </Text>

            <View style={styles.resultCoinsBox}>
              <Text style={styles.resultCoinsText}>+{correctCount * 10} Points अर्जित किए!</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => navigation.goBack()}
              style={styles.startBtn}
            >
              <Text style={styles.startBtnText}>वापस जाएं</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F7FC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#211A35',
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: '#716A80',
    fontWeight: '500',
    marginTop: 1,
  },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEFCE8',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 6,
  },
  coinIconBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinIconText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  coinAmount: {
    fontSize: 14,
    fontWeight: '800',
    color: '#211A35',
  },
  content: {
    padding: 16,
    flex: 1,
    justifyContent: 'center',
  },
  introCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  brainIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F5F3FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  introTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#211A35',
    marginBottom: 6,
  },
  introSubtitle: {
    fontSize: 13.5,
    color: '#716A80',
    fontWeight: '500',
    marginBottom: 24,
  },
  startBtn: {
    width: '100%',
    height: 50,
    backgroundColor: '#7C3AED',
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  startBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  questionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  questionProgress: {
    fontSize: 13,
    fontWeight: '700',
    color: '#716A80',
  },
  rewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEFCE8',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 4,
  },
  rewardPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D97706',
  },
  coinTiny: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinTinyText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
  },
  questionText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#211A35',
    lineHeight: 24,
    marginBottom: 20,
  },
  optionsList: {
    gap: 12,
    marginBottom: 24,
  },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F8F7FC',
    borderWidth: 1.5,
    borderColor: '#ECE8F3',
    gap: 12,
  },
  optionItemSelected: {
    backgroundColor: '#F5F3FF',
    borderColor: '#7C3AED',
  },
  optLabelBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optLabelBoxSelected: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  optLabelText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#716A80',
  },
  optLabelTextSelected: {
    color: '#FFFFFF',
  },
  optText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#211A35',
  },
  optTextSelected: {
    color: '#7C3AED',
  },
  nextBtn: {
    height: 48,
    backgroundColor: '#7C3AED',
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  nextBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  resultCoinsBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 20,
  },
  resultCoinsText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#059669',
  },
});
