import { useCallback, useEffect, useState } from 'react';

export interface Pip {
  supported: boolean;
  win: Window | null;
  open: () => Promise<void>;
  close: () => void;
}

/** A small always-on-top window (Document Picture-in-Picture) that React can render into with a portal. */
export function usePip(): Pip {
  const [win, setWin] = useState<Window | null>(null);
  const supported = typeof window !== 'undefined' && !!window.documentPictureInPicture && window.isSecureContext;

  useEffect(() => () => win?.close(), [win]);

  const open = useCallback(async () => {
    const api = window.documentPictureInPicture;
    if (!api) return;
    if (api.window) {
      api.window.focus();
      return;
    }
    const pip = await api.requestWindow({ width: 340, height: 460 });
    const doc = pip.document;
    // Resolve the app's relative asset URLs (stylesheets, fonts) against the app, not about:blank.
    const base = doc.createElement('base');
    base.href = location.href;
    doc.head.append(base);
    for (const node of document.head.querySelectorAll('style, link[rel="stylesheet"]')) doc.head.append(node.cloneNode(true));
    doc.title = 'Rust Breeder scanner';
    doc.documentElement.lang = 'en';
    doc.body.className = 'pip';
    pip.addEventListener('pagehide', () => setWin(null), { once: true });
    setWin(pip);
  }, []);

  const close = useCallback(() => win?.close(), [win]);

  return { supported, win, open, close };
}
