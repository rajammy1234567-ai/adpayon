import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';
import { THEME } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useReduceTransparency } from '../../hooks/useReduceTransparency';
import { MOTION } from '../../utils/motion';
import {
  AppDialogOptions,
  AppToastOptions,
  DialogAction,
  FeedbackVariant,
  registerFeedbackListeners,
} from '../../utils/feedback';
import { Button } from './Button';

const VARIANT_META: Record<
  FeedbackVariant,
  { bg: string; border: string; iconColor: string; Icon: typeof Info }
> = {
  success: {
    bg: '#ECFDF5',
    border: '#A7F3D0',
    iconColor: '#16A34A',
    Icon: CheckCircle2,
  },
  error: {
    bg: '#FEF2F2',
    border: '#FECACA',
    iconColor: '#EF4444',
    Icon: AlertCircle,
  },
  warning: {
    bg: '#FEFCE8',
    border: '#FDE68A',
    iconColor: '#D97706',
    Icon: AlertTriangle,
  },
  info: {
    bg: '#F3EFFD',
    border: '#DDD6FE',
    iconColor: '#7C3AED',
    Icon: Info,
  },
};

export const FeedbackHost: React.FC = () => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const reduceTransparency = useReduceTransparency();
  const [dialog, setDialog] = useState<AppDialogOptions | null>(null);
  const [busyIdx, setBusyIdx] = useState<number | null>(null);
  const [toast, setToast] = useState<AppToastOptions | null>(null);
  const dialogAnim = useRef(new Animated.Value(0)).current;
  const toastAnim = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return registerFeedbackListeners(
      (opts) => {
        setBusyIdx(null);
        setDialog(opts);
        if (opts) {
          if (reducedMotion) {
            dialogAnim.setValue(1);
          } else {
            dialogAnim.setValue(0);
            Animated.timing(dialogAnim, {
              toValue: 1,
              duration: MOTION.dialogMs,
              easing: MOTION.easeOut,
              useNativeDriver: true,
            }).start();
          }
        }
      },
      (tOpts) => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        if (!tOpts) {
          setToast(null);
          return;
        }
        setToast(tOpts);
        if (reducedMotion) {
          toastAnim.setValue(1);
        } else {
          toastAnim.setValue(0);
          Animated.spring(toastAnim, {
            toValue: 1,
            ...MOTION.springSnappy,
          }).start();
        }
        toastTimerRef.current = setTimeout(() => {
          if (reducedMotion) {
            setToast(null);
          } else {
            Animated.timing(toastAnim, {
              toValue: 0,
              duration: MOTION.smallMs,
              easing: MOTION.easeOut,
              useNativeDriver: true,
            }).start(() => setToast(null));
          }
        }, tOpts.durationMs || 2800);
      }
    );
  }, [toastAnim, dialogAnim, reducedMotion]);

  const actions: DialogAction[] =
    dialog?.buttons && dialog.buttons.length > 0
      ? dialog.buttons
      : [{ text: 'OK', style: 'default' }];

  const hasDestructive = actions.some((b) => b.style === 'destructive');
  const canDismissBackdrop = dialog?.cancelable !== undefined ? dialog.cancelable : !hasDestructive;

  const handleAction = async (btn: DialogAction, idx: number) => {
    if (busyIdx !== null) return;
    if (!btn.onPress) {
      setDialog(null);
      return;
    }
    try {
      const maybePromise = btn.onPress();
      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        setBusyIdx(idx);
        await maybePromise;
      }
      setDialog(null);
    } finally {
      setBusyIdx(null);
    }
  };

  const meta = VARIANT_META[dialog?.variant || 'info'];
  const DialogIcon = meta.Icon;

  const toastMeta = VARIANT_META[toast?.variant || 'info'];
  const ToastIcon = toastMeta.Icon;

  return (
    <>
      {/* Branded 3D Alert / Confirm Dialog */}
      <Modal
        visible={!!dialog}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (busyIdx === null && canDismissBackdrop) setDialog(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardAvoid}
        >
          <Pressable
            style={styles.backdrop}
            onPress={() => {
              if (busyIdx === null && canDismissBackdrop) setDialog(null);
            }}
          >
            <Animated.View
              style={{
                width: '100%',
                alignItems: 'center',
                opacity: dialogAnim,
                transform: reducedMotion
                  ? []
                  : [
                      {
                        scale: dialogAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.92, 1],
                        }),
                      },
                      {
                        translateY: dialogAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [12, 0],
                        }),
                      },
                    ],
              }}
            >
              <Pressable
                accessibilityViewIsModal
                accessibilityRole="alert"
                style={[
                  styles.dialogCard,
                  {
                    backgroundColor: reduceTransparency
                      ? THEME.colors.surface
                      : THEME.glass.surfaceStrong,
                  },
                ]}
                onPress={(e) => e.stopPropagation()}
              >
                <View style={[styles.iconHalo, { backgroundColor: meta.bg, borderColor: meta.border }]}>
                  <DialogIcon size={28} color={meta.iconColor} strokeWidth={2.3} />
                </View>

                <Text style={styles.dialogTitle}>{dialog?.title}</Text>
                <Text style={styles.dialogMessage}>{dialog?.message}</Text>

                <View style={actions.length > 1 ? styles.btnRow : styles.btnSingle}>
                  {actions.map((btn, idx) => {
                    const variant =
                      btn.style === 'destructive'
                        ? 'danger'
                        : btn.style === 'cancel'
                        ? 'secondary'
                        : 'primary';
                    return (
                      <View key={`${btn.text}-${idx}`} style={actions.length > 1 ? styles.btnFlex : undefined}>
                        <Button
                          title={btn.text}
                          variant={variant}
                          isLoading={busyIdx === idx}
                          disabled={busyIdx !== null && busyIdx !== idx}
                          onPress={() => handleAction(btn, idx)}
                        />
                      </View>
                    );
                  })}
                </View>
              </Pressable>
            </Animated.View>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* Non-blocking 3D Toast */}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.toastWrap,
            {
              top: Math.max(insets.top + 10, 18),
              opacity: toastAnim,
              transform: [
                {
                  translateY: toastAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-16, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <View
            style={[
              styles.toastCard,
              {
                borderColor: toastMeta.border,
                backgroundColor: reduceTransparency
                  ? THEME.colors.surface
                  : THEME.glass.surfaceStrong,
              },
            ]}
          >
            <View style={[styles.toastIconBox, { backgroundColor: toastMeta.bg }]}>
              <ToastIcon size={18} color={toastMeta.iconColor} strokeWidth={2.4} />
            </View>
            <Text style={styles.toastText} numberOfLines={2}>
              {toast.message}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  keyboardAvoid: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: THEME.glass.backdrop,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: THEME.glass.surfaceStrong,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderTopColor: THEME.glass.highlightTop,
    borderColor: THEME.glass.borderStrong,
    borderBottomWidth: 4,
    borderBottomColor: THEME.glass.lipBottom,
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 14,
  },
  iconHalo: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: THEME.colors.textPrimary,
    textAlign: 'center',
    marginBottom: 6,
  },
  dialogMessage: {
    fontSize: 14,
    fontWeight: '500',
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  btnSingle: { width: '100%' },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  btnFlex: { flex: 1 },
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    maxWidth: 400,
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 10,
  },
  toastIconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
});
