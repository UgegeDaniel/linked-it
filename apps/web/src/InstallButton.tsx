import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isIos(ua = navigator.userAgent) {
  return /iphone|ipad|ipod/i.test(ua);
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// The browser offers installation once, early. Keep that offer for whichever screen shows the button.
let deferred: BeforeInstallPromptEvent | null = null;
const offerListeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    offerListeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    offerListeners.forEach((l) => l());
  });
}

/** Shows Install when the browser says the app can be installed; on iPhone, shows Add to Home Screen steps. */
export function InstallButton({ className = 'btn btn-secondary' }: { className?: string }) {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(deferred);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const [installed, setInstalled] = useState(isStandalone());

  useEffect(() => {
    const update = () => {
      setPrompt(deferred);
      if (!deferred) setInstalled(isStandalone());
    };
    offerListeners.add(update);
    return () => {
      offerListeners.delete(update);
    };
  }, []);

  if (installed) return null;

  if (prompt) {
    return (
      <button
        className={className}
        onClick={async () => {
          await prompt.prompt();
          const { outcome } = await prompt.userChoice;
          if (outcome === 'accepted') setInstalled(true);
          deferred = null; // an offer can only be used once
          setPrompt(null);
        }}
      >
        Install app
      </button>
    );
  }

  if (isIos()) {
    return (
      <>
        <button className={className} onClick={() => setShowIosSteps((s) => !s)}>
          Install app
        </button>
        {showIosSteps && (
          <ol className="ios-steps">
            <li>Tap the Share button in Safari.</li>
            <li>Choose “Add to Home Screen”.</li>
            <li>Tap Add.</li>
          </ol>
        )}
      </>
    );
  }

  return null;
}
