import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { WorkspaceTab } from '../components/Sidebar';

export type InvoiceGeneratorSubTab = 'BILL' | 'STOCK' | 'CASH_MEMO' | 'VOUCHER';

export interface K9NavState {
  tab: WorkspaceTab;
  invoiceSubTab: InvoiceGeneratorSubTab;
  root?: boolean;
  armed?: boolean;
  overlayId?: string;
}

interface HistoryWithK9State {
  k9Nav?: K9NavState;
  [key: string]: unknown;
}

interface BackNavigationContextValue {
  isOverlayActive: (id: string) => boolean;
  pushOverlay: (id: string) => void;
  popOverlayFromUi: (id: string) => void;
  subscribeOverlayPop: (
    id: string,
    onPopped: () => void
  ) => () => void;
}

const BackNavigationContext = createContext<BackNavigationContextValue | null>(
  null
);

function readK9Nav(state: unknown): K9NavState | undefined {
  if (!state || typeof state !== 'object') return undefined;
  const candidate = (state as HistoryWithK9State).k9Nav;
  if (!candidate || typeof candidate !== 'object') return undefined;
  if (typeof candidate.tab !== 'string') return undefined;
  return {
    tab: candidate.tab as WorkspaceTab,
    invoiceSubTab:
      candidate.invoiceSubTab === 'STOCK'
        ? 'STOCK'
        : candidate.invoiceSubTab === 'CASH_MEMO'
          ? 'CASH_MEMO'
          : candidate.invoiceSubTab === 'VOUCHER'
            ? 'VOUCHER'
            : 'BILL',
    root: Boolean(candidate.root),
    armed: Boolean(candidate.armed),
    overlayId:
      typeof candidate.overlayId === 'string' ? candidate.overlayId : undefined,
  };
}

function writeHistoryState(mode: 'push' | 'replace', nextNav: K9NavState) {
  if (typeof window === 'undefined') return;
  const currentRaw =
    window.history.state && typeof window.history.state === 'object'
      ? (window.history.state as Record<string, unknown>)
      : {};
  const payload: HistoryWithK9State = {
    ...currentRaw,
    k9Nav: nextNav,
  };
  try {
    if (mode === 'push') {
      window.history.pushState(payload, '');
    } else {
      window.history.replaceState(payload, '');
    }
  } catch {
    // Ignore restricted history environments
  }
}

export function BackNavigationProvider({
  children,
  value,
}: {
  children: ReactNode;
  value: BackNavigationContextValue;
}) {
  return (
    <BackNavigationContext.Provider value={value}>
      {children}
    </BackNavigationContext.Provider>
  );
}

/**
 * Registers a transient modal, drawer, or expandable panel so the mobile
 * hardware/gesture Back button closes it cleanly before navigating away.
 */
export function useBackOverlay(
  id: string,
  isOpen: boolean,
  onClose: () => void
) {
  const ctx = useContext(BackNavigationContext);
  const pushedByMeRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!ctx) return;
    return ctx.subscribeOverlayPop(id, () => {
      if (pushedByMeRef.current) {
        pushedByMeRef.current = false;
        onCloseRef.current();
      }
    });
  }, [ctx, id]);

  useEffect(() => {
    if (!ctx) return;

    if (isOpen) {
      if (!pushedByMeRef.current) {
        pushedByMeRef.current = true;
        ctx.pushOverlay(id);
      }
    } else if (pushedByMeRef.current) {
      pushedByMeRef.current = false;
      ctx.popOverlayFromUi(id);
    }
  }, [ctx, id, isOpen]);
}

interface UseMobileBackNavigationOptions {
  enabled: boolean;
  rootTab: WorkspaceTab;
  onScrollTop?: () => void;
}

