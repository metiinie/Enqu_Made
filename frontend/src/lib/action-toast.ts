export type ActionToastTone = "success" | "info" | "warning";

export interface ActionToastInput {
  title: string;
  message?: string;
  tone?: ActionToastTone;
  dedupeKey?: string;
  durationMs?: number;
}

export interface ActionToastItem {
  id: string;
  title: string;
  message?: string;
  tone: ActionToastTone;
  dedupeKey?: string;
  createdAt: number;
}

type ToastListener = (items: ActionToastItem[]) => void;

const listeners = new Set<ToastListener>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let toasts: ActionToastItem[] = [];
let seq = 0;

function emit() {
  const snapshot = [...toasts];
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function dismissActionToast(id: string): void {
  const existingTimer = timers.get(id);
  if (existingTimer) {
    clearTimeout(existingTimer);
    timers.delete(id);
  }
  const next = toasts.filter((t) => t.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

export function clearActionToasts(): void {
  for (const timer of timers.values()) {
    clearTimeout(timer);
  }
  timers.clear();
  toasts = [];
  emit();
}

export function showActionToast(input: ActionToastInput): string {
  const title = input.title.trim();
  if (!title) return "";

  const durationMs = input.durationMs ?? 4200;
  const tone: ActionToastTone = input.tone ?? "success";

  if (input.dedupeKey) {
    const existing = toasts.find((item) => item.dedupeKey === input.dedupeKey);
    if (existing) {
      const prevTimer = timers.get(existing.id);
      if (prevTimer) clearTimeout(prevTimer);
      timers.delete(existing.id);
      toasts = toasts.filter((item) => item.id !== existing.id);
    }
  }

  const id = `action-toast-${++seq}`;
  const item: ActionToastItem = {
    id,
    title,
    message: input.message?.trim() || undefined,
    tone,
    dedupeKey: input.dedupeKey,
    createdAt: Date.now(),
  };

  toasts = [...toasts.slice(-2), item];
  emit();

  if (typeof window !== "undefined" && durationMs > 0) {
    const timer = setTimeout(() => {
      dismissActionToast(id);
    }, durationMs);
    timers.set(id, timer);
  }

  return id;
}

export function getActionToastsSnapshot(): ActionToastItem[] {
  return [...toasts];
}

export function subscribeActionToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener(getActionToastsSnapshot());
  return () => {
    listeners.delete(listener);
  };
}
