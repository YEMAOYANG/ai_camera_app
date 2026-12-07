import Image from "next/image";

export function MiraMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "mira-wordmark mira-wordmark--compact" : "mira-wordmark"} aria-label="Mira 学习空间">
      <span className="mira-wordmark-badge" aria-hidden="true">
        <Image src="/images/brand/nuantong-logo-mark.png" alt="" width={36} height={36} className="h-full w-full object-contain" />
      </span>
      <strong aria-hidden="true">暖瞳</strong>
      {!compact && <span>学习空间</span>}
    </div>
  );
}
