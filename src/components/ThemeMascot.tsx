import { useEffect, useRef, useState } from 'react';

export type MascotMood = 'idle' | 'dragging' | 'processing' | 'done' | 'hungry';
type MascotReaction = 'none' | 'dizzy' | 'annoyed' | 'fed' | 'sad' | 'snatched';
type WalkStage =
  | 'home'
  | 'hat'
  | 'walking-out'
  | 'peeking'
  | 'leaving'
  | 'gone'
  | 'sprinting-back';

interface ThemeMascotProps {
  mood?: MascotMood;
  fedTrigger?: number;
  teasedTrigger?: number;
  snatchedTrigger?: number;
  walkoutTrigger?: number;
  baitReturnTrigger?: number;
  onGoneChange?: (gone: boolean) => void;
}

const STORAGE_KEY = 'press-theme';

const ORBIT_LINES = [
  'bro...',
  ':|',
  'haha, very funny. CAN YOU STOP?!',
] as const;

const CLICK_LINES = [
  'please just pick a theme',
  'light. dark. light. dark. happy?',
  'nothing better to do with your time?',
] as const;

const FED_LINES = [
  'nom nom :)',
  'thanks for the cookie',
  'got any more?',
] as const;

const SAD_LINES = [
  ':(',
  'really?',
  'thought we were friends',
] as const;

const SNATCHED_LINES = [
  'mine now :3',
  'too slow',
  'you asked for it',
] as const;

