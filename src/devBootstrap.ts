// Runs before any React component module in ESM depth-first evaluation order.
// Stripped completely by Vite in production builds.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) {
        void reg.unregister();
      }
    });
  }

  if ('caches' in window) {
    void caches.keys().then((keys) => {
      for (const key of keys) {
        void caches.delete(key);
      }
    });
  }

  // Defensive fallback if an old cached index.html omitted the @react-refresh preamble
  const win = window as unknown as {
    $RefreshReg$?: (type: unknown, id?: string) => void;
    $RefreshSig$?: () => (type: unknown) => unknown;
  };
  if (typeof win.$RefreshReg$ !== 'function') {
    win.$RefreshReg$ = () => {};
  }
  if (typeof win.$RefreshSig$ !== 'function') {
    win.$RefreshSig$ = () => (type: unknown) => type;
  }
}
