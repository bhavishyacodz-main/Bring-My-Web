"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "./cinematic-deck.css";

const interactive =
  "canvas,button,a,input,textarea,select,label,summary,[contenteditable=true],.pop-grid,[data-no-deck-swipe]";

export function deckPage(
  offset: number,
  height: number,
  panels: { top: number; height: number }[],
) {
  const center = offset + height / 2;
  const index = panels.findIndex((p) => center < p.top + p.height);
  return index < 0 ? Math.max(0, panels.length - 1) : index;
}

export function CinematicDeck({
  count,
  slides,
  onPageChange,
}: {
  count: number;
  slides: (go: (index: number) => void) => ReactNode[];
  onPageChange?: (index: number) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const current = useRef(0);
  const notify = useRef(onPageChange);
  useEffect(() => {
    notify.current = onPageChange;
  }, [onPageChange]);
  const wheel = useRef({ last: 0, sum: 0, fired: false });
  const touch = useRef<{ x: number; y: number } | null>(null);
  const panelList = useCallback(
    () =>
      Array.from(
        viewport.current?.querySelectorAll<HTMLElement>(
          ":scope > .bm-cinema-panel",
        ) ?? [],
      ),
    [],
  );
  const go = useCallback(
    (index: number) => {
      const el = viewport.current,
        panel = panelList()[index];
      if (!el || !panel) return;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      el.scrollTo({
        top: panel.offsetTop,
        behavior: reduced ? "instant" : "smooth",
      });
    },
    [panelList],
  );
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function update() {
      frame = 0;
      if (!el) return;
      const panels = panelList(),
        h = el.clientHeight;
      if (!h) return;
      const active = deckPage(
        el.scrollTop,
        h,
        panels.map((p) => ({ top: p.offsetTop, height: p.offsetHeight })),
      );
      if (current.current !== active) {
        current.current = active;
        setPage(active);
        notify.current?.(active);
      }
      for (const panel of panels) {
        const top = panel.offsetTop - el.scrollTop;
        // Large sections remain completely readable while scrolling within them.
        const progress =
          top > 0
            ? Math.min(1, top / h)
            : Math.max(-1, (top + panel.offsetHeight - h) / h);
        const normalized =
          top <= 0 && top + panel.offsetHeight >= h ? 0 : progress;
        panel.style.setProperty(
          "--bm-cinema-progress",
          reduced.matches ? "0" : String(normalized),
        );
        panel.style.setProperty(
          "--bm-cinema-shift",
          reduced.matches ? "0px" : -normalized * 44 + "px",
        );
        panel.style.setProperty(
          "--bm-cinema-scale",
          reduced.matches ? "1" : String(1 - Math.abs(normalized) * 0.04),
        );
        panel.style.setProperty(
          "--bm-cinema-opacity",
          reduced.matches ? "1" : String(1 - Math.abs(normalized) * 0.52),
        );
        panel.style.setProperty(
          "--bm-cinema-layer",
          reduced.matches ? "0px" : -normalized * 90 + "px",
        );
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function onWheel(e: WheelEvent) {
      if (
        !el ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        Math.abs(e.deltaY) < Math.abs(e.deltaX) ||
        !e.deltaY
      )
        return;
      // Preserve native scrolling in controls and nested scroll containers.
      if (
        e.target instanceof Element &&
        e.target.closest(
          "input,textarea,select,canvas,[data-no-deck-swipe],.pop-grid",
        )
      )
        return;
      const panels = panelList(),
        index = deckPage(
          el.scrollTop,
          el.clientHeight,
          panels.map((p) => ({ top: p.offsetTop, height: p.offsetHeight })),
        );
      const panel = panels[index];
      if (!panel) return;
      const dir = Math.sign(e.deltaY);
      const now = performance.now(),
        gesture = wheel.current;
      if (now - gesture.last > 180) {
        gesture.sum = 0;
        gesture.fired = false;
      }
      gesture.last = now;
      if (gesture.fired) {
        e.preventDefault();
        return;
      }
      const top = panel.offsetTop,
        end = top + panel.offsetHeight - el.clientHeight;
      if (
        (dir > 0 && el.scrollTop < end - 3) ||
        (dir < 0 && el.scrollTop > top + 3)
      )
        return;
      const next = index + dir;
      if (next < 0 || next >= panels.length) return;
      e.preventDefault();
      gesture.sum +=
        e.deltaY *
        (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
      if (Math.abs(gesture.sum) >= 28) {
        gesture.fired = true;
        go(next);
      }
    }
    el.addEventListener("scroll", schedule, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    reduced.addEventListener("change", schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(el);
    panelList().forEach((p) => resize.observe(p));
    schedule();
    return () => {
      el.removeEventListener("scroll", schedule);
      el.removeEventListener("wheel", onWheel);
      reduced.removeEventListener("change", schedule);
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [go, panelList, count]);
  return (
    <div className="bm-cinema">
      <div
        className="bm-cinema-viewport"
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label="Swipe through story pages"
        onKeyDown={(e) => {
          if (
            e.target instanceof Element &&
            e.target.closest("input,textarea,select,[contenteditable=true]")
          )
            return;
          if (
            [
              "ArrowRight",
              "ArrowLeft",
              "PageDown",
              "PageUp",
              "Home",
              "End",
            ].includes(e.key)
          ) {
            e.preventDefault();
            go(
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? count - 1
                  : current.current +
                    (["ArrowRight", "PageDown"].includes(e.key) ? 1 : -1),
            );
          }
        }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touch.current =
            e.touches.length === 1 &&
            e.target instanceof Element &&
            !e.target.closest(interactive)
              ? { x: t.clientX, y: t.clientY }
              : null;
        }}
        onTouchCancel={() => {
          touch.current = null;
        }}
        onTouchEnd={(e) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const t = e.changedTouches[0],
            dx = start.x - t.clientX,
            dy = start.y - t.clientY;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4)
            go(current.current + Math.sign(dx));
        }}
      >
        {slides(go).map((content, i) => (
          <div
            key={i}
            className="bm-cinema-panel"
            role="group"
            aria-label={"Page " + (i + 1) + " of " + count}
          >
            <div className="bm-cinema-glow" aria-hidden="true" />
            <div className="bm-cinema-scene">{content}</div>
          </div>
        ))}
      </div>
      {count > 1 && (
        <nav className="bm-cinema-nav" aria-label="Page navigation">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => go(page - 1)}
          >
            ← Back
          </button>
          <div className="bm-cinema-steps">
            <span aria-live="polite">
              {page + 1} / {count}
            </span>
            <div className="bm-cinema-dots">
              {Array.from({ length: count }, (_, i) => (
                <button
                  type="button"
                  key={i}
                  aria-label={"Go to page " + (i + 1)}
                  aria-current={page === i ? "step" : undefined}
                  onClick={() => go(i)}
                >
                  <span />
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => go(page === count - 1 ? 0 : page + 1)}
          >
            {page === count - 1 ? "Start" : "Next →"}
          </button>
        </nav>
      )}
    </div>
  );
}
