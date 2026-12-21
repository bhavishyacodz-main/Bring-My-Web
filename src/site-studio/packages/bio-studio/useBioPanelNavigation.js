import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { normalizeBioPanel } from "./draft-recovery.js";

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
  const state = useRef({ panel: "", crop: null });
  const pending = useRef(null);
  const popping = useRef(false);
  const busyRef = useRef(busy);

  useLayoutEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useLayoutEffect(() => {
    documentRef.current = document;
    state.current = { panel, crop };
  }, [document, panel, crop]);

  const readPanel = useCallback(() => (
    enabled &&
    typeof window !== "undefined" &&
    window.history.state?.bioScope === scope
      ? normalizeBioPanel(window.history.state?.bioPanel, documentRef.current)
      : ""
  ), [enabled, scope]);

  const navigate = useCallback((next) => {
    if (!enabled || !next || popping.current || state.current.crop || state.current.panel === next) return;
    const previous = window.history.state;
    if (!state.current.panel && next !== "hub") {
      // Give every tool session a real customization-home entry. Without this
      // base entry, Main from a directly opened Products panel lands back on
      // Products because that panel was incorrectly assigned depth 1.
      const home = { ...previous, bioPanel: "hub", bioCrop: false, bioScope: scope, bioDepth: 1 };
      window.history.pushState(home, "", window.location.href);
      window.history.pushState({ ...home, bioPanel: next, bioDepth: 2 }, "", window.location.href);
    } else {
      const depth = !state.current.panel
        ? 1
        : previous?.bioScope === scope && Number.isSafeInteger(previous.bioDepth) && previous.bioDepth >= 1
          ? previous.bioDepth + 1
          : null;
      window.history.pushState({
        ...previous,
        bioPanel: next,
        bioCrop: false,
        bioScope: scope,
        bioDepth: depth
      }, "", window.location.href);
    }
    state.current.panel = next;
    setPanel(next);
  }, [enabled, scope]);

  const back = useCallback(() => {
    if (popping.current) return;
    if (window.history.state?.bioScope === scope && (window.history.state?.bioPanel || window.history.state?.bioCrop)) {
      popping.current = true;
      window.history.back();
    } else {
      state.current.panel = "";
      setPanel("");
    }
  }, [scope]);

  // Home and Done traverse only this editor's own entries; applied document history is independent.
  const jump = useCallback((target) => {
    if (!enabled || popping.current || state.current.crop || state.current.panel === target) return;
    const current = window.history.state;
    const depth = current?.bioScope === scope ? current.bioDepth : null;
    const targetDepth = target === "hub" ? 1 : 0;
    if (Number.isSafeInteger(depth) && depth > targetDepth) {
      popping.current = true;
      window.history.go(targetDepth - depth);
      return;
    }
    // Older preview sessions lack depth metadata. Never guess how far to traverse.
    window.history.replaceState({
      ...current,
      bioScope: scope,
      bioPanel: target,
      bioCrop: false,
      bioDepth: null
    }, "", window.location.href);
    state.current.panel = target;
    setPanel(target);
  }, [enabled, scope]);

  const home = useCallback(() => jump("hub"), [jump]);
  const exit = useCallback(() => jump(""), [jump]);

  const finish = useCallback((file) => {
    const resolve = pending.current;
    pending.current = null;
    state.current.crop = null;
    setCrop(null);
    resolve?.(file);
    if (window.history.state?.bioCrop && !popping.current) {
      popping.current = true;
      window.history.back();
    }
  }, []);

  const requestCrop = useCallback((file, ratio) => {
    if (!enabled) return Promise.resolve(file);
    if (pending.current || popping.current) return Promise.resolve(null);
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) || file.size < 1 || file.size > 20 * 1024 * 1024) {
      return Promise.reject(new Error("Choose a JPG, PNG, WebP or AVIF photo up to 20 MB."));
    }
    return new Promise((resolve) => {
      pending.current = resolve;
      const next = { file, ratio };
      state.current.crop = next;
      window.history.pushState({
        ...window.history.state,
        bioPanel: state.current.panel,
        bioCrop: true,
        bioScope: scope
      }, "", window.location.href);
      setCrop(next);
    });
  }, [enabled, scope]);

  useEffect(() => {
    if (!enabled) return undefined;
    const pop = () => {
      popping.current = false;
      if (busyRef.current && !pending.current && state.current.panel) {
        // Keep the active panel in history while a crop upload/save is running.
        window.history.pushState({
          ...window.history.state,
          bioPanel: state.current.panel,
          bioCrop: false,
          bioScope: scope
        }, "", window.location.href);
        return;
      }
      if (pending.current) {
        const resolve = pending.current;
        pending.current = null;
        state.current.crop = null;
        setCrop(null);
        resolve(null);
      }
      const next = readPanel();
      state.current.panel = next;
      setPanel(next);
      if (window.history.state?.bioCrop) {
        window.history.replaceState({ ...window.history.state, bioCrop: false }, "", window.location.href);
      }
    };
    window.addEventListener("popstate", pop);
    if (window.history.state?.bioScope === scope && window.history.state?.bioCrop) {
      popping.current = true;
      window.history.back();
    }
    return () => {
      window.removeEventListener("popstate", pop);
      pending.current?.(null);
      pending.current = null;
    };
  }, [enabled, scope, readPanel]);

  return { panel, crop, navigate, back, home, exit, finish, requestCrop };
}
