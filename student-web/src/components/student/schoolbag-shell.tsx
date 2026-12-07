"use client";

import { LoaderCircle, Pause } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { Student } from "@/lib/contracts/student-session";
import { useSchoolbagMotion } from "@/components/schoolbag/schoolbag-motion";
import { Button } from "@/components/ui/button";

export function SchoolbagShell({ student, children, className = "", home = false, navigation, tools, onRest, prefetchHome }: {
  student?: Student; children: ReactNode; className?: string; home?: boolean;
  navigation?: ReactNode; tools?: ReactNode; onRest?: () => void; prefetchHome?: boolean;
}) {
  const router = useRouter();
  const { returnHome, busy } = useSchoolbagMotion();
  const [locking, setLocking] = useState(false);
  const [error, setError] = useState("");
  function goHome(event: React.MouseEvent<HTMLAnchorElement>) {
    if (home || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault(); if (!busy) returnHome();
  }
  async function rest() {
    if (locking) return;
    onRest?.();
    setLocking(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      router.replace("/unlock"); router.refresh();
    } catch { setError("暂时无法锁定，请再试一次"); setLocking(false); }
  }
  const deskLabel = student?.displayName?.trim() ? `${student.displayName.trim()}的书桌` : "学习书桌";

  return <div className={`schoolbag-shell ${className}`}>
    <header className="schoolbag-header">
      <div className="schoolbag-header-start">
        <Link className="schoolbag-brand" href="/learning" prefetch={prefetchHome} aria-label="暖瞳学习首页" aria-current={home ? "page" : undefined} onClick={goHome}>
          <span className="schoolbag-brand-mark">
            <Image src="/images/brand/nuantong-logo-mark.png" alt="" width={40} height={40} aria-hidden="true" />
          </span>
          <strong>
            <span>暖瞳</span>
            {home && <em className="schoolbag-desk-owner">· {deskLabel}</em>}
          </strong>
        </Link>
        {navigation && <nav className="schoolbag-context-nav" aria-label="学生导航">{navigation}</nav>}
      </div>
      <div className="schoolbag-account">{tools}
        <Button type="button" size="compact" variant="quiet" className="schoolbag-rest" onClick={() => void rest()} disabled={locking} aria-label={locking ? "正在锁定" : "休息一下"}>{locking ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Pause aria-hidden="true" />}<span>休息一下</span></Button>
      </div>
    </header>
    {error && <p className="schoolbag-lock-error" role="alert">{error}</p>}
    <main id="main-content" className="schoolbag-main">{children}</main>
  </div>;
}
