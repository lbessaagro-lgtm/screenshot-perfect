import { cn } from "@/lib/utils";

/** The face of Meu Assistente: a little robot that blinks; used wherever the assistant speaks. */
export function Robot({
  className,
  floating = false,
  thinking = false,
}: {
  className?: string;
  /** Gentle up-and-down movement, for the welcome screen. */
  floating?: boolean;
  /** Antenna light pulses while the answer is being prepared. */
  thinking?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-assistant text-assistant",
        floating && "motion-safe:animate-robot-float",
        className,
      )}
    >
      <svg viewBox="0 0 48 48" className="size-full" fill="none">
        <path d="M24 13.5V9.5" stroke="white" strokeWidth="2" strokeLinecap="round" />
        <circle
          cx="24"
          cy="8"
          r="2.4"
          fill="white"
          className={cn(thinking && "motion-safe:animate-pulse")}
        />
        <rect x="7" y="20.5" width="3.5" height="8" rx="1.75" fill="white" />
        <rect x="37.5" y="20.5" width="3.5" height="8" rx="1.75" fill="white" />
        <rect x="11.5" y="13.5" width="25" height="22" rx="8.5" fill="white" />
        <g className="origin-center fill-current [transform-box:fill-box] motion-safe:animate-robot-blink">
          <circle cx="19" cy="22.5" r="2.7" />
          <circle cx="29" cy="22.5" r="2.7" />
        </g>
        <path
          d="M19.5 28.5Q24 32 28.5 28.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
