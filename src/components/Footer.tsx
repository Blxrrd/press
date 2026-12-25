import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { HiddenCookie } from './HiddenCookie';

interface FooterProps {
  mascotGone: boolean;
  onFeedMascot: () => void;
  onTeaseMascot: () => void;
  onSnatchMascot: () => void;
  onWalkoutMascot: () => void;
  onBaitReturnMascot: () => void;
  onCookieDragChange: (dragging: boolean) => void;
}

export function Footer({
  mascotGone,
  onFeedMascot,
  onTeaseMascot,
  onSnatchMascot,
  onWalkoutMascot,
  onBaitReturnMascot,
  onCookieDragChange,
}: FooterProps) {
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && !navigator.onLine
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <footer className="max-w-[1160px] w-full mx-auto px-4 sm:px-8 pb-7 pt-2">
      <div className="border-t border-swiss-line dark:border-swiss-dark-line pt-4 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-swiss-dim dark:text-swiss-dark-dim">
        <p className="text-center sm:text-left">
          Runs offline in your browser — just drop &amp; go.
        </p>

        <div className="flex items-center gap-3 shrink-0">
          {isOffline && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-swiss-green-soft dark:bg-swiss-dark-green-soft px-2.5 py-0.5 text-[11px] font-medium text-swiss-green dark:text-swiss-dark-green">
              <WifiOff className="w-3 h-3" />
              <span>Offline mode active</span>
            </span>
          )}
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] text-swiss-dim/75 dark:text-swiss-dark-dim/75 select-none">
              This site uses no cookies
            </span>
            <HiddenCookie
              mascotGone={mascotGone}
              onFeed={onFeedMascot}
              onTease={onTeaseMascot}
              onSnatch={onSnatchMascot}
              onWalkout={onWalkoutMascot}
              onBaitReturn={onBaitReturnMascot}
              onDragStateChange={onCookieDragChange}
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
