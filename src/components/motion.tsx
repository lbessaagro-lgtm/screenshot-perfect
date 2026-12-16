import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";

import { cn } from "@/lib/utils";

const calm = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
  !window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/**
 * Follows the cursor over an element and publishes its position as CSS variables: --px/--py
 * from -1 to 1 (eased, back to 0 on leave) and --mx/--my in percent. Layers read them in a
 * transform, so nothing re-renders and the layout never moves. Off on touch and reduced motion.
 */
export function useCursorDepth<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm()) return;
    let frame = 0;
    const now = { x: 0, y: 0 };
    const goal = { x: 0, y: 0 };
    const step = () => {
      now.x += (goal.x - now.x) * 0.08;
      now.y += (goal.y - now.y) * 0.08;
      el.style.setProperty("--px", now.x.toFixed(4));
      el.style.setProperty("--py", now.y.toFixed(4));
      frame =
        Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.002
          ? requestAnimationFrame(step)
          : 0;
    };
    const move = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      goal.x = x * 2 - 1;
      goal.y = y * 2 - 1;
      el.style.setProperty("--mx", `${(x * 100).toFixed(2)}%`);
      el.style.setProperty("--my", `${(y * 100).toFixed(2)}%`);
      if (!frame) frame = requestAnimationFrame(step);
    };
    const leave = () => {
      goal.x = 0;
      goal.y = 0;
      if (!frame) frame = requestAnimationFrame(step);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
    };
  }, []);
  return ref;
}

/** Transform for one layer inside a useCursorDepth element; depth is the travel in pixels. */
export function depth(pixels: number, scale = 1): CSSProperties {
  return {
    transform: `translate3d(calc(var(--px, 0) * ${pixels}px), calc(var(--py, 0) * ${pixels}px), 0) scale(${scale})`,
  };
}

/** Content below the fold rises into place once when it is scrolled to. Visible without script. */
export function Reveal({
  children,
  className,
  delay = 0,
  image = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  image?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.dataset["reveal"] = "pending";
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          el.dataset["reveal"] = "in";
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      data-reveal="in"
      data-reveal-image={image || undefined}
      aria-hidden={image || undefined}
      className={className}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * Top band of a dashboard: the page header over a quiet drawing of crop rows that fades into
 * the page and answers the cursor by a few pixels. Decorative only; it adds no height.
 */
export function FieldBand({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useCursorDepth<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={cn(
        "relative isolate overflow-hidden rounded-xl border bg-muted px-4 py-4 sm:px-5",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[62%] [mask-image:linear-gradient(to_right,transparent,black_55%)] sm:block"
      >
        <svg
          viewBox="0 0 600 160"
          preserveAspectRatio="xMaxYMid slice"
          className="absolute -inset-3 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] text-primary"
          style={depth(-5)}
          fill="none"
          stroke="currentColor"
        >
          {Array.from({ length: 13 }, (_, row) => {
            const spread = (row - 6) * 58;
            return (
              <path
                key={row}
                d={`M${300 + spread * 0.12} -10 C ${300 + spread * 0.45} 50, ${300 + spread * 0.8} 100, ${300 + spread * 1.5} 180`}
                strokeWidth={1}
                opacity={0.16}
              />
            );
          })}
        </svg>
        <svg
          viewBox="0 0 600 160"
          preserveAspectRatio="xMaxYMid slice"
          className="absolute -inset-3 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] text-primary"
          style={depth(-9)}
          fill="none"
          stroke="currentColor"
        >
          <path d="M-20 38 C 140 18, 300 30, 620 8" strokeWidth={1} opacity={0.14} />
          <path d="M-20 22 C 160 6, 340 16, 620 -6" strokeWidth={1} opacity={0.09} />
        </svg>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 hidden opacity-70 sm:block"
        style={{
          background:
            "radial-gradient(260px circle at var(--mx, 82%) var(--my, 30%), color-mix(in oklab, var(--primary) 9%, transparent), transparent 70%)",
        }}
      />
      {children}
    </div>
  );
}