export function useMobileBackNavigation({
  enabled,
  rootTab,
  onScrollTop,
}: UseMobileBackNavigationOptions) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(rootTab);
  const [invoiceSubTab, setInvoiceSubTab] =
    useState<InvoiceGeneratorSubTab>('BILL');
  const [exitPromptVisible, setExitPromptVisible] = useState(false);

  const activeTabRef = useRef<WorkspaceTab>(rootTab);
  const invoiceSubTabRef = useRef<InvoiceGeneratorSubTab>('BILL');
  const rootTabRef = useRef<WorkspaceTab>(rootTab);
  const initializedRef = useRef(false);
  const lastK9NavRef = useRef<K9NavState | undefined>(undefined);
  const exitPromptTimerRef = useRef<number | null>(null);
  const exitPromptActiveRef = useRef(false);
  const suppressExitPromptRef = useRef(false);
  const overlaySubscribersRef = useRef<Map<string, Set<() => void>>>(
    new Map()
  );
  const onScrollTopRef = useRef(onScrollTop);
  onScrollTopRef.current = onScrollTop;

  activeTabRef.current = activeTab;
  invoiceSubTabRef.current = invoiceSubTab;
  rootTabRef.current = rootTab;

  const clearExitPrompt = useCallback(() => {
    exitPromptActiveRef.current = false;
    setExitPromptVisible(false);
    if (exitPromptTimerRef.current !== null) {
      window.clearTimeout(exitPromptTimerRef.current);
      exitPromptTimerRef.current = null;
    }
  }, []);

  const showExitPrompt = useCallback(() => {
    exitPromptActiveRef.current = true;
    setExitPromptVisible(true);
    if (exitPromptTimerRef.current !== null) {
      window.clearTimeout(exitPromptTimerRef.current);
    }
    exitPromptTimerRef.current = window.setTimeout(() => {
      exitPromptActiveRef.current = false;
      setExitPromptVisible(false);
      exitPromptTimerRef.current = null;
    }, 2200);
  }, []);

  // Initialize / reset root history state when workspace becomes active
  useEffect(() => {
    if (!enabled) {
      initializedRef.current = false;
      lastK9NavRef.current = undefined;
      clearExitPrompt();
      return;
    }

    if (initializedRef.current && rootTabRef.current === activeTabRef.current) {
      return;
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      setActiveTab(rootTab);
      setInvoiceSubTab('BILL');
      activeTabRef.current = rootTab;
      invoiceSubTabRef.current = 'BILL';

      const rootState: K9NavState = {
        tab: rootTab,
        invoiceSubTab: 'BILL',
        root: true,
      };
      writeHistoryState('replace', rootState);
      lastK9NavRef.current = rootState;
    }
  }, [enabled, rootTab, clearExitPrompt]);

  // Keep root tab aligned if role changes (e.g. client <-> admin)
  useEffect(() => {
    if (!enabled) return;
    if (rootTab === 'invoice-generator' && activeTabRef.current !== 'invoice-generator') {
      setActiveTab('invoice-generator');
      setInvoiceSubTab('BILL');
      activeTabRef.current = 'invoice-generator';
      invoiceSubTabRef.current = 'BILL';
      const rootState: K9NavState = {
        tab: 'invoice-generator',
        invoiceSubTab: 'BILL',
        root: true,
      };
      writeHistoryState('replace', rootState);
      lastK9NavRef.current = rootState;
    }
  }, [enabled, rootTab]);

  // Arm a user-activated guard entry above root on first real interaction
  // (Chromium ignores pushState without user activation, so arming on
  // pointerdown/keydown guarantees the mobile Back button triggers popstate).
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const armRootGuardIfNeeded = () => {
      const current = readK9Nav(window.history.state);
      if (!current?.root) return;

      if (exitPromptActiveRef.current) {
        clearExitPrompt();
      }

      const armedState: K9NavState = {
        tab: activeTabRef.current,
        invoiceSubTab: invoiceSubTabRef.current,
        armed: true,
      };
      writeHistoryState('push', armedState);
      lastK9NavRef.current = armedState;
    };

    window.addEventListener('pointerdown', armRootGuardIfNeeded, {
      capture: true,
      passive: true,
    });
    window.addEventListener('keydown', armRootGuardIfNeeded, {
      capture: true,
      passive: true,
    });

    return () => {
      window.removeEventListener('pointerdown', armRootGuardIfNeeded, true);
      window.removeEventListener('keydown', armRootGuardIfNeeded, true);
    };
  }, [enabled, clearExitPrompt]);

  // Listen to browser / mobile hardware & gesture Back navigation
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handlePopState = (event: PopStateEvent) => {
      const prevState = lastK9NavRef.current;
      const nextState = readK9Nav(event.state);

      if (!nextState) {
        // Fallback if browser landed on an untagged entry
        if (
          activeTabRef.current !== rootTabRef.current ||
          invoiceSubTabRef.current !== 'BILL'
        ) {
          setActiveTab(rootTabRef.current);
          setInvoiceSubTab('BILL');
          onScrollTopRef.current?.();
        }
        lastK9NavRef.current = undefined;
        return;
      }

      // Notify any overlays whose history entry was just popped
      overlaySubscribersRef.current.forEach((callbacks, overlayId) => {
        if (nextState.overlayId !== overlayId) {
          callbacks.forEach((cb) => cb());
        }
      });

      const wasOverlayPop = Boolean(prevState?.overlayId);
      const suppressExit = suppressExitPromptRef.current;
      suppressExitPromptRef.current = false;

      const tabChanged = nextState.tab !== activeTabRef.current;
      const subTabChanged =
        nextState.invoiceSubTab !== invoiceSubTabRef.current;

      if (tabChanged) {
        setActiveTab(nextState.tab);
        activeTabRef.current = nextState.tab;
      }
      if (subTabChanged) {
        setInvoiceSubTab(nextState.invoiceSubTab);
        invoiceSubTabRef.current = nextState.invoiceSubTab;
      }

      if ((tabChanged || subTabChanged) && !wasOverlayPop) {
        clearExitPrompt();
        onScrollTopRef.current?.();
      } else if (
        nextState.root &&
        !wasOverlayPop &&
        !suppressExit &&
        !tabChanged &&
        !subTabChanged
      ) {
        showExitPrompt();
      }

      lastK9NavRef.current = nextState;
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [enabled, clearExitPrompt, showExitPrompt]);

  useEffect(() => {
    return () => {
      if (exitPromptTimerRef.current !== null) {
        window.clearTimeout(exitPromptTimerRef.current);
      }
    };
  }, []);

  const navigateTo = useCallback(
    (
      nextTab: WorkspaceTab,
      options?: { invoiceSubTab?: InvoiceGeneratorSubTab }
    ) => {
      const targetSubTab: InvoiceGeneratorSubTab =
        options?.invoiceSubTab ??
        (nextTab === activeTabRef.current ? invoiceSubTabRef.current : 'BILL');

      clearExitPrompt();

      const currentHistoryNav =
        typeof window !== 'undefined'
          ? readK9Nav(window.history.state)
          : undefined;
      const hasOpenOverlay = Boolean(currentHistoryNav?.overlayId);

      if (
        nextTab === activeTabRef.current &&
        targetSubTab === invoiceSubTabRef.current &&
        !hasOpenOverlay
      ) {
        return;
      }

      const nextNav: K9NavState = {
        tab: nextTab,
        invoiceSubTab: targetSubTab,
      };

      if (hasOpenOverlay) {
        // Replace the open overlay's history entry directly so closing it
        // in the same click never fires a racing history.back().
        writeHistoryState('replace', nextNav);
      } else {
        writeHistoryState('push', nextNav);
      }

      lastK9NavRef.current = nextNav;
      setActiveTab(nextTab);
      setInvoiceSubTab(targetSubTab);
      activeTabRef.current = nextTab;
      invoiceSubTabRef.current = targetSubTab;
      onScrollTopRef.current?.();
    },
    [clearExitPrompt]
  );

  const navigateToTab = useCallback(
    (nextTab: WorkspaceTab) => {
      navigateTo(nextTab, { invoiceSubTab: 'BILL' });
    },
    [navigateTo]
  );

  const navigateInvoiceSubTab = useCallback(
    (nextSubTab: InvoiceGeneratorSubTab) => {
      navigateTo(activeTabRef.current, { invoiceSubTab: nextSubTab });
    },
    [navigateTo]
  );

  const backContextValue = useMemo<BackNavigationContextValue>(
    () => ({
      isOverlayActive: (id: string) => {
        if (typeof window === 'undefined') return false;
        return readK9Nav(window.history.state)?.overlayId === id;
      },
      pushOverlay: (id: string) => {
        if (typeof window === 'undefined') return;
        const current = readK9Nav(window.history.state);
        if (current?.overlayId === id) return;
        clearExitPrompt();
        const nextNav: K9NavState = {
          tab: activeTabRef.current,
          invoiceSubTab: invoiceSubTabRef.current,
          overlayId: id,
        };
        writeHistoryState('push', nextNav);
        lastK9NavRef.current = nextNav;
      },
      popOverlayFromUi: (id: string) => {
        if (typeof window === 'undefined') return;
        const current = readK9Nav(window.history.state);
        if (current?.overlayId === id) {
          suppressExitPromptRef.current = true;
          window.history.back();
        }
      },
      subscribeOverlayPop: (id: string, onPopped: () => void) => {
        let set = overlaySubscribersRef.current.get(id);
        if (!set) {
          set = new Set();
          overlaySubscribersRef.current.set(id, set);
        }
        set.add(onPopped);
        return () => {
          const currentSet = overlaySubscribersRef.current.get(id);
          if (!currentSet) return;
          currentSet.delete(onPopped);
          if (currentSet.size === 0) {
            overlaySubscribersRef.current.delete(id);
          }
        };
      },
    }),
    [clearExitPrompt]
  );

  return {
    activeTab,
    invoiceSubTab,
    navigateToTab,
    navigateInvoiceSubTab,
    exitPromptVisible,
    backContextValue,
  };
}
