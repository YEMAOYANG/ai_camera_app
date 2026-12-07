import Image from "next/image";
import Link from "next/link";

export function AuthShell({
  children,
  switchHref = "/pair",
  switchLabel = "切换配对方式",
}: {
  children: React.ReactNode;
  switchHref?: string;
  switchLabel?: string;
}) {
  return (
    <div className="schoolbag-shell schoolbag-auth">
      <header className="student-auth-header">
        <div className="schoolbag-brand student-auth-brand">
          <span className="schoolbag-brand-mark">
            <Image src="/images/brand/nuantong-logo-mark.png" alt="" width={40} height={40} aria-hidden="true" />
          </span>
          <strong>
            <span>暖瞳</span>
            <em className="schoolbag-desk-owner">· 学生学习空间</em>
          </strong>
        </div>
        <Link href={switchHref} className="auth-switch-pill">
          {switchLabel}
        </Link>
      </header>
      <main id="main-content" className="student-auth-main">{children}</main>
    </div>
  );
}