export function ThemeMascot({
  mood = 'idle',
  fedTrigger = 0,
  teasedTrigger = 0,
  snatchedTrigger = 0,
  walkoutTrigger = 0,
  baitReturnTrigger = 0,
  onGoneChange,
}: ThemeMascotProps) {
  const mascotRef = useRef<HTMLButtonElement | null>(null);
  const eyeGroupRef = useRef<HTMLDivElement | null>(null);
  const leftEyeRef = useRef<HTMLSpanElement | null>(null);
  const rightEyeRef = useRef<HTMLSpanElement | null>(null);
  const isBlinkingRef = useRef(false);
  const clickTimesRef = useRef<number[]>([]);
  const orbitCountRef = useRef(0);
  const clickCountRef = useRef(0);
  const fedCountRef = useRef(0);
  const sadCountRef = useRef(0);
  const snatchedCountRef = useRef(0);
  const reactionTimerRef = useRef<number | null>(null);
  const walkTimersRef = useRef<number[]>([]);
  const activeTransitionRef = useRef<{ skipTransition?: () => void } | null>(null);
  const prevAngleRef = useRef<number | null>(null);
  const orbitAccumRef = useRef(0);
  const lastOrbitTimeRef = useRef(0);
  const prevFedRef = useRef(fedTrigger);
  const prevTeasedRef = useRef(teasedTrigger);
  const prevSnatchedRef = useRef(snatchedTrigger);
  const prevWalkoutRef = useRef(walkoutTrigger);
  const prevBaitRef = useRef(baitReturnTrigger);
  const wasGrumpyRef = useRef(false);

  const [reaction, setReaction] = useState<MascotReaction>('none');
  const [reactionLine, setReactionLine] = useState<string>(ORBIT_LINES[0]);
  const [walkStage, setWalkStage] = useState<WalkStage>('home');
  const [walkOffsetX, setWalkOffsetX] = useState(0);
  const [showBait, setShowBait] = useState(false);

  const reactionRef = useRef<MascotReaction>(reaction);
  reactionRef.current = reaction;
  const walkStageRef = useRef<WalkStage>(walkStage);
  walkStageRef.current = walkStage;

  const isWalking = walkStage !== 'home';
  const showTrackingEyes =
    !isWalking &&
    reaction === 'none' &&
    (mood === 'idle' || mood === 'dragging' || mood === 'hungry');

  const clearWalkTimers = () => {
    for (const id of walkTimersRef.current) {
      window.clearTimeout(id);
    }
    walkTimersRef.current = [];
  };

  const triggerReaction = (next: 'dizzy' | 'annoyed') => {
    const line =
      next === 'dizzy'
        ? ORBIT_LINES[orbitCountRef.current++ % ORBIT_LINES.length]
        : CLICK_LINES[clickCountRef.current++ % CLICK_LINES.length];
    wasGrumpyRef.current = true;
    setReactionLine(line);
    setReaction(next);
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => {
      setReaction('none');
      wasGrumpyRef.current = false;
    }, 3600);
  };

  // Dramatic silent walkout sequence after 3 cookie teases
  useEffect(() => {
    if (walkoutTrigger === prevWalkoutRef.current || walkoutTrigger <= 0) return;
    prevWalkoutRef.current = walkoutTrigger;

    clearWalkTimers();
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    setReaction('none');
    wasGrumpyRef.current = false;
    setShowBait(false);

    const rect = mascotRef.current?.getBoundingClientRect();
    const offscreenX = rect ? Math.max(96, window.innerWidth - rect.left + 64) : 160;
    const peekX = rect ? Math.max(24, window.innerWidth - rect.right - 8) : 64;

    setWalkOffsetX(0);
    setWalkStage('hat');

    walkTimersRef.current.push(
      window.setTimeout(() => {
        setWalkStage('walking-out');
        setWalkOffsetX(offscreenX);
      }, 550),
      window.setTimeout(() => {
        setWalkStage('peeking');
        setWalkOffsetX(peekX);
      }, 2350),
      window.setTimeout(() => {
        setWalkStage('leaving');
        setWalkOffsetX(offscreenX);
      }, 3600),
      window.setTimeout(() => {
        setWalkStage('gone');
        onGoneChange?.(true);
      }, 4300)
    );
  }, [walkoutTrigger, onGoneChange]);

  // Lightspeed sprint return when the user throws cookie bait
  useEffect(() => {
    if (baitReturnTrigger === prevBaitRef.current || baitReturnTrigger <= 0) return;
    prevBaitRef.current = baitReturnTrigger;

    if (walkStageRef.current === 'home') return;

    clearWalkTimers();
    setReaction('none');
    setShowBait(true);

    // Ensure he starts from off-screen before zipping home
    const rect = mascotRef.current?.getBoundingClientRect();
    const offscreenX = rect ? Math.max(96, window.innerWidth - rect.left + 64) : 160;
    setWalkOffsetX(offscreenX);
    setWalkStage('sprinting-back');

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setWalkOffsetX(0);
      });
    });

    walkTimersRef.current.push(
      window.setTimeout(() => {
        setShowBait(false);
        setWalkStage('home');
        onGoneChange?.(false);
        wasGrumpyRef.current = false;
        setReactionLine('okay fine...');
        setReaction('snatched');
        if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
        reactionTimerRef.current = window.setTimeout(() => {
          setReaction('none');
        }, 3200);
      }, 260)
    );
  }, [baitReturnTrigger, onGoneChange]);

  // Picking up a cookie immediately snaps his attention back to the cookie
  useEffect(() => {
    if (mood !== 'hungry' || walkStageRef.current !== 'home') return;
    if (reactionRef.current !== 'none' && reactionRef.current !== 'fed' && reactionRef.current !== 'snatched') {
      wasGrumpyRef.current = true;
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
      setReaction('none');
    }
  }, [mood]);

  // Reset eye scale cleanly when mood switches away from hungry
  useEffect(() => {
    if (mood === 'hungry') return;
    const baseScale = mood === 'dragging' ? 'scale(1.23)' : 'scale(1)';
    if (leftEyeRef.current) leftEyeRef.current.style.transform = baseScale;
    if (rightEyeRef.current) rightEyeRef.current.style.transform = baseScale;
  }, [mood]);

  useEffect(() => {
    if (fedTrigger === prevFedRef.current || fedTrigger <= 0) return;
    prevFedRef.current = fedTrigger;
    if (walkStageRef.current !== 'home') return;

    const shouldForgive =
      wasGrumpyRef.current ||
      reactionRef.current === 'annoyed' ||
      reactionRef.current === 'dizzy' ||
      reactionRef.current === 'sad';
    wasGrumpyRef.current = false;

    const line = shouldForgive
      ? 'okay, I forgive you'
      : FED_LINES[fedCountRef.current++ % FED_LINES.length];
    setReactionLine(line);
    setReaction('fed');
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => {
      setReaction('none');
    }, 3400);
  }, [fedTrigger]);

  useEffect(() => {
    if (teasedTrigger === prevTeasedRef.current || teasedTrigger <= 0) return;
    prevTeasedRef.current = teasedTrigger;
    if (walkStageRef.current !== 'home') return;

    wasGrumpyRef.current = true;
    setReactionLine(SAD_LINES[sadCountRef.current++ % SAD_LINES.length]);
    setReaction('sad');
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => {
      setReaction('none');
      wasGrumpyRef.current = false;
    }, 3400);
  }, [teasedTrigger]);

  useEffect(() => {
    if (snatchedTrigger === prevSnatchedRef.current || snatchedTrigger <= 0) return;
    prevSnatchedRef.current = snatchedTrigger;
    if (walkStageRef.current !== 'home') return;

    wasGrumpyRef.current = false;
    setReactionLine(SNATCHED_LINES[snatchedCountRef.current++ % SNATCHED_LINES.length]);
    setReaction('snatched');
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => {
      setReaction('none');
    }, 3800);
  }, [snatchedTrigger]);

  useEffect(() => {
    let cachedCx = 0;
    let cachedCy = 0;
    let centerValid = false;
    let moveRafId = 0;
    let pendingX = 0;
    let pendingY = 0;

    const invalidateCenter = () => {
      centerValid = false;
    };

    const flushPointerMove = () => {
      moveRafId = 0;
      const mascot = mascotRef.current;
      if (!mascot || reaction !== 'none' || walkStage !== 'home') return;

      if (!centerValid) {
        const rect = mascot.getBoundingClientRect();
        cachedCx = rect.left + rect.width / 2;
        cachedCy = rect.top + rect.height / 2;
        centerValid = true;
      }

      const dx = pendingX - cachedCx;
      const dy = pendingY - cachedCy;
      const dist = Math.hypot(dx, dy) || 1;

      if (mood !== 'hungry') {
        const now = performance.now();
        if (dist > 8 && dist < 190) {
          if (now - lastOrbitTimeRef.current > 600) {
            orbitAccumRef.current = 0;
            prevAngleRef.current = null;
          }
          const angle = Math.atan2(dy, dx);
          if (prevAngleRef.current !== null) {
            const prev = prevAngleRef.current;
            const delta = Math.atan2(Math.sin(angle - prev), Math.cos(angle - prev));
            orbitAccumRef.current += delta;
          }
          prevAngleRef.current = angle;
          lastOrbitTimeRef.current = now;

          if (Math.abs(orbitAccumRef.current) >= Math.PI * 5) {
            orbitAccumRef.current = 0;
            prevAngleRef.current = null;
            triggerReaction('dizzy');
            return;
          }
        } else if (dist >= 220) {
          orbitAccumRef.current = 0;
          prevAngleRef.current = null;
        }
      }

      if (mood === 'hungry') {
        const closeness = 1 - Math.min(1, Math.max(0, (dist - 45) / 550));
        const scale = (1.21 + closeness * 0.53).toFixed(2);
        if (leftEyeRef.current) leftEyeRef.current.style.transform = `scale(${scale})`;
        if (rightEyeRef.current) rightEyeRef.current.style.transform = `scale(${scale})`;
      }

      const group = eyeGroupRef.current;
      if (!group || mood === 'processing' || mood === 'done') return;

      const maxX = mood === 'hungry' ? 3.2 : 2.6;
      const maxY = mood === 'hungry' ? 2.0 : 1.6;
      const factor = Math.min(1, dist / 140);
      const offsetX = (dx / dist) * maxX * factor;
      const offsetY = (dy / dist) * maxY * factor;

      if (!isBlinkingRef.current) {
        group.style.transform = `translate3d(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px, 0)`;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (!moveRafId) {
        moveRafId = window.requestAnimationFrame(flushPointerMove);
      }
    };

    const blink = (duration = 120) => {
      if (document.hidden) return;
      const group = eyeGroupRef.current;
      if (!group || reaction !== 'none' || mood !== 'idle' || walkStage !== 'home') return;
      const eyes = group.querySelectorAll('.mascot-eye');
      isBlinkingRef.current = true;
      eyes.forEach((el) => el.classList.add('blinking'));
      window.setTimeout(() => {
        eyes.forEach((el) => el.classList.remove('blinking'));
        isBlinkingRef.current = false;
      }, duration);
    };

    const blinkTimer = window.setInterval(() => {
      if (Math.random() > 0.35) {
        blink(120);
      }
    }, 4200);

    window.addEventListener('resize', invalidateCenter, { passive: true });
    window.addEventListener('scroll', invalidateCenter, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      if (moveRafId) window.cancelAnimationFrame(moveRafId);
      window.removeEventListener('resize', invalidateCenter);
      window.removeEventListener('scroll', invalidateCenter);
      window.removeEventListener('pointermove', handlePointerMove);
      window.clearInterval(blinkTimer);
    };
  }, [reaction, mood, walkStage]);

  useEffect(() => {
    return () => {
      clearWalkTimers();
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (walkStage !== 'home') return;

    const mascot = mascotRef.current;
    if (!mascot) return;

    const now = Date.now();
    clickTimesRef.current = [...clickTimesRef.current.filter((t) => now - t < 3500), now];
    if (clickTimesRef.current.length >= 5) {
      clickTimesRef.current = [];
      triggerReaction('annoyed');
    }

    mascot.classList.remove('mascot-squishing');
    void mascot.offsetWidth;
    mascot.classList.add('mascot-squishing');

    const group = eyeGroupRef.current;
    if (group) {
      const eyes = group.querySelectorAll('.mascot-eye');
      isBlinkingRef.current = true;
      eyes.forEach((el) => el.classList.add('blinking'));
      window.setTimeout(() => {
        eyes.forEach((el) => el.classList.remove('blinking'));
        isBlinkingRef.current = false;
      }, 150);
    }

    const rect = mascot.getBoundingClientRect();
    const x = e.clientX || rect.left + rect.width / 2;
    const y = e.clientY || rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const toggleTheme = () => {
      const nextIsDark = !document.documentElement.classList.contains('dark');
      document.documentElement.classList.toggle('dark', nextIsDark);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', nextIsDark ? '#0E1013' : '#F8F9FA');
      }
      try {
        localStorage.setItem(STORAGE_KEY, nextIsDark ? 'dark' : 'light');
      } catch {
        // ignore storage errors
      }
    };

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => {
        ready: Promise<void>;
        finished: Promise<void>;
        skipTransition?: () => void;
      };
    };

    if (activeTransitionRef.current) {
      try {
        activeTransitionRef.current.skipTransition?.();
      } catch {
        // ignore
      }
      activeTransitionRef.current = null;
      document.documentElement.classList.remove('vt-active');
      toggleTheme();
      return;
    }

    if (typeof docWithVT.startViewTransition === 'function' && !prefersReducedMotion) {
      document.documentElement.classList.add('vt-active');
      try {
        const transition = docWithVT.startViewTransition(toggleTheme);
        activeTransitionRef.current = transition;
        transition.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${endRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 460,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
              }
            );
          })
          .catch(() => {});
        transition.finished.finally(() => {
          if (activeTransitionRef.current === transition) {
            activeTransitionRef.current = null;
          }
          document.documentElement.classList.remove('vt-active');
        });
      } catch {
        document.documentElement.classList.remove('vt-active');
        toggleTheme();
      }
    } else {
      toggleTheme();
    }
  };

  const stateClass =
    walkStage !== 'home'
      ? ''
      : reaction === 'dizzy'
      ? 'mascot-dizzy'
      : reaction === 'annoyed'
      ? 'mascot-annoyed'
      : reaction === 'fed' || reaction === 'snatched'
      ? 'mascot-chew'
      : reaction === 'sad'
      ? 'mascot-sad'
      : mood === 'done'
      ? 'mascot-done'
      : '';

  const walkTransition =
    walkStage === 'walking-out'
      ? 'transform 1700ms linear'
      : walkStage === 'peeking'
      ? 'transform 480ms cubic-bezier(0.22, 1, 0.36, 1)'
      : walkStage === 'leaving'
      ? 'transform 620ms ease-in'
      : walkStage === 'sprinting-back'
      ? 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1)'
      : 'none';

  const showLegs = walkStage === 'walking-out' || walkStage === 'leaving';

  return (
    <div className="relative shrink-0 w-[38px] h-[28px]">
      {/* Bait cookie waiting at empty spot during lightspeed return */}
      {showBait && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-swiss-ink dark:text-swiss-dark-ink">
          <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5" aria-hidden="true">
            <path
              d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5 3.6 3.6 0 0 1-3.6-3.6 3.6 3.6 0 0 1-3.6-3.6 3.6 3.6 0 0 1-2.3-2.3Z"
              stroke="currentColor"
              strokeWidth="1.9"
              className="fill-swiss-white dark:fill-swiss-dark-surface"
            />
            <circle cx="9" cy="10.5" r="1.25" fill="currentColor" />
            <circle cx="13.8" cy="15.2" r="1.2" fill="currentColor" />
            <circle cx="8.6" cy="15.8" r="0.95" fill="currentColor" />
          </svg>
        </div>
      )}

      {/* Anchor stays at home coordinates so cookie drop zone always works even when gone */}
      <button
        ref={mascotRef}
        id="theme-mascot"
        type="button"
        onClick={handleClick}
        title={walkStage === 'home' ? 'Switch theme' : undefined}
        aria-label={walkStage === 'home' ? 'Switch theme' : 'Mascot is away'}
        className={`relative w-[38px] h-[28px] flex items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-swiss-blue dark:focus-visible:ring-swiss-dark-blue ${
          walkStage === 'home'
            ? 'cursor-pointer hover:-translate-y-0.5 transition-transform duration-150'
            : 'pointer-events-none'
        } ${stateClass}`}
      >
        <div
          style={{
            transform: `translateX(${walkOffsetX}px)`,
            transition: walkTransition,
            opacity: walkStage === 'gone' ? 0 : 1,
          }}
        >
          <div
            className={`relative w-[38px] h-[28px] ${
              showLegs
                ? 'mascot-waddle'
                : walkStage === 'sprinting-back'
                ? 'mascot-sprint'
                : ''
            }`}
          >
            <svg
              width="38"
              height="28"
              viewBox="0 0 38 28"
              fill="none"
              aria-hidden="true"
              className="block overflow-visible"
            >
              {/* Little animated legs while walking off */}
              {showLegs && (
                <g className="stroke-swiss-ink dark:stroke-swiss-dark-ink" strokeWidth="2.4" strokeLinecap="round">
                  <line x1="14" y1="24" x2="14" y2="29" className="mascot-leg-l" />
                  <line x1="24" y1="24" x2="24" y2="29" className="mascot-leg-r" />
                </g>
              )}

              {/* Minimalist rounded head silhouette with subtle ears */}
              <path
                d="M7 11.5L9.2 4.3C9.6 3.1 11.2 2.9 11.9 3.9L15.2 8.2H22.8L26.1 3.9C26.8 2.9 28.4 3.1 28.8 4.3L31 11.5C33.8 12.7 35.5 15.2 35.5 18C35.5 22.1 31.8 25.5 26 25.5H12C6.2 25.5 2.5 22.1 2.5 18C2.5 15.2 4.2 12.7 7 11.5Z"
                className="fill-swiss-ink dark:fill-swiss-dark-ink"
              />

              {/* Non-tracking / walkout faces drawn directly on top */}
              {!showTrackingEyes && (
                <g>
                  {walkStage === 'peeking' ? (
                    <>
                      <path
                        d="M10.4 15.0L16.2 17.5"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M27.6 15.0L21.8 17.5"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M15.4 22.0Q19 19.3 22.6 22.0"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                    </>
                  ) : walkStage === 'hat' ||
                    walkStage === 'walking-out' ||
                    walkStage === 'leaving' ? (
                    <>
                      <path
                        d="M10.5 16.3L16 16.7"
                        strokeWidth="2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M22 16.7L27.5 16.3"
                        strokeWidth="2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M16.8 20.8L21.2 20.8"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                    </>
                  ) : walkStage === 'sprinting-back' ? (
                    <>
                      <circle
                        cx="13.5"
                        cy="17"
                        r="2.9"
                        className="fill-swiss-white dark:fill-swiss-dark-surface"
                      />
                      <circle
                        cx="24.5"
                        cy="17"
                        r="2.9"
                        className="fill-swiss-white dark:fill-swiss-dark-surface"
                      />
                    </>
                  ) : reaction === 'dizzy' ? (
                    <>
                      <path
                        d="M11.5 15.2L15.5 19.2M15.5 15.2L11.5 19.2"
                        strokeWidth="2"
                        strokeLinecap="round"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M22.5 15.2L26.5 19.2M26.5 15.2L22.5 19.2"
                        strokeWidth="2"
                        strokeLinecap="round"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                    </>
                  ) : reaction === 'annoyed' ? (
                    <>
                      <path
                        d="M10.5 16.3L16 16.7"
                        strokeWidth="2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M22 16.7L27.5 16.3"
                        strokeWidth="2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M16.8 20.8L21.2 20.8"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                    </>
                  ) : reaction === 'sad' ? (
                    <>
                      <path
                        d="M11 16.4C11.9 19 14.9 19 15.8 16.4"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M22.2 16.4C23.1 19 26.1 19 27 16.4"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                    </>
                  ) : reaction === 'snatched' ? (
                    <>
                      <path
                        d="M10.2 16.0C11.3 13.5 14.7 13.5 15.8 16.0"
                        strokeWidth="2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M22.2 16.0C23.3 13.5 26.7 13.5 27.8 16.0"
                        strokeWidth="2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M15.2 19.0Q17.1 22.4 19 19.4Q20.9 22.4 22.8 19.0"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                    </>
                  ) : reaction === 'fed' || mood === 'done' ? (
                    <>
                      <path
                        d="M11 18.2C11.9 15.6 14.9 15.6 15.8 18.2"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                      <path
                        d="M22.2 18.2C23.1 15.6 26.1 15.6 27 18.2"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        fill="none"
                        className="stroke-swiss-white dark:stroke-swiss-dark-surface"
                      />
                    </>
                  ) : (
                    <g className="mascot-scan-eye">
                      <rect
                        x="10.8"
                        y="16"
                        width="5.4"
                        height="2.6"
                        rx="1.3"
                        className="fill-swiss-white dark:fill-swiss-dark-surface"
                      />
                      <rect
                        x="21.8"
                        y="16"
                        width="5.4"
                        height="2.6"
                        rx="1.3"
                        className="fill-swiss-white dark:fill-swiss-dark-surface"
                      />
                    </g>
                  )}
                </g>
              )}
            </svg>

            {showTrackingEyes && (
              <div
                ref={eyeGroupRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ willChange: 'transform' }}
              >
                <span
                  ref={leftEyeRef}
                  className="mascot-eye absolute block rounded-full bg-swiss-white dark:bg-swiss-dark-surface"
                  style={{
                    left: '13.5px',
                    top: '17.2px',
                    width: '4.7px',
                    height: '4.7px',
                    marginLeft: '-2.35px',
                    marginTop: '-2.35px',
                    transform:
                      mood === 'dragging'
                        ? 'scale(1.23)'
                        : mood === 'hungry'
                        ? 'scale(1.21)'
                        : 'scale(1)',
                  }}
                />
                <span
                  ref={rightEyeRef}
                  className="mascot-eye absolute block rounded-full bg-swiss-white dark:bg-swiss-dark-surface"
                  style={{
                    left: '24.5px',
                    top: '17.2px',
                    width: '4.7px',
                    height: '4.7px',
                    marginLeft: '-2.35px',
                    marginTop: '-2.35px',
                    transform:
                      mood === 'dragging'
                        ? 'scale(1.23)'
                        : mood === 'hungry'
                        ? 'scale(1.21)'
                        : 'scale(1)',
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </button>

      {walkStage === 'home' && reaction !== 'none' && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-full right-0 mt-2 z-50 whitespace-nowrap rounded-lg border border-swiss-line-strong dark:border-swiss-dark-line-strong bg-swiss-white dark:bg-swiss-dark-surface px-2.5 py-1.5 text-[11px] font-medium text-swiss-ink dark:text-swiss-dark-ink shadow-md shadow-black/10 dark:shadow-black/40"
        >
          {reactionLine}
        </div>
      )}
    </div>
  );
}
