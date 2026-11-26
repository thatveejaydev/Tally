import { useEffect, useState } from 'react';

/**
 * Returns false on the first render and true one frame later.
 * Render the light parts of a screen first and gate the heavy parts behind this, so
 * navigation can start the transition immediately instead of waiting for a big render.
 */
export function useDeferredMount(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return ready;
}
