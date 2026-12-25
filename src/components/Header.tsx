import { Layers } from 'lucide-react';
import { useRef } from 'react';
import { ThemeMascot, type MascotMood } from './ThemeMascot';

interface HeaderProps {
  mascotMood?: MascotMood;
  fedTrigger?: number;
  teasedTrigger?: number;
  snatchedTrigger?: number;
  walkoutTrigger?: number;
  baitReturnTrigger?: number;
  onMascotGoneChange?: (gone: boolean) => void;
}

export function Header({
  mascotMood = 'idle',
  fedTrigger = 0,
  teasedTrigger = 0,
  snatchedTrigger = 0,
  walkoutTrigger = 0,
  baitReturnTrigger = 0,
  onMascotGoneChange,
}: HeaderProps) {
  const brandRef = useRef<HTMLButtonElement | null>(null);

  const handlePressClick = () => {
    const el = brandRef.current;
    if (!el) return;
    el.classList.remove('press-squashing');
    void el.offsetWidth;
    el.classList.add('press-squashing');
  };

  return (
    <header className="border-b border-swiss-line dark:border-swiss-dark-line bg-swiss-white dark:bg-swiss-dark-surface">
      <div className="max-w-[1160px] mx-auto px-5 sm:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            ref={brandRef}
            type="button"
            onClick={handlePressClick}
            aria-label="Press"
            className="inline-flex items-center gap-2.5 select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-swiss-ink/30 dark:focus-visible:ring-swiss-dark-ink/30 rounded-md"
          >
            <div className="w-6 h-6 rounded bg-swiss-ink dark:bg-swiss-dark-ink text-swiss-white dark:text-swiss-dark-paper flex items-center justify-center shrink-0">
              <Layers className="w-3.5 h-3.5" strokeWidth={2.2} />
            </div>
            <span className="font-semibold text-base tracking-tight text-swiss-ink dark:text-swiss-dark-ink">
              Press
            </span>
          </button>
          <span className="text-xs font-medium text-swiss-dim dark:text-swiss-dark-dim hidden sm:inline translate-y-[1.5px]">
            Media Utility
          </span>
        </div>

        <ThemeMascot
          mood={mascotMood}
          fedTrigger={fedTrigger}
          teasedTrigger={teasedTrigger}
          snatchedTrigger={snatchedTrigger}
          walkoutTrigger={walkoutTrigger}
          baitReturnTrigger={baitReturnTrigger}
          onGoneChange={onMascotGoneChange}
        />
      </div>
    </header>
  );
}
