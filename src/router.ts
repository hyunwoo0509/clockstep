import { useCallback, useEffect, useState } from 'react';

export function useRoute() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = useCallback((next: string) => {
    if (next === window.location.pathname) {
      setPath(next);
      return;
    }
    window.history.pushState({}, '', next);
    setPath(next);
    window.scrollTo(0, 0);
  }, []);
  return { path, go };
}

export function pageName(path: string): 'home' | 'workspace' | 'library' | 'settings' | 'scorecard' | 'account' | 'pricing' {
  if (path.startsWith('/workspace')) return 'workspace';
  if (path.startsWith('/library')) return 'library';
  if (path.startsWith('/settings')) return 'settings';
  if (path.startsWith('/scorecard')) return 'scorecard';
  if (path.startsWith('/account')) return 'account';
  if (path.startsWith('/pricing')) return 'pricing';
  return 'home';
}
