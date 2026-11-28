import React, { memo, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ImageOff, Pause, Play, RefreshCw } from 'lucide-react-native';
import { SponsoredBannerItem } from '@adpayon/shared';

interface Props {
  banner: SponsoredBannerItem;
  width: number;
  aspectRatio?: number;
  isSponsored?: boolean;
  isActiveSlide?: boolean;
  isSingleBanner?: boolean;
  onVideoPlayStateChange?: (isPlaying: boolean) => void;
  onVideoEnded?: () => void;
  onPress: () => void;
}

const NativeBannerVideo: React.FC<{
  uri: string;
  shouldPlay: boolean;
  loop: boolean;
  onReady: () => void;
  onFailed: () => void;
  onEnded?: () => void;
}> = ({ uri, shouldPlay, loop, onReady, onFailed, onEnded }) => {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = loop;
    p.muted = true;
  });

  useEffect(() => {
    player.loop = loop;
  }, [player, loop]);

  useEffect(() => {
    const subStatus = player.addListener('statusChange', (ev: any) => {
      if (ev?.status === 'readyToPlay') onReady();
      else if (ev?.status === 'error') onFailed();
    });
    const subEnd = player.addListener('playToEnd', () => {
      if (!loop) onEnded?.();
    });
    return () => {
      subStatus.remove();
      subEnd.remove();
    };
  }, [player, loop, onReady, onFailed, onEnded]);

  useEffect(() => {
    try {
      if (shouldPlay) player.play();
      else player.pause();
    } catch {}
  }, [player, shouldPlay]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
    />
  );
};

export const PhotoBannerCard: React.FC<Props> = memo(
  ({
    banner,
    width,
    aspectRatio = 2,
    isSponsored = false,
    isActiveSlide = true,
    isSingleBanner = true,
    onVideoPlayStateChange,
    onVideoEnded,
    onPress,
  }) => {
    const height = Math.max(148, Math.round(width / aspectRatio));
    const mediaUri = banner.mediaUrl || banner.imageUrl || '';
    const isVideo =
      banner.mediaType === 'VIDEO' || /\.(mp4|webm|mov)(\?|$)/i.test(mediaUri);
    const isClickable =
      !!banner.destinationType && banner.destinationType !== 'NONE';

    const isFocused = useIsFocused();
    const [appActive, setAppActive] = useState(
      (AppState.currentState || 'active') === 'active'
    );
    const [userPaused, setUserPaused] = useState(false);
    const [loading, setLoading] = useState(!!mediaUri);
    const [hasError, setHasError] = useState(!mediaUri);
    const [retryKey, setRetryKey] = useState(0);

    useEffect(() => {
      const sub = AppState.addEventListener('change', (next) => {
        setAppActive(next === 'active');
      });
      return () => sub.remove();
    }, []);

    useEffect(() => {
      setLoading(!!mediaUri);
      setHasError(!mediaUri);
    }, [mediaUri, retryKey]);

    const shouldPlay =
      isVideo && isFocused && appActive && isActiveSlide && !userPaused && !hasError;

    useEffect(() => {
      if (isActiveSlide && isVideo) {
        onVideoPlayStateChange?.(shouldPlay);
      }
    }, [isActiveSlide, isVideo, shouldPlay, onVideoPlayStateChange]);

    const handleRetry = () => {
      setHasError(false);
      setLoading(true);
      setRetryKey((k) => k + 1);
    };

    const cardContent = (
      <>
        {!hasError && mediaUri ? (
          isVideo ? (
            Platform.OS === 'web' ? (
              <video
                key={`${mediaUri}-${retryKey}`}
                src={mediaUri}
                muted
                loop={isSingleBanner}
                playsInline
                autoPlay={shouldPlay}
                onCanPlay={() => setLoading(false)}
                onEnded={() => {
                  if (!isSingleBanner) onVideoEnded?.();
                }}
                onError={() => {
                  setLoading(false);
                  setHasError(true);
                }}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <NativeBannerVideo
                key={`${mediaUri}-${retryKey}`}
                uri={mediaUri}
                shouldPlay={shouldPlay}
                loop={isSingleBanner}
                onReady={() => setLoading(false)}
                onEnded={onVideoEnded}
                onFailed={() => {
                  setLoading(false);
                  setHasError(true);
                }}
              />
            )
          ) : (
            <Image
              key={`${mediaUri}-${retryKey}`}
              source={{ uri: mediaUri }}
              style={styles.media}
              resizeMode="cover"
              onLoadStart={() => setLoading(true)}
              onLoadEnd={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setHasError(true);
              }}
            />
          )
        ) : (
          <View style={styles.fallbackBox}>
            <ImageOff size={24} color="#7C3AED" />
            <Text style={styles.fallbackText}>Media unavailable</Text>
            {mediaUri ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleRetry}
                style={styles.retryBtn}
              >
                <RefreshCw size={13} color="#FFFFFF" />
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        {loading && !hasError && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="small" color="#7C3AED" />
          </View>
        )}

        {/* Small "Sponsored" label ONLY for Sponsored Partner placement */}
        {isSponsored && (
          <View style={styles.sponsoredPill}>
            <Text style={styles.sponsoredText}>Sponsored</Text>
          </View>
        )}

        {/* Inline muted video Play/Pause control (never triggers banner click destination) */}
        {isVideo && !hasError && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={(e) => {
              (e as any)?.stopPropagation?.();
              setUserPaused((p) => !p);
            }}
            style={styles.playPauseBtn}
            accessibilityLabel={userPaused ? 'Play video' : 'Pause video'}
          >
            {userPaused ? (
              <Play size={15} color="#FFFFFF" fill="#FFFFFF" />
            ) : (
              <Pause size={15} color="#FFFFFF" fill="#FFFFFF" />
            )}
          </TouchableOpacity>
        )}
      </>
    );

    if (!isClickable) {
      return <View style={[styles.card, { width, height }]}>{cardContent}</View>;
    }

    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.card,
          { width, height, opacity: pressed ? 0.94 : 1 },
        ]}
      >
        {cardContent}
      </Pressable>
    );
  }
);

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderBottomWidth: 3,
    borderBottomColor: '#C4B5FD',
    position: 'relative',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 6,
  },
  media: {
    width: '100%',
    height: '100%',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#F3EFFD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackBox: {
    flex: 1,
    backgroundColor: '#F3EFFD',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fallbackText: {
    color: '#5B21B6',
    fontSize: 12,
    fontWeight: '700',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 2,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  sponsoredPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(33, 26, 53, 0.72)',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  sponsoredText: {
    color: '#FEF08A',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  playPauseBtn: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(33, 26, 53, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
});
