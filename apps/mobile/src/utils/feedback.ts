export type FeedbackVariant = 'info' | 'success' | 'warning' | 'error';

export interface DialogAction {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
}

export interface AppDialogOptions {
  title: string;
  message: string;
  variant?: FeedbackVariant;
  buttons?: DialogAction[];
  /** When false (default for destructive confirms), tapping backdrop will not dismiss. */
  cancelable?: boolean;
}

export interface AppToastOptions {
  message: string;
  variant?: FeedbackVariant;
  durationMs?: number;
}

type DialogListener = (opts: AppDialogOptions | null) => void;
type ToastListener = (opts: AppToastOptions | null) => void;

let dialogListener: DialogListener | null = null;
let toastListener: ToastListener | null = null;

export function registerFeedbackListeners(
  onDialog: DialogListener,
  onToast: ToastListener
): () => void {
  dialogListener = onDialog;
  toastListener = onToast;
  return () => {
    if (dialogListener === onDialog) dialogListener = null;
    if (toastListener === onToast) toastListener = null;
  };
}

/**
 * Sanitizes technical error strings so tokens, stack traces, or internal URLs are never shown in UI dialogs.
 */
export function sanitizeErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw =
    typeof err === 'string'
      ? err
      : (err as { message?: string } | null)?.message || '';
  if (!raw) return fallback;
  if (/Bearer\s+[A-Za-z0-9\-_.]+|eyJ[A-Za-z0-9\-_]+\.|stack|at\s+\w+\s+\(|mongodb\+srv:\/\//i.test(raw)) {
    return fallback;
  }
  return raw.length > 220 ? `${raw.slice(0, 217)}...` : raw;
}

export function showAppDialog(options: AppDialogOptions): void {
  if (dialogListener) {
    dialogListener(options);
  }
}

export function showAppToast(
  message: string,
  variant: FeedbackVariant = 'info',
  durationMs = 2800
): void {
  if (toastListener) {
    toastListener({ message, variant, durationMs });
  }
}

export function appAlert(
  title: string,
  message?: string,
  buttons?: DialogAction[],
  explicitVariant?: FeedbackVariant
): void {
  const lower = `${title} ${message || ''}`.toLowerCase();
  const hasDestructive = buttons?.some((b) => b.style === 'destructive');
  let variant: FeedbackVariant = explicitVariant || 'info';
  if (!explicitVariant) {
    if (hasDestructive || /confirm|warning|logout|delete|discard/.test(lower)) variant = 'warning';
    else if (/error|fail|invalid|unable|denied|blocked|missing|required|incomplete/.test(lower)) variant = 'error';
    else if (/success|credit|saved|updated|submitted|claimed|copied|welcome/.test(lower)) variant = 'success';
  }
  showAppDialog({
    title,
    message: message || '',
    variant,
    buttons,
    cancelable: !hasDestructive,
  });
}

export function confirmAppDialog(params: {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}): void {
  showAppDialog({
    title: params.title,
    message: params.message,
    variant: params.destructive ? 'warning' : 'info',
    cancelable: !params.destructive,
    buttons: [
      { text: params.cancelText || 'Cancel', style: 'cancel' },
      {
        text: params.confirmText || 'Confirm',
        style: params.destructive ? 'destructive' : 'default',
        onPress: params.onConfirm,
      },
    ],
  });
}
