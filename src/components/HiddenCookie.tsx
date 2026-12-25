import { useEffect, useRef, useState } from 'react';

interface HiddenCookieProps {
  mascotGone: boolean;
  onFeed: () => void;
  onTease: () => void;
  onSnatch: () => void;
  onWalkout: () => void;
  onBaitReturn: () => void;
  onDragStateChange: (dragging: boolean) => void;
}

function CookieIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5 3.6 3.6 0 0 1-3.6-3.6 3.6 3.6 0 0 1-3.6-3.6 3.6 3.6 0 0 1-2.3-2.3Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="fill-swiss-white dark:fill-swiss-dark-surface"
      />
      <circle cx="9" cy="10.5" r="1.25" fill="currentColor" />
      <circle cx="13.8" cy="15.2" r="1.2" fill="currentColor" />
      <circle cx="8.6" cy="15.8" r="0.95" fill="currentColor" />
      <circle cx="14.5" cy="11" r="0.85" fill="currentColor" />
    </svg>
  );
}

export function HiddenCookie({
  mascotGone,
  onFeed,
  onTease,
  onSnatch,
  onWalkout,
  onBaitReturn,
  onDragStateChange,
}: HiddenCookieProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const respawnTimerRef = useRef<number | null>(null);
  const flyTimerRef = useRef<number | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const teaseStreakRef = useRef(0);
  const mascotGoneRef = useRef(mascotGone);
  mascotGoneRef.current = mascotGone;

  const [hidden, setHidden] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [flying, setFlying] = useState<{
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    duration: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      if (respawnTimerRef.current) window.clearTimeout(respawnTimerRef.current);
      if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
      onDragStateChange(false);
    };
  }, [onDragStateChange]);

  const scheduleRespawn = () => {
    if (respawnTimerRef.current) window.clearTimeout(respawnTimerRef.current);
    respawnTimerRef.current = window.setTimeout(() => {
      setHidden(false);
    }, 6000);
  };

  const consumeCookie = () => {
    teaseStreakRef.current = 0;
    setHidden(true);
    onFeed();
    scheduleRespawn();
  };

  const flyToMascot = (
    fromX: number,
    fromY: number,
    duration: number,
    callback: () => void
  ) => {
    const mascot = document.getElementById('theme-mascot');
    if (!mascot) {
      setHidden(true);
      callback();
      scheduleRespawn();
      return;
    }
    const rect = mascot.getBoundingClientRect();
    const toX = rect.left + rect.width / 2;
    const toY = rect.top + rect.height / 2;

    setHidden(true);
    setFlying({ fromX, fromY, toX, toY, duration, active: false });
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setFlying((prev) => (prev ? { ...prev, active: true } : null));
      });
    });

    if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
    flyTimerRef.current = window.setTimeout(() => {
      setFlying(null);
      callback();
      scheduleRespawn();
    }, duration + 15);
  };

  const registerTease = (): boolean => {
    teaseStreakRef.current += 1;
    if (teaseStreakRef.current >= 3) {
      teaseStreakRef.current = 0;
      onWalkout();
      return true;
    }
    onTease();
    return false;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (hidden || e.button !== 0) return;
    e.preventDefault();

    const startX = e.clientX;
    const startY = e.clientY;
    let cursorX = startX;
    let cursorY = startY;
    let lastMoveX = startX;
    let lastMoveY = startY;
    let moveBoost = 0;
    let moved = false;
    let gotClose = false;
    let trembledThisApproach = false;
    let teasedByPullAway = false;
    let finished = false;
    let charge = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const resetMascotTransform = () => {
      const mascot = document.getElementById('theme-mascot');
      if (mascot) mascot.style.transform = '';
    };

    const cleanup = () => {
      if (finished) return;
      finished = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onBlur);
      resetMascotTransform();
      cleanupDragRef.current = null;
    };

    const onBlur = () => {
      cleanup();
      onDragStateChange(false);
      setDragPos(null);
    };

    cleanupDragRef.current = cleanup;

    const tick = (now: number) => {
      if (finished) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!mascotGoneRef.current) {
        const mascot = document.getElementById('theme-mascot');
        if (mascot) {
          const rect = mascot.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = cursorX - cx;
          const dy = cursorY - cy;
          const dist = Math.hypot(dx, dy);

          if (dist <= 210) {
            gotClose = true;
            teasedByPullAway = false;
            const baseRate = dist < 120 ? 0.48 : 0.34;
            const rate = baseRate + Math.min(0.28, moveBoost);
            charge = Math.min(1, charge + dt * rate);

            if (charge >= 0.25) {
              trembledThisApproach = true;
            }

            if (charge >= 1) {
              const snatchX = cursorX;
              const snatchY = cursorY;
              teaseStreakRef.current = 0;
              cleanup();
              onDragStateChange(false);
              setDragPos(null);
              flyToMascot(snatchX, snatchY, 170, onSnatch);
              return;
            }

            if (charge > 0.12) {
              const intensity = Math.pow((charge - 0.12) / 0.88, 1.4);
              const jx = (Math.random() * 2 - 1) * intensity * 3.8;
              const jy = (Math.random() * 2 - 1) * intensity * 3.0;
              const safeDist = dist || 1;
              const leanX = (dx / safeDist) * intensity * 3.5;
              const leanY = (dy / safeDist) * intensity * 2.5;
              const scale = 1 + intensity * 0.08;
              mascot.style.transform = `translate(${(jx + leanX).toFixed(1)}px, ${(
                jy + leanY
              ).toFixed(1)}px) scale(${scale.toFixed(3)})`;
            }
          } else if (dist > 240) {
            if (trembledThisApproach) {
              trembledThisApproach = false;
              teasedByPullAway = true;
              charge = 0;
              mascot.style.transform = '';
              const triggeredWalkout = registerTease();
              if (triggeredWalkout) {
                cleanup();
                onDragStateChange(false);
                setDragPos(null);
                return;
              }
            } else {
              charge = Math.max(0, charge - dt * 0.5);
              if (charge <= 0.12) {
                mascot.style.transform = '';
              }
            }
          }
        }
      }

      moveBoost = Math.max(0, moveBoost - dt * 0.9);
      rafId = requestAnimationFrame(tick);
    };

    const onMove = (ev: PointerEvent) => {
      if (finished) return;
      cursorX = ev.clientX;
      cursorY = ev.clientY;
      const stepDist = Math.hypot(cursorX - lastMoveX, cursorY - lastMoveY);
      lastMoveX = cursorX;
      lastMoveY = cursorY;
      moveBoost = Math.min(0.28, moveBoost + stepDist * 0.004);

      const dist = Math.hypot(cursorX - startX, cursorY - startY);
      if (dist >= 6) {
        if (!moved) {
          moved = true;
          onDragStateChange(true);
          lastTime = performance.now();
          rafId = requestAnimationFrame(tick);
        }
        setDragPos({ x: cursorX, y: cursorY });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (finished) return;
      cleanup();

      if (!moved) {
        const rect = btnRef.current?.getBoundingClientRect();
        const fx = rect ? rect.left + rect.width / 2 : startX;
        const fy = rect ? rect.top + rect.height / 2 : startY;
        if (mascotGoneRef.current) {
          teaseStreakRef.current = 0;
          flyToMascot(fx, fy, 300, onBaitReturn);
        } else {
          teaseStreakRef.current = 0;
          flyToMascot(fx, fy, 420, onFeed);
        }
        return;
      }

      onDragStateChange(false);
      setDragPos(null);

      const mascot = document.getElementById('theme-mascot');
      if (!mascot) return;
      const rect = mascot.getBoundingClientRect();

      if (mascotGoneRef.current) {
        const pad = 55;
        const nearHome =
          ev.clientX >= rect.left - pad &&
          ev.clientX <= rect.right + pad &&
          ev.clientY >= rect.top - pad &&
          ev.clientY <= rect.bottom + pad;
        const distToHome = Math.hypot(
          ev.clientX - (rect.left + rect.width / 2),
          ev.clientY - (rect.top + rect.height / 2)
        );
        if (nearHome || distToHome <= 95) {
          teaseStreakRef.current = 0;
          setHidden(true);
          onBaitReturn();
          scheduleRespawn();
        }
        return;
      }

      const pad = 28;
      const withinPaddedRect =
        ev.clientX >= rect.left - pad &&
        ev.clientX <= rect.right + pad &&
        ev.clientY >= rect.top - pad &&
        ev.clientY <= rect.bottom + pad;
      const distToCenter = Math.hypot(
        ev.clientX - (rect.left + rect.width / 2),
        ev.clientY - (rect.top + rect.height / 2)
      );

      if (withinPaddedRect || distToCenter <= 65) {
        consumeCookie();
      } else if (gotClose && !teasedByPullAway) {
        registerTease();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onBlur);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onPointerDown={handlePointerDown}
        title="cookie?"
        aria-label="Feed mascot a cookie"
        className={`w-4 h-4 flex items-center justify-center text-swiss-ink dark:text-swiss-dark-ink select-none touch-none transition-all duration-200 focus:outline-none ${
          hidden || dragPos
            ? 'opacity-0 pointer-events-none scale-75'
            : 'opacity-25 hover:opacity-90 hover:scale-110 cursor-grab active:cursor-grabbing'
        }`}
      >
        <CookieIcon className="w-4 h-4" />
      </button>

      {dragPos && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 text-swiss-ink dark:text-swiss-dark-ink drop-shadow-md"
          style={{ left: dragPos.x, top: dragPos.y }}
        >
          <CookieIcon className="w-7 h-7" />
        </div>
      )}

      {flying && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 text-swiss-ink dark:text-swiss-dark-ink drop-shadow-md"
          style={{
            left: flying.active ? flying.toX : flying.fromX,
            top: flying.active ? flying.toY : flying.fromY,
            transform: `translate(-50%, -50%) scale(${flying.active ? 0.78 : 1.12}) rotate(${
              flying.active ? 220 : 0
            }deg)`,
            transition: `left ${flying.duration}ms cubic-bezier(0.22, 1, 0.36, 1), top ${flying.duration}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${flying.duration}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          }}
        >
          <CookieIcon className="w-6 h-6" />
        </div>
      )}
    </>
  );
}
