"use client";

import { ArrowRight, Delete, LoaderCircle, QrCode } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useSchoolbagMotion } from "@/components/schoolbag/schoolbag-motion";
import { Button } from "@/components/ui/button";
import { PinInput } from "@/components/ui/pin-input";
import { runPinErrorShake } from "@/lib/motion/gsap-studio";

const keypadDigits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function UnlockForm() {
  const { enterLearning } = useSchoolbagMotion();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const pinInput = useRef<HTMLInputElement>(null);
  const pinBox = useRef<HTMLDivElement>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pin.length !== 4 || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/auth/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "PIN不正确，请重试");
      enterLearning();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "解锁失败，请稍后再试");
      setPin("");
      setSubmitting(false);
      runPinErrorShake(pinBox.current);
      requestAnimationFrame(() => pinInput.current?.focus());
    }
  }

  function appendDigit(digit: string) {
    if (submitting || pin.length >= 4) return;
    setPin(current => (current + digit).slice(0, 4));
    setError("");
  }

  function removeDigit() {
    if (submitting || !pin.length) return;
    setPin(current => current.slice(0, -1));
    setError("");
  }

  function clearDigits() {
    if (submitting || !pin.length) return;
    setPin("");
    setError("");
  }

  return (
    <section className="student-auth-panel student-unlock-panel" data-pin-state={submitting ? "connecting" : error ? "error" : pin.length === 4 ? "ready" : "entering"}>
      <div className="auth-panel-inner">
        <h2 className="auth-form-title">输入 4 位小钥匙，打开书包</h2>
        <p className="auth-form-description">点下面数字或用键盘输入家长设置的 4 位解锁码。</p>
        <form className="auth-pin-form" onSubmit={submit}>
          <label className="sr-only" htmlFor="student-pin">4位学习PIN</label>
          <div ref={pinBox} className="unlock-pin-box">
            <PinInput
              ref={pinInput}
              id="student-pin"
              value={pin}
              onChange={(value) => {
                setPin(value.replace(/\D/g, "").slice(0, 4));
                setError("");
              }}
              disabled={submitting}
              invalid={Boolean(error)}
              describedBy="pin-error"
            />
          </div>
          <div className="unlock-keypad" role="group" aria-label="数字小键盘">
            {keypadDigits.map(digit => (
              <button key={digit} type="button" className="unlock-key" disabled={submitting} onClick={() => appendDigit(digit)}>
                {digit}
              </button>
            ))}
            <button type="button" className="unlock-key unlock-key--clear" disabled={submitting || !pin.length} onClick={clearDigits} aria-label="清空输入">
              <span className="unlock-key-dot" aria-hidden="true" />
            </button>
            <button type="button" className="unlock-key" disabled={submitting} onClick={() => appendDigit("0")}>
              0
            </button>
            <button type="button" className="unlock-key unlock-key--backspace" disabled={submitting || !pin.length} onClick={removeDigit} aria-label="删除一位">
              <Delete size={21} aria-hidden="true" />
            </button>
          </div>
          <p id="pin-error" aria-live="polite" className="auth-field-error">{error}</p>
          <Button className="unlock-submit-btn w-full" type="submit" disabled={pin.length !== 4 || submitting}>
            {submitting ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : null}
            {submitting ? "正在打开书包…" : "打开我的书包"}
          </Button>
        </form>
        <div className="auth-pair-link-row">
          <Link href="/pair" className="auth-pair-inline-link">
            <QrCode size={17} aria-hidden="true" />
            <span>还没有配对这台设备？让家长扫码连接</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
