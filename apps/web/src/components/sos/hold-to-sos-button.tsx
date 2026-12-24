'use client';

import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SosTriggerMode } from '@safeher/shared';
import { Button } from '@/components/ui/button';

const HOLD_DURATION_MS = 1500;

export function HoldToSosButton({
  disabled,
  onTriggered,
}: {
  disabled?: boolean;
  onTriggered: (mode: SosTriggerMode) => void;
}) {
  const t = useTranslations('sos');
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [keyboardModalOpen, setKeyboardModalOpen] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  const stopHold = () => {
    setHolding(false);
    setProgress(0);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const startHold = () => {
    if (disabled || holding) return;
    setHolding(true);
    startTimeRef.current = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      setProgress(pct);

      if (pct >= 100) {
        stopHold();
        onTriggered(SosTriggerMode.HOLD_BUTTON);
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setKeyboardModalOpen(true);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative flex items-center justify-center">
        <button
          type="button"
          disabled={disabled}
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onKeyDown={handleKeyDown}
          aria-label={t('holdInstruction')}
          className="relative flex h-44 w-44 flex-col items-center justify-center gap-2 rounded-full border-4 border-red-200 bg-red-700 text-white shadow-lg transition-transform select-none hover:bg-red-800 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-4 border-amber-300 transition-opacity"
            style={{
              opacity: holding ? 1 : 0,
              clipPath: `inset(${100 - progress}% 0 0 0)`,
            }}
          />
          <ShieldAlert className="h-9 w-9" aria-hidden="true" />
          <span className="text-base font-bold tracking-wide">{t('buttonLabel')}</span>
          {holding ? (
            <span className="text-xs font-medium text-red-100">{Math.round(progress)}%</span>
          ) : null}
        </button>
      </div>

      <p className="max-w-sm text-center text-xs text-slate-600">{t('holdInstruction')}</p>

      {keyboardModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm SOS Activation"
          className="w-full max-w-md rounded-xl border border-red-300 bg-red-50 p-4 space-y-3"
        >
          <p className="text-sm font-semibold text-red-950">
            Confirm arming an SOS alert? A 5-second cancel window will begin before dispatch.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="sos"
              size="sm"
              onClick={() => {
                setKeyboardModalOpen(false);
                onTriggered(SosTriggerMode.KEYBOARD_CONFIRM);
              }}
            >
              Arm SOS Alert
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setKeyboardModalOpen(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
