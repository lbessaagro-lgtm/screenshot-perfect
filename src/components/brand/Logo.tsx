import markAsset from "@/assets/wefarm-mark.png.asset.json";
import wordmarkAsset from "@/assets/wefarm-wordmark.png.asset.json";
import { cn } from "@/lib/utils";

/** WeFarm lockup built from the user's logo: plant mark + wordmark, side by side. */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <img
        src={markAsset.url}
        alt=""
        width={343}
        height={256}
        className={cn("w-auto", compact ? "h-7" : "h-11")}
      />
      <img
        src={wordmarkAsset.url}
        alt="WeFarm"
        width={412}
        height={120}
        className={cn("w-auto", compact ? "h-[18px]" : "h-7")}
      />
    </span>
  );
}
