import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { normalizeBioPanel } from "./draft-recovery.js";

export const BIO_HISTORY_POP_TIMEOUT_MS = 1200;

export function shouldBlockBioNavigation({ enabled, busy, popping, cropping }) {
  return !enabled || busy || popping || cropping;
}

// Subpanels own same-URL history entries. Workspace history ignores same-screen
// pops; Back moves one level without resetting the shared editor document.
export function useBioPanelNavigation(enabled, scope = "", document, busy = false) {
  const documentRef = useRef(document);
  const [panel, setPanel] = useState(() => (
    enabled &&
    typeof window !== "undefined" &&
    window.history.state?.bioScope === scope
      ? normalizeBioPanel(window.history.state?.bioPanel, document)
      : ""
  ));
  const [crop, setCrop] = useState(null);
  const state = useRef({ panel: "", crop: null, depth: null });
  const pending = useRef(null);
  const popping = useRef(false);
  const popTimer = useRef(null);
  const busyRef = useRef(busy);

  useLayoutEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useLayoutEffect(() => {
    documentRef.current = document;
    const historyState = typeof window === "undefined" ? null : window.history.state;
    state.current = {
      panel,
      crop,
      depth: historyState?.bioScope === scope && Number.isSafeInteger(historyState.bioDepth)
        ? historyState.bioDepth
        : null,
    };
  }, [document, panel, crop, scope]);

  const clearPopWatchdog = useCallback(() => {
    if (popTimer.current !== null) {
      window.clearTimeout(popTimer.current);
      popTimer.current = null;
    }
  }, []);

  // History traversal is asynchronous. A bounded watchdog prevents a missing
  // popstate event from permanently locking editor navigation.
  const beginHistoryTraversal = useCallback((traverse) => {
    if (popping.current) return false;
    popping.current = true;
    clearPopWatchdog();
    popTimer.current = window.setTimeout(() => {
      popping.current = false;
      popTimer.current = null;
    }, BIO_HISTORY_POP_TIMEOUT_MS);
    try {
      traverse();
      return true;
    } catch (error) {
      clearPopWatchdog();
      popping.current = false;
      throw error;
    }
  }, [clearPopWatchdog]);

  const readPanel = useCallback(() => (
    enabled &&
    typeof window !== "undefined" &&
    window.history.state?.bioScope === scope
      ? normalizeBioPanel(window.history.state?.bioPanel, documentRef.current)
      : ""
  ), [enabled, scope]);

  const navigate = useCallback((next) => {
    if (!next || shouldBlockBioNavigation({
      enabled,
      busy: busyRef.current,
      popping: popping.current,
      cropping: Boolean(state.current.crop),
    }) || state.current.panel === next) return;
    const previous = window.history.state;
    const nextState = {
      ...previous,
      bioPanel: next,
      bioCrop: false,
      bioScope: scope,
      bioDepth: null,
    };

    if (!state.current.panel && next !== "hub") {
      // Give a directly opened tool a real customization-home entry. If the
      // second history write fails, replace the home entry rather than leaving
      // a misleading duplicate entry behind.
      const home = { ...previous, bioPanel: "hub", bioCrop: false, bioScope: scope, bioDepth: 1 };
      try {
        window.history.pushState(home, "", window.location.href);
        try {
          window.history.pushState({ ...home, ...nextState, bioDepth: 2 }, "", window.location.href);
          nextState.bioDepth = 2;
        } catch {
          window.history.replaceState(nextState, "", window.location.href);
        }
      } catch {
        try {
          window.history.replaceState(nextState, "", window.location.href);
        } catch {
          return;
        }
      }
    } else {
      const depth = !state.current.panel
        ? 1
        : previous?.bioScope === scope && Number.isSafeInteger(previous.bioDepth) && previous.bioDepth >= 1
          ? previous.bioDepth + 1
          : null;
      nextState.bioDepth = depth;
      try {
        window.history.pushState(nextState, "", window.location.href);
      } catch {
        try {
          window.history.replaceState(nextState, "", window.location.href);
        } catch {
          return;
        }
        nextState.bioDepth = null;
      }
    }
    state.current = { panel: next, crop: null, depth: nextState.bioDepth };
    setPanel(next);
  }, [enabled, scope]);

  const back = useCallback(() => {
    if (shouldBlockBioNavigation({
      enabled,
      busy: busyRef.current,
      popping: popping.current,
      cropping: Boolean(state.current.crop),
    })) return;
    if (window.history.state?.bioScope === scope && (window.history.state?.bioPanel || window.history.state?.bioCrop)) {
      try {
        beginHistoryTraversal(() => window.history.back());
      } catch {
        state.current = { ...state.current, crop: null };
      }
    } else {
      state.current = { panel: "", crop: null, depth: null };
      setPanel("");
    }
  }, [beginHistoryTraversal, enabled, scope]);

  // Home and Done traverse only this editor's own entries; applied document history is independent.
  const jump = useCallback((target) => {
    if (shouldBlockBioNavigation({
      enabled,
      busy: busyRef.current,
      popping: popping.current,
      cropping: Boolean(state.current.crop),
    }) || state.current.panel === target) return;
    const current = window.history.state;
    const depth = current?.bioScope === scope ? current.bioDepth : null;
    const targetDepth = target === "hub" ? 1 : 0;
    if (Number.isSafeInteger(depth) && depth > targetDepth) {
      try {
        beginHistoryTraversal(() => window.history.go(targetDepth - depth));
      } catch {
        // Fall through to a same-entry replacement if traversal is unavailable.
      }
      if (popping.current) return;
    }
    const nextState = {
      ...current,
      bioScope: scope,
      bioPanel: target,
      bioCrop: false,
      bioDepth: Number.isSafeInteger(depth) ? targetDepth : null,
    };
    try {
      window.history.replaceState(nextState, "", window.location.href);
    } catch {
      return;
    }
    state.current = { panel: target, crop: null, depth: nextState.bioDepth };
    setPanel(target);
  }, [beginHistoryTraversal, enabled, scope]);

  const home = useCallback(() => jump("hub"), [jump]);
  const exit = useCallback(() => jump(""), [jump]);

  const finish = useCallback((file) => {
    const resolve = pending.current;
    if (!resolve) return;
    pending.current = null;
    state.current = { ...state.current, crop: null };
    setCrop(null);
    resolve(file);
    const historyState = window.history.state;
    if (historyState?.bioScope === scope && historyState?.bioCrop && !popping.current) {
      try {
        beginHistoryTraversal(() => window.history.back());
      } catch {
        try {
          window.history.replaceState({ ...historyState, bioCrop: false }, "", window.location.href);
        } catch {
          // The crop UI is already closed; a later navigation can recover history.
        }
      }
    }
  }, [beginHistoryTraversal, scope]);

  const requestCrop = useCallback((file, ratio) => {
    if (!enabled) return Promise.resolve(file);
    if (busyRef.current) return Promise.reject(new Error("Wait for the current save or upload to finish before editing another photo."));
    if (pending.current || popping.current) return Promise.reject(new Error("A photo adjustment is already in progress."));
    if (!file || !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) ||
        !Number.isFinite(file.size) || file.size < 1 || file.size > 20 * 1024 * 1024) {
      return Promise.reject(new Error("Choose a JPG, PNG, WebP or AVIF photo up to 20 MB."));
    }
    if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 10) {
      return Promise.reject(new Error("The selected photo frame is invalid. Choose the photo again."));
    }
    return new Promise((resolve, reject) => {
      const next = { file, ratio };
      const previous = window.history.state;
      try {
        window.history.pushState({
          ...previous,
          bioPanel: state.current.panel,
          bioCrop: true,
          bioScope: scope,
          bioDepth: state.current.depth,
        }, "", window.location.href);
      } catch {
        reject(new Error("Photo adjustment could not be opened. Please try again."));
        return;
      }
      pending.current = resolve;
      state.current = { ...state.current, crop: next };
      setCrop(next);
    });
  }, [enabled, scope]);

  useEffect(() => {
    if (!enabled) return undefined;
    const pop = () => {
      clearPopWatchdog();
      popping.current = false;
      if (busyRef.current && !pending.current && state.current.panel) {
        // Restore the editor's active entry and preserve its known depth while
        // a save/upload is in flight.
        try {
          window.history.pushState({
            ...window.history.state,
            bioPanel: state.current.panel,
            bioCrop: false,
            bioScope: scope,
            bioDepth: state.current.depth,
          }, "", window.location.href);
          return;
        } catch {
          // Continue syncing local state if the browser refuses restoration.
        }
      }
      if (pending.current) {
        const resolve = pending.current;
        pending.current = null;
        state.current = { ...state.current, crop: null };
        setCrop(null);
        resolve(null);
      }
      const next = readPanel();
      const historyState = window.history.state;
      state.current = {
        panel: next,
        crop: null,
        depth: historyState?.bioScope === scope && Number.isSafeInteger(historyState.bioDepth)
          ? historyState.bioDepth
          : null,
      };
      setPanel(next);
      if (historyState?.bioScope === scope && historyState?.bioCrop) {
        try {
          window.history.replaceState({ ...historyState, bioCrop: false }, "", window.location.href);
        } catch {
          // Local state is already clear; do not leave the editor locked.
        }
      }
    };
    window.addEventListener("popstate", pop);
    if (window.history.state?.bioScope === scope && window.history.state?.bioCrop) {
      try {
        beginHistoryTraversal(() => window.history.back());
      } catch {
        const current = window.history.state;
        if (current?.bioScope === scope) {
          try { window.history.replaceState({ ...current, bioCrop: false }, "", window.location.href); } catch { /* no-op */ }
        }
      }
    }
    return () => {
      window.removeEventListener("popstate", pop);
      clearPopWatchdog();
      popping.current = false;
      pending.current?.(null);
      pending.current = null;
      state.current = { ...state.current, crop: null };
      setCrop(null);
    };
  }, [beginHistoryTraversal, clearPopWatchdog, enabled, readPanel, scope]);

  return { panel, crop, navigate, back, home, exit, finish, requestCrop };
}
