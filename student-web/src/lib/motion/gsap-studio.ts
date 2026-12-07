"use client";

import gsap from "gsap";

/**
 * Unified GSAP Motion Engine for WarmSight Student Web.
 * Powers every UI choreography alongside the Nano 2.5D GSAP schoolbag renderer:
 * - Respects `prefers-reduced-motion: reduce` and the student reduced-motion toggle.
 * - Uses `gsap.context()` for clean React 19 strict-mode unmount/revert safety.
 * - Guards safely in SSR and jsdom/Vitest environments.
 */
export function prefersReducedStudentMotion(): boolean {
  if (typeof window === "undefined") return true;
  try {
    if (window.localStorage.getItem("mira.schoolbag.reduced-motion") === "1") return true;
  } catch {
    // Private browsing mode: fall back to media query.
  }
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

/**
 * Orchestrated one-shot sunlit desk entrance for subject coasters and bottom tray.
 */
export function runDeskEntrance(root: HTMLElement | null): () => void {
  if (!root || prefersReducedStudentMotion()) return () => {};
  try {
    const ctx = gsap.context(() => {
      const coasters = root.querySelectorAll<HTMLElement>(".schoolbag-subject");
      const trayItems = root.querySelectorAll<HTMLElement>(".desk-tray-card");
      if (coasters.length) {
        gsap.fromTo(
          coasters,
          { opacity: 0.01, y: 18, scale: 0.95 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.52,
            stagger: { each: 0.055, from: "center" },
            ease: "back.out(1.45)",
            clearProps: "transform,opacity",
          },
        );
      }
      if (trayItems.length) {
        gsap.fromTo(
          trayItems,
          { opacity: 0.01, y: 14 },
          {
            opacity: 1,
            y: 0,
            duration: 0.44,
            delay: 0.14,
            stagger: 0.06,
            ease: "power3.out",
            clearProps: "transform,opacity",
          },
        );
      }
    }, root);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Staggered tactile reveal for picture lesson cards, unit picker tiles,
 * review cards, homework cards, and international trial cards.
 */
export function runGridStagger(root: HTMLElement | null, selector: string): () => void {
  if (!root || prefersReducedStudentMotion()) return () => {};
  try {
    const items = root.querySelectorAll<HTMLElement>(selector);
    if (!items.length) return () => {};
    const ctx = gsap.context(() => {
      gsap.fromTo(
        items,
        { opacity: 0.01, y: 14, scale: 0.965 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.42,
          stagger: 0.045,
          ease: "back.out(1.25)",
          clearProps: "transform,opacity",
        },
      );
    }, root);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Open-storybook page turn & lesson cascade when switching units in 完整目录.
 */
export function runDirectoryPageTurn(root: HTMLElement | null): () => void {
  if (!root || prefersReducedStudentMotion()) return () => {};
  try {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.fromTo(
        root,
        { opacity: 0.45, x: 14, rotateY: -3.5, transformOrigin: "left center" },
        { opacity: 1, x: 0, rotateY: 0, duration: 0.36, ease: "power3.out", clearProps: "transform,opacity" },
      );
      const hero = root.querySelector<HTMLElement>(".textbook-unit-introduction");
      if (hero) {
        tl.fromTo(
          hero,
          { opacity: 0.01, y: 12, scale: 0.98 },
          { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "power3.out", clearProps: "transform,opacity" },
          "-=0.22",
        );
      }
      const rows = root.querySelectorAll<HTMLElement>(".textbook-lesson");
      if (rows.length) {
        tl.fromTo(
          rows,
          { opacity: 0.01, y: 12, x: 8 },
          {
            opacity: 1,
            y: 0,
            x: 0,
            duration: 0.34,
            stagger: 0.04,
            ease: "power3.out",
            clearProps: "transform,opacity",
          },
          "-=0.20",
        );
      }
    }, root);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Directional 3D page-turn choreography inside the double-page storybook guide.
 */
export function runStorybookSpreadTurn(root: HTMLElement | null, direction: 1 | -1 = 1): () => void {
  if (!root || prefersReducedStudentMotion()) return () => {};
  try {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        root,
        {
          opacity: 0.3,
          x: direction * 22,
          rotateY: direction * -5,
          scale: 0.985,
          transformOrigin: direction > 0 ? "left center" : "right center",
        },
        {
          opacity: 1,
          x: 0,
          rotateY: 0,
          scale: 1,
          duration: 0.46,
          ease: "power3.out",
          clearProps: "transform,opacity",
        },
      );
    }, root);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Hand-drawn colored-pencil SVG circle / checkmark stroke draw using pure GSAP.
 */
export function runPencilCircleDraw(svgRoot: SVGSVGElement | null): () => void {
  if (!svgRoot || prefersReducedStudentMotion()) return () => {};
  try {
    const paths = svgRoot.querySelectorAll<SVGGeometryElement>("[data-pencil-draw]");
    if (!paths.length || typeof paths[0].getTotalLength !== "function") return () => {};
    const ctx = gsap.context(() => {
      paths.forEach((path, index) => {
        const length = path.getTotalLength();
        if (!Number.isFinite(length) || length <= 0) return;
        gsap.set(path, { strokeDasharray: length, strokeDashoffset: length });
        gsap.to(path, {
          strokeDashoffset: 0,
          duration: 0.46,
          delay: index * 0.09,
          ease: "power2.out",
        });
      });
    }, svgRoot);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Celebratory emerald wax-seal stamp drop + golden spark burst for correct answers.
 */
export function runWaxSealBurst(badgeRoot: HTMLElement | null): () => void {
  if (!badgeRoot || prefersReducedStudentMotion()) return () => {};
  try {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.fromTo(
        badgeRoot,
        { scale: 1.65, rotate: -16, opacity: 0 },
        { scale: 1, rotate: -4, opacity: 1, duration: 0.44, ease: "back.out(2.1)" },
      );
      const sparks = badgeRoot.querySelectorAll<HTMLElement>("[data-wax-spark]");
      if (sparks.length) {
        tl.fromTo(
          sparks,
          { scale: 0, opacity: 0 },
          {
            scale: 1.25,
            opacity: 1,
            duration: 0.24,
            stagger: 0.04,
            ease: "power2.out",
          },
          "-=0.22",
        ).to(sparks, {
          scale: 0,
          opacity: 0,
          duration: 0.28,
          stagger: 0.03,
          ease: "power2.in",
        });
      }
    }, badgeRoot);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Tactile horizontal damped spring shake when PIN verification fails.
 */
export function runPinErrorShake(element: HTMLElement | null): void {
  if (!element || prefersReducedStudentMotion()) return;
  try {
    gsap.killTweensOf(element);
    gsap
      .timeline()
      .to(element, { x: -9, duration: 0.06, ease: "power2.out" })
      .to(element, { x: 8, duration: 0.065, ease: "power2.inOut" })
      .to(element, { x: -6, duration: 0.06, ease: "power2.inOut" })
      .to(element, { x: 4, duration: 0.055, ease: "power2.inOut" })
      .to(element, { x: 0, duration: 0.06, ease: "power2.out", clearProps: "transform" });
  } catch {
    // Ignore in headless test DOMs.
  }
}

/**
 * Gentle Montessori bead cascade inside math ten-frame teaching visuals.
 */
export function runBeadStagger(svgRoot: SVGSVGElement | null): () => void {
  if (!svgRoot || prefersReducedStudentMotion()) return () => {};
  try {
    const beads = svgRoot.querySelectorAll<SVGElement>("[data-bead]");
    if (!beads.length) return () => {};
    const ctx = gsap.context(() => {
      gsap.fromTo(
        beads,
        { scale: 0.55, opacity: 0, transformOrigin: "center center" },
        {
          scale: 1,
          opacity: 1,
          duration: 0.34,
          stagger: 0.026,
          ease: "back.out(1.85)",
          clearProps: "transform,opacity",
        },
      );
    }, svgRoot);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Joyful elastic celebration pop for completed reviews, lesson summaries, and trophies.
 */
export function runCelebrationPop(root: HTMLElement | null): () => void {
  if (!root || prefersReducedStudentMotion()) return () => {};
  try {
    const ctx = gsap.context(() => {
      const hero = root.querySelector<HTMLElement>("[data-celebration-art]");
      const items = root.querySelectorAll<HTMLElement>("[data-celebration-item]");
      const tl = gsap.timeline();
      if (hero) {
        tl.fromTo(
          hero,
          { scale: 0.84, y: 16, opacity: 0 },
          { scale: 1, y: 0, opacity: 1, duration: 0.54, ease: "back.out(1.65)", clearProps: "transform,opacity" },
        );
      }
      if (items.length) {
        tl.fromTo(
          items,
          { y: 12, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.38, stagger: 0.06, ease: "power3.out", clearProps: "transform,opacity" },
          hero ? "-=0.28" : 0,
        );
      }
    }, root);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}

/**
 * Crisp sunlit stage transition for Course Detail, Lesson Player, and Classroom shells.
 */
export function runStageReveal(root: HTMLElement | null): () => void {
  if (!root || prefersReducedStudentMotion()) return () => {};
  try {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        root,
        { opacity: 0.01, y: 14, scale: 0.99 },
        { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: "power3.out", clearProps: "transform,opacity" },
      );
    }, root);
    return () => ctx.revert();
  } catch {
    return () => {};
  }
}
