import markAsset from "@/assets/wefarm-mark.png.asset.json";
import wordmarkAsset from "@/assets/wefarm-wordmark.png.asset.json";
import { cn } from "@/lib/utils";

/** WeFarm lockup built from the user's logo: plant mark + wordmark, side by side. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <img src={markAsset.url} alt="" width={343} height={256} className="h-11 w-auto" />
      <img src={wordmarkAsset.url} alt="WeFarm" width={412} height={120} className="h-7 w-auto" />
    </span>
  );
}
