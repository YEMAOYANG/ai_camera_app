import Image from "next/image";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function StudentStatusScreen({
  icon: Icon,
  title,
  message,
  eyebrow,
  role,
  busy = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  message: string;
  eyebrow?: string;
  role?: "status" | "alert";
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <main id="main-content" className="mira-ui-surface student-session-screen">
      <section
        className={`student-session-state${busy ? " is-loading" : ""}`}
        role={role}
        aria-busy={role ? busy : undefined}
      >
        <div className="student-status-topbar">
          <span className="student-status-brand" aria-hidden="true">
            <Image src="/images/brand/nuantong-logo-mark.png" alt="" width={30} height={30} />
            <span>暖瞳 · 学生学习空间</span>
          </span>
        </div>
        <div className="student-status-art" aria-hidden="true">
          <Image
            src="/images/studio/loading-scene.webp"
            alt=""
            width={1080}
            height={810}
            priority
            className="student-status-scene-img"
          />
          <span className="student-session-icon">
            <Icon size={24} strokeWidth={1.8} />
          </span>
        </div>
        <div className="student-status-body">
          {eyebrow && <p className="student-status-eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
          <p>{message}</p>
          {busy && (
            <div className="student-session-progress" aria-hidden="true">
              <i />
            </div>
          )}
          {children && <div className="student-status-actions">{children}</div>}
        </div>
      </section>
    </main>
  );
}
