import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Dimensions,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { SponsoredBannerItem } from '@adpayon/shared';
import { PhotoBannerCard } from './PhotoBannerCard';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const DWELL_MS = 6000;
const SLIDE_DURATION_MS = 720; // 650-800ms smooth horizontal slide
const INTERACTION_PAUSE_MS = 6000;

interface BannerCarouselProps {
  banners: SponsoredBannerItem[];
  isSponsored: boolean;
  onPressBanner: (banner: SponsoredBannerItem) => void;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const BannerCarousel: React.FC<BannerCarouselProps> = ({
  banners,
  isSponsored,
  onPressBanner,
}) => {
  const isFocused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const [appActive, setAppActive] = useState(
    (AppState.currentState || 'active') === 'active'
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [slideWidth, setSlideWidth] = useState(Dimensions.get('window').width - 32);
  const [isUserPaused, setIsUserPaused] = useState(false);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDraggingRef = useRef(false);
  const activeVideoStateRef = useRef<{ isVideo: boolean; isPlaying: boolean }>({
    isVideo: false,
    isPlaying: false,
  });

  const count = banners.length;
  // Clone first banner at end for seamless forward last->first loop when > 1 banner
  const renderSlides = count > 1 ? [...banners, banners[0]] : banners;

  // Preload all photo banner URLs to avoid blank flash during transitions
  useEffect(() => {
    for (const b of banners) {
      const uri = b.mediaUrl || b.imageUrl;
      const isVideo = b.mediaType === 'VIDEO' || /\.(mp4|webm|mov)(\?|$)/i.test(uri || '');
      if (uri && !isVideo) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          const img = new (window as any).Image();
          img.src = uri;
        } else {
          Image.prefetch(uri).catch(() => {});
        }
      }
    }
  }, [banners]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  const cancelSlideAnim = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelSlideAnim();
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, [cancelSlideAnim]);

  const smoothScrollToIndex = useCallback(
    (targetVirtualIdx: number, wrapToZeroAfter = false) => {
      cancelSlideAnim();
      if (!scrollRef.current || slideWidth <= 0) return;

      const startX = activeIndex * slideWidth;
      const endX = targetVirtualIdx * slideWidth;

      if (reducedMotion || Math.abs(endX - startX) < 1) {
        const finalIdx = wrapToZeroAfter ? 0 : targetVirtualIdx % Math.max(1, count);
        scrollRef.current.scrollTo({ x: finalIdx * slideWidth, animated: false });
        setActiveIndex(finalIdx);
        return;
      }

      const startTime = Date.now();
      const tick = () => {
        if (!scrollRef.current || isDraggingRef.current) return;
        const elapsed = Date.now() - startTime;
        const t = Math.min(1, elapsed / SLIDE_DURATION_MS);
        const eased = easeInOutCubic(t);
        const curX = startX + (endX - startX) * eased;
        scrollRef.current.scrollTo({ x: curX, animated: false });

        if (t < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          animFrameRef.current = null;
          if (wrapToZeroAfter) {
            scrollRef.current.scrollTo({ x: 0, animated: false });
            setActiveIndex(0);
          } else {
            setActiveIndex(targetVirtualIdx % Math.max(1, count));
          }
        }
      };
      animFrameRef.current = requestAnimationFrame(tick);
    },
    [activeIndex, slideWidth, reducedMotion, count, cancelSlideAnim]
  );

  const advanceToNextSlide = useCallback(() => {
    if (count <= 1) return;
    if (activeIndex === count - 1) {
      // Smooth forward slide into cloned first banner, then reset silently to 0
      smoothScrollToIndex(count, true);
    } else {
      smoothScrollToIndex(activeIndex + 1, false);
    }
  }, [count, activeIndex, smoothScrollToIndex]);

  const pauseForUserInteraction = useCallback(() => {
    cancelSlideAnim();
    setIsUserPaused(true);
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      setIsUserPaused(false);
    }, INTERACTION_PAUSE_MS);
  }, [cancelSlideAnim]);

  // Current active banner video status check
  const activeBanner = banners[activeIndex];
  const activeMediaUri = activeBanner?.mediaUrl || activeBanner?.imageUrl || '';
  const activeIsVideo =
    activeBanner?.mediaType === 'VIDEO' ||
    /\.(mp4|webm|mov)(\?|$)/i.test(activeMediaUri);

  // Autoplay dwell timer (6s for photos; videos control advance via onVideoEnded)
  useEffect(() => {
    if (count <= 1 || !isFocused || !appActive || isUserPaused || activeIsVideo) {
      return;
    }
    const timer = setTimeout(() => {
      advanceToNextSlide();
    }, DWELL_MS);
    return () => clearTimeout(timer);
  }, [count, isFocused, appActive, isUserPaused, activeIsVideo, activeIndex, advanceToNextSlide]);

  const handleScrollBeginDrag = () => {
    isDraggingRef.current = true;
    pauseForUserInteraction();
  };

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    isDraggingRef.current = false;
    if (slideWidth <= 0 || count <= 1) return;
    const rawIdx = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
    if (rawIdx >= count) {
      scrollRef.current?.scrollTo({ x: 0, animated: false });
      setActiveIndex(0);
    } else {
      setActiveIndex(Math.max(0, Math.min(count - 1, rawIdx)));
    }
    pauseForUserInteraction();
  };

  if (count === 0) return null;

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width - 32;
        if (w > 200 && Math.abs(w - slideWidth) > 2) setSlideWidth(w);
      }}
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        scrollEnabled={count > 1}
        decelerationRate="fast"
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={handleScrollBeginDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        contentContainerStyle={styles.scrollContent}
      >
        {renderSlides.map((banner, idx) => {
          const realIdx = idx % count;
          const isCurrent = realIdx === activeIndex;
          return (
            <View key={`${banner.id}-${idx}`} style={{ marginRight: 0 }}>
              <PhotoBannerCard
                banner={banner}
                width={slideWidth}
                aspectRatio={2}
                isSponsored={isSponsored}
                isActiveSlide={isCurrent && isFocused && appActive}
                isSingleBanner={count === 1}
                onVideoPlayStateChange={(playing) => {
                  if (isCurrent) {
                    activeVideoStateRef.current = { isVideo: true, isPlaying: playing };
                  }
                }}
                onVideoEnded={() => {
                  if (isCurrent && !isDraggingRef.current && isFocused && appActive) {
                    advanceToNextSlide();
                  }
                }}
                onPress={() => {
                  if (!isDraggingRef.current) onPressBanner(banner);
                }}
              />
            </View>
          );
        })}
      </ScrollView>

      {count > 1 && (
        <View style={styles.dotsRow}>
          {banners.map((b, idx) => (
            <View
              key={b.id || idx}
              style={[
                styles.dot,
                activeIndex === idx ? styles.dotActive : styles.dotInactive,
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 20,
    backgroundColor: '#7C3AED',
  },
  dotInactive: {
    width: 6,
    backgroundColor: '#CBD5E1',
  },
});
