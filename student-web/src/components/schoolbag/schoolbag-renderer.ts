import gsap from "gsap";
import { MOTION_DURATION, clamp, mix, phase, type BagAction, type BagPose, type SchoolSubject } from "./motion-timeline";

export type SchoolbagRenderer = {
  setPose(pose: BagPose, zoom?: number): void;
  hover(subject: SchoolSubject | null): void;
  frame(action: BagAction, elapsed: number, subject?: SchoolSubject): void;
  pick(clientX: number, clientY: number): SchoolSubject | null;
  dispose(): void;
};

type BookSlot = {
  subject: SchoolSubject;
  /** Offset relative to bag width/height center */
  rx: number;
  ry: number;
  /** Resting rotation in radians */
  angle: number;
  /** Width relative to open-bag width */
  widthRatio: number;
  /** Draw order inside pocket (0 = backmost, 3 = frontmost) */
  order: number;
  /** Stagger onset during pack cinema */
  packStart: number;
};

const BOOK_SLOTS: readonly BookSlot[] = [
  // Open-bag mouth spans x ∈ [-0.35*ow, +0.43*ow] (true pocket center ≈ +0.04*ow).
  // Two-tier fan keeps every book strictly inside the pocket walls while keeping all 4 titles unobstructed.
  { subject: "english", rx: 0.06, ry: -0.35, angle: 0.02, widthRatio: 0.285, order: 0, packStart: 0.54 },
  { subject: "chinese", rx: -0.17, ry: -0.30, angle: -0.09, widthRatio: 0.285, order: 1, packStart: 0.60 },
  { subject: "science", rx: 0.24, ry: -0.19, angle: 0.11, widthRatio: 0.28, order: 2, packStart: 0.66 },
  { subject: "math", rx: -0.05, ry: -0.14, angle: -0.04, widthRatio: 0.285, order: 3, packStart: 0.72 },
] as const;

const SPRITE_URLS = {
  closed: "/images/studio/bag-closed.png",
  openBack: "/images/studio/bag-open-back.png",
  openFront: "/images/studio/bag-open-front.png",
  chinese: "/images/studio/book-chinese.png",
  math: "/images/studio/book-math.png",
  english: "/images/studio/book-english.png",
  science: "/images/studio/book-science.png",
} as const;

type SpriteKey = keyof typeof SPRITE_URLS;
type Sprites = Record<SpriteKey, HTMLImageElement>;

type BookTweenState = {
  lift: number;
  partTilt: number;
  glow: number;
  scale: number;
};

type BagTweenState = {
  lean: number;
  squashX: number;
  squashY: number;
  shiftY: number;
};

type BookHitBox = {
  subject: SchoolSubject;
  cx: number;
  cy: number;
  w: number;
  h: number;
  angle: number;
};

type DustMote = {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
};

function loadSprite(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load studio sprite: ${src}`));
    img.src = src;
  });
}

function easeOutBack(t: number, overshoot = 1.65): number {
  const c = clamp(t);
  const s = c - 1;
  return 1 + (overshoot + 1) * s * s * s + overshoot * s * s;
}

function createMotes(count: number): DustMote[] {
  return Array.from({ length: count }, (_, i) => ({
    x: 0.14 + ((i * 37) % 72) / 100,
    y: 0.12 + ((i * 53) % 74) / 100,
    r: 1.5 + (i % 3) * 1.1,
    speed: 0.018 + (i % 5) * 0.006,
    drift: 0.012 + (i % 4) * 0.005,
    phase: i * 1.17,
    alpha: 0.22 + (i % 4) * 0.12,
  }));
}

/**
 * Nano 2.5D Layered Canvas + GSAP Schoolbag Engine.
 * Renders the Nano-generated honey-mustard woven canvas schoolbag (closed &
 * layered open pocket) and 4 stitched-linen hardcover textbooks with GSAP
 * spring physics, sunlit dust motes, clasp sparkle bursts, book pull-out,
 * and 3D storybook page-open cinema transitions.
 */
export async function createSchoolbagRenderer(
  canvas: HTMLCanvasElement,
  onLost: () => void,
): Promise<SchoolbagRenderer> {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D Canvas unavailable");

  const entries = await Promise.all(
    (Object.entries(SPRITE_URLS) as [SpriteKey, string][]).map(async ([key, url]) => [key, await loadSprite(url)] as const),
  );
  const sprites = Object.fromEntries(entries) as Sprites;

  let disposed = false;
  let pose: BagPose = "closed";
  let poseZoom = 1;
  let hovered: SchoolSubject | null = null;
  let cinema: { action: BagAction; elapsed: number; subject?: SchoolSubject } | null = null;
  let rafId = 0;
  let hitBoxes: BookHitBox[] = [];
  const startTime = performance.now();
  const motes = createMotes(16);

  const bookStates: Record<SchoolSubject, BookTweenState> = {
    chinese: { lift: 0, partTilt: 0, glow: 0, scale: 1 },
    math: { lift: 0, partTilt: 0, glow: 0, scale: 1 },
    english: { lift: 0, partTilt: 0, glow: 0, scale: 1 },
    science: { lift: 0, partTilt: 0, glow: 0, scale: 1 },
  };
  const bagState: BagTweenState = { lean: 0, squashX: 1, squashY: 1, shiftY: 0 };

  function syncSize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    return { w, h, dpr };
  }

  function drawContactShadow(cx: number, bottomY: number, radiusX: number, opacity = 0.24) {
    if (!ctx || opacity <= 0.005) return;
    ctx.save();
    ctx.translate(cx, bottomY);
    ctx.scale(1, 0.16);
    const grad = ctx.createRadialGradient(0, 0, radiusX * 0.12, 0, 0, radiusX);
    grad.addColorStop(0, `rgba(92, 62, 24, ${opacity})`);
    grad.addColorStop(0.62, `rgba(116, 80, 34, ${opacity * 0.48})`);
    grad.addColorStop(1, "rgba(116, 80, 34, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radiusX, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawMotes(w: number, h: number, seconds: number, intensity = 1) {
    if (!ctx || intensity <= 0.01) return;
    ctx.save();
    for (const mote of motes) {
      const yNorm = ((mote.y - seconds * mote.speed) % 1 + 1) % 1;
      const xNorm = mote.x + Math.sin(seconds * 0.7 + mote.phase) * mote.drift;
      const pulse = 0.55 + 0.45 * Math.sin(seconds * 1.9 + mote.phase);
      const a = mote.alpha * pulse * intensity * Math.sin(yNorm * Math.PI);
      if (a <= 0.01) continue;
      const x = xNorm * w;
      const y = yNorm * h * 0.86;
      const g = ctx.createRadialGradient(x, y, 0, x, y, mote.r * 2.6);
      g.addColorStop(0, `rgba(255, 244, 198, ${a})`);
      g.addColorStop(0.5, `rgba(246, 200, 86, ${a * 0.55})`);
      g.addColorStop(1, "rgba(246, 200, 86, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, mote.r * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSparkBurst(cx: number, cy: number, radius: number, progress: number) {
    if (!ctx || progress <= 0 || progress >= 1) return;
    const fade = Math.sin(progress * Math.PI);
    ctx.save();
    // Soft golden radial glow
    const glowR = radius * (0.35 + progress * 1.15);
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
    glow.addColorStop(0, `rgba(255, 244, 196, ${0.65 * fade})`);
    glow.addColorStop(0.5, `rgba(244, 189, 65, ${0.32 * fade})`);
    glow.addColorStop(1, "rgba(244, 189, 65, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    ctx.fill();

    // 14 golden spark stars flying outward
    const sparks = 14;
    for (let i = 0; i < sparks; i++) {
      const ang = (i / sparks) * Math.PI * 2 + 0.18;
      const dist = radius * (0.2 + easeOutBack(progress, 0.4) * (0.65 + (i % 3) * 0.22));
      const sx = cx + Math.cos(ang) * dist;
      const sy = cy + Math.sin(ang) * dist - progress * 16;
      const sr = (3 + (i % 3) * 1.8) * (1 - progress * 0.45);
      ctx.fillStyle = i % 2 === 0 ? `rgba(255, 232, 138, ${fade})` : `rgba(244, 189, 65, ${fade * 0.9})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBook(
    img: HTMLImageElement,
    cx: number,
    cy: number,
    bookW: number,
    angle: number,
    scale: number,
    glow: number,
    unfold = 0,
    recordSubject?: SchoolSubject,
  ) {
    if (!ctx) return;
    const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
    const w = bookW * scale;
    const h = w * aspect;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Warm sunlit aura when hovered or flying out
    if (glow > 0.01) {
      ctx.save();
      ctx.shadowColor = `rgba(244, 189, 65, ${0.52 * glow})`;
      ctx.shadowBlur = 28 * glow;
      ctx.fillStyle = `rgba(255, 240, 190, ${0.14 * glow})`;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 10);
      ctx.fill();
      ctx.restore();
    }

    if (unfold > 0.01) {
      // 3D Storybook Cover-Open choreography: sunlit ivory pages emerge right, cover swings left
      const spineX = -w * 0.46;
      // Right-hand sunlit ivory open pages
      const pageW = w * 0.96 * Math.min(1, 0.35 + unfold * 0.85);
      ctx.save();
      ctx.shadowColor = "rgba(48, 34, 16, 0.22)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 10;
      const pageGrad = ctx.createLinearGradient(spineX, 0, spineX + pageW, 0);
      pageGrad.addColorStop(0, "#ede2cd");
      pageGrad.addColorStop(0.12, "#fffdf8");
      pageGrad.addColorStop(1, "#faf3e4");
      ctx.fillStyle = pageGrad;
      ctx.beginPath();
      ctx.roundRect(spineX, -h * 0.49, pageW, h * 0.98, [2, 10, 10, 2]);
      ctx.fill();
      ctx.restore();

      // Swinging front cover hinged along spineX
      const swing = clamp(unfold) * Math.PI * 0.72;
      const cos = Math.cos(swing);
      ctx.save();
      ctx.translate(spineX, 0);
      ctx.scale(Math.abs(cos) < 0.04 ? (cos >= 0 ? 0.04 : -0.04) : cos, 1);
      ctx.shadowColor = "rgba(35, 25, 12, 0.24)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      if (cos >= 0) {
        ctx.drawImage(img, 0, -h * 0.5, w, h);
      } else {
        // Inside of front cover (warm cream endpaper)
        ctx.fillStyle = "#f7eedb";
        ctx.strokeStyle = "#d9c6a3";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(0, -h * 0.5, w, h, 8);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.shadowColor = "rgba(42, 28, 12, 0.22)";
      ctx.shadowBlur = 14 + glow * 10;
      ctx.shadowOffsetY = 6 + glow * 6;
      ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
    }

    ctx.restore();

    if (recordSubject) {
      hitBoxes.push({ subject: recordSubject, cx, cy, w, h, angle });
    }
  }

  function closedBagMetrics(w: number, h: number, zoom = 1) {
    const img = sprites.closed;
    const aspect = img.naturalHeight / img.naturalWidth;
    const bw = Math.min(w * 0.80, (h * 0.86) / aspect) * zoom;
    const bh = bw * aspect;
    return { bw, bh, bagCy: h * 0.53 };
  }

  function openBagMetrics(w: number, h: number, zoom = 1) {
    const img = sprites.openBack;
    const aspect = img.naturalHeight / img.naturalWidth;
    const ow = Math.min(w * 0.82, (h * 0.72) / aspect) * zoom;
    const oh = ow * aspect;
    return { ow, oh, bagCy: h * 0.62 };
  }

  function clipPocketInterior(ow: number, oh: number) {
    if (!ctx) return;
    // Open upward with a gentle V-flare above the mouth so lifted/tilted books never
    // get notched above the rim, while strictly keeping all lower edges inside the pocket walls.
    ctx.beginPath();
    ctx.moveTo(-ow * 1.4, -oh * 2.2);
    ctx.lineTo(ow * 1.4, -oh * 2.2);
    ctx.lineTo(ow * 0.52, -oh * 0.62);
    ctx.lineTo(ow * 0.425, -oh * 0.32);
    ctx.lineTo(ow * 0.415, oh * 0.36);
    ctx.lineTo(-ow * 0.355, oh * 0.36);
    ctx.lineTo(-ow * 0.345, -oh * 0.315);
    ctx.lineTo(-ow * 0.44, -oh * 0.62);
    ctx.closePath();
    ctx.clip();
  }

  function renderNow(now: number) {
    if (disposed || !ctx) return;
    const { w, h, dpr } = syncSize();
    const seconds = (now - startTime) / 1000;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    hitBoxes = [];

    const cx = w * 0.5;
    const breathe = Math.sin(seconds * 1.75) * 2.4;

    if (cinema) {
      const { action, elapsed, subject } = cinema;
      const progress = clamp(elapsed / MOTION_DURATION[action]);

      if (action === "pack") {
        // Silky 5-Beat Cinema with exact boundary parity (closed -> open -> ready):
        // 1) Glide smoothly to center at exact closedBagMetrics (zero start jump)
        // 2) Warm brass clasp anticipation & honey-gold glow (0.24..0.44)
        // 3) Smooth cross-bloom unfurl into open pocket (0.36..0.62)
        // 4) Staggered clipped book rise with soft sparkles (0.54..0.92)
        // 5) Peaceful hold at exact openBagMetrics (zero landing jump into /learning!)
        const closedImg = sprites.closed;
        const openBack = sprites.openBack;
        const openFront = sprites.openFront;

        const closedM = closedBagMetrics(w, h, 1);
        const openM = openBagMetrics(w, h, 1);

        const anticipate = phase(progress, 0.22, 0.42);
        const claspGlow = phase(progress, 0.26, 0.64);
        const openEase = phase(progress, 0.36, 0.62);
        const settleBounce = phase(progress, 0.56, 0.80);

        const closedFade = 1 - phase(progress, 0.38, 0.58);
        const openFade = phase(progress, 0.36, 0.58);

        const anchorY = mix(closedM.bagCy, openM.bagCy, openEase);

        const closedSquashX = mix(1, 1.04, Math.sin(anticipate * Math.PI));
        const closedSquashY = mix(1, 0.945, Math.sin(anticipate * Math.PI)) * mix(1, 0.93, openEase);
        const closedLiftY = -openEase * 14;

        const openScale = mix(0.92, 1, easeOutBack(clamp((progress - 0.36) / 0.32), 0.55));
        const openShiftY = mix(10, 0, openEase) + Math.sin(settleBounce * Math.PI) * 3.2;

        const shadowY = mix(closedM.bagCy + closedM.bh * 0.47, openM.bagCy + openM.oh * 0.45, openEase);
        const shadowRx = mix(closedM.bw * 0.50 * closedSquashX, openM.ow * 0.52 * openScale, openEase);
        drawContactShadow(cx, shadowY, shadowRx, 0.28);
        drawMotes(w, h, seconds, 1.05);

        // Beat 1 & 2: Closed woven canvas bag glides to center, softly squashes, and lifts gently away
        if (closedFade > 0.01) {
          ctx.save();
          ctx.globalAlpha = closedFade;
          ctx.translate(cx, anchorY + closedLiftY + (1 - closedSquashY) * 14);
          ctx.scale(closedSquashX, closedSquashY);
          ctx.drawImage(closedImg, -closedM.bw * 0.5, -closedM.bh * 0.5, closedM.bw, closedM.bh);
          ctx.restore();
        }

        // Beat 3 & 4: Open woven canvas bag unfurls smoothly + 4 books rise from inside clipped pocket!
        if (openFade > 0.01) {
          const { ow, oh } = openM;
          ctx.save();
          ctx.globalAlpha = openFade;
          ctx.translate(cx, anchorY + openShiftY);
          ctx.scale(openScale, openScale);
          ctx.drawImage(openBack, -ow * 0.5, -oh * 0.5, ow, oh);

          ctx.save();
          clipPocketInterior(ow, oh);
          for (const slot of BOOK_SLOTS) {
            const bp = clamp((progress - slot.packStart) / 0.24);
            if (bp <= 0) continue;
            const pop = easeOutBack(bp, 0.95);
            const bx = slot.rx * ow;
            const by = mix(oh * 0.24, slot.ry * oh, pop);
            const bAngle = mix(slot.angle * 0.3, slot.angle, clamp(bp * 1.15));
            const bScale = mix(0.86, 1, clamp(bp * 1.25));
            drawBook(sprites[slot.subject], bx, by, ow * slot.widthRatio, bAngle, bScale, (1 - bp) * 0.48);
          }
          ctx.restore();

          ctx.drawImage(openFront, -ow * 0.5, -oh * 0.5, ow, oh);
          ctx.restore();
        }

        // Soft golden keyhole bloom & floating sunlit stars across the opening clasp
        drawSparkBurst(cx, anchorY - openM.oh * 0.06, openM.ow * 0.42, claspGlow);
      } else {
        // Cinema 2 ("open") & Cinema 3 ("return"): Exact start parity with ready pose -> Pull Book Out -> 3D Cover Open!
        const activeSubject: SchoolSubject = subject ?? "chinese";
        const activeSlot = BOOK_SLOTS.find(s => s.subject === activeSubject) ?? BOOK_SLOTS[0];
        const p = action === "return" ? 1 - phase(progress, 0.05, 0.98) : progress;

        const liftP = phase(p, 0.0, 0.34);
        const approachP = phase(p, 0.32, 0.66);
        const unfoldP = phase(p, 0.66, 0.94);

        const openBack = sprites.openBack;
        const openFront = sprites.openFront;
        const { ow, oh, bagCy: baseBagCy } = openBagMetrics(w, h, 1);

        const bookImg = sprites[activeSubject];
        const bookAspect = bookImg.naturalHeight / Math.max(1, bookImg.naturalWidth);
        const bookWidth = ow * activeSlot.widthRatio;
        const bookHeight = bookWidth * bookAspect;

        const recoilY = Math.sin(liftP * Math.PI) * 4;
        const bagFadeP = phase(p, 0.20, 0.62);
        const bagAlpha = 1 - bagFadeP;
        const bagDropY = bagFadeP * h * 0.18;
        const bagCy = baseBagCy + recoilY + bagDropY;
        const bagScale = mix(1, 0.88, bagFadeP);

        drawMotes(w, h, seconds, 1.05);

        const maxShowcaseScale = Math.min(1.62, Math.max(1.12, (h * 0.56) / Math.max(1, bookHeight)));
        const bookScale = mix(1, maxShowcaseScale, approachP);
        const scaledHalfH = bookHeight * bookScale * 0.5;
        const safeTopMargin = 28;

        const startX = cx + activeSlot.rx * ow;
        const startY = baseBagCy + activeSlot.ry * oh;
        const liftedY = Math.max(bookHeight * 0.54 + safeTopMargin, startY - oh * 0.20 * liftP);
        const targetCenterY = Math.max(scaledHalfH + safeTopMargin, h * 0.50);
        const bookX = mix(startX, cx, approachP);
        const bookY = Math.max(scaledHalfH + safeTopMargin, mix(liftedY, targetCenterY, approachP));
        const bookAngle = mix(activeSlot.angle, 0, approachP);
        const bookInFrontOfPocket = p > 0.26;

        if (bagAlpha > 0.01) {
          drawContactShadow(cx, bagCy + oh * 0.45 * bagScale, ow * 0.52 * bagScale, 0.26 * bagAlpha);
          ctx.save();
          ctx.globalAlpha = bagAlpha;
          ctx.translate(cx, bagCy);
          ctx.scale(bagScale, bagScale * (1 - Math.sin(liftP * Math.PI) * 0.032));
          ctx.drawImage(openBack, -ow * 0.5, -oh * 0.5, ow, oh);

          ctx.save();
          clipPocketInterior(ow, oh);
          for (const slot of BOOK_SLOTS) {
            if (slot.subject === activeSubject) {
              if (!bookInFrontOfPocket) {
                const pocketLocalY = Math.max(
                  (bookHeight * 0.54 + safeTopMargin - bagCy) / Math.max(0.2, bagScale),
                  slot.ry * oh - oh * 0.20 * liftP,
                );
                drawBook(sprites[slot.subject], slot.rx * ow, pocketLocalY, bookWidth, slot.angle * (1 - liftP * 0.45), 1 + liftP * 0.06, 0.45 + liftP * 0.55);
              }
              continue;
            }
            const part = (slot.rx < activeSlot.rx ? -1 : 1) * 0.035 * liftP;
            drawBook(sprites[slot.subject], slot.rx * ow, slot.ry * oh, ow * slot.widthRatio, slot.angle + part, 1, 0);
          }
          ctx.restore();

          ctx.drawImage(openFront, -ow * 0.5, -oh * 0.5, ow, oh);
          ctx.restore();
        }

        if (bookInFrontOfPocket) {
          drawBook(sprites[activeSubject], bookX, bookY, bookWidth, bookAngle, bookScale, 0.62 * (1 - unfoldP * 0.5), unfoldP);
        }

        if (liftP > 0.05 && liftP < 0.95) {
          drawSparkBurst(bookX, Math.max(safeTopMargin + 12, bookY - bookHeight * 0.24), bookWidth * 0.72, liftP);
        }
      }
    } else if (pose === "closed") {
      // Resting Closed Woven Canvas Schoolbag (/unlock & /pair)
      const img = sprites.closed;
      const { bw, bh, bagCy: baseCy } = closedBagMetrics(w, h, poseZoom);
      const bagCy = baseCy + breathe;

      drawContactShadow(cx, bagCy + bh * 0.47, bw * 0.50, 0.30);
      drawMotes(w, h, seconds, 0.95);

      ctx.save();
      ctx.translate(cx, bagCy);
      ctx.rotate(bagState.lean + Math.sin(seconds * 1.1) * 0.008);
      ctx.scale(bagState.squashX, bagState.squashY);
      ctx.drawImage(img, -bw * 0.5, -bh * 0.5, bw, bh);
      ctx.restore();
    } else {
      // Resting Open Woven Canvas Schoolbag + 4 Interactive Nano Hardcover Books (/learning)
      const backImg = sprites.openBack;
      const frontImg = sprites.openFront;
      const { ow, oh, bagCy: baseCy } = openBagMetrics(w, h, poseZoom);
      const bagCy = baseCy + breathe * 0.6 + bagState.shiftY;

      drawContactShadow(cx, bagCy + oh * 0.45, ow * 0.52, 0.28);
      drawMotes(w, h, seconds, 0.85);

      ctx.save();
      ctx.translate(cx, bagCy);
      ctx.rotate(bagState.lean);
      ctx.scale(bagState.squashX, bagState.squashY);

      // 1. Back layer of open woven canvas schoolbag
      ctx.drawImage(backImg, -ow * 0.5, -oh * 0.5, ow, oh);

      // 2. All 4 Nano hardcover textbooks clipped strictly inside the pocket walls!
      ctx.save();
      clipPocketInterior(ow, oh);
      for (const slot of BOOK_SLOTS) {
        const st = bookStates[slot.subject];
        const bx = slot.rx * ow;
        const by = slot.ry * oh - st.lift * oh * 0.20;
        const angle = slot.angle * (1 - st.lift * 0.55) + st.partTilt;
        drawBook(sprites[slot.subject], bx, by, ow * slot.widthRatio, angle, st.scale, st.glow);
      }
      ctx.restore();

      // 3. Front stitched mustard canvas pocket layer overlapping lower portion of books!
      ctx.drawImage(frontImg, -ow * 0.5, -oh * 0.5, ow, oh);
      ctx.restore();

      // Record hitboxes in canvas viewport coordinates for crisp direct clicking on books
      for (const slot of BOOK_SLOTS) {
        const st = bookStates[slot.subject];
        const bx = cx + slot.rx * ow;
        const by = bagCy + slot.ry * oh - st.lift * oh * 0.20;
        const bw = ow * slot.widthRatio * st.scale;
        const bh = bw * (sprites[slot.subject].naturalHeight / Math.max(1, sprites[slot.subject].naturalWidth));
        hitBoxes.push({
          subject: slot.subject,
          cx: bx,
          cy: by,
          w: bw,
          h: bh,
          angle: slot.angle * (1 - st.lift * 0.55) + st.partTilt,
        });
      }
    }

    ctx.restore();
  }

  function loop(now: number) {
    if (disposed) return;
    renderNow(now);
    rafId = requestAnimationFrame(loop);
  }
  rafId = requestAnimationFrame(loop);

  function killTweens() {
    gsap.killTweensOf(bagState);
    for (const s of Object.values(bookStates)) gsap.killTweensOf(s);
  }

  const onContextLost = () => onLost();
  canvas.addEventListener("webglcontextlost", onContextLost);

  return {
    setPose(nextPose, zoom = 1) {
      pose = nextPose;
      poseZoom = zoom;
      cinema = null;
      renderNow(performance.now());
    },

    hover(subject) {
      if (hovered === subject) return;
      hovered = subject;
      const hoveredSlot = BOOK_SLOTS.find(s => s.subject === subject);

      for (const slot of BOOK_SLOTS) {
        const st = bookStates[slot.subject];
        const isTarget = slot.subject === subject;
        const part = hoveredSlot && !isTarget ? (slot.rx < hoveredSlot.rx ? -0.055 : 0.055) : 0;
        gsap.to(st, {
          lift: isTarget ? 1 : 0,
          scale: isTarget ? 1.09 : 1,
          glow: isTarget ? 1 : 0,
          partTilt: part,
          duration: isTarget ? 0.44 : 0.34,
          ease: isTarget ? "back.out(2.0)" : "power3.out",
          overwrite: "auto",
        });
      }

      gsap.to(bagState, {
        lean: hoveredSlot ? hoveredSlot.rx * 0.12 : 0,
        squashX: hoveredSlot ? 1.018 : 1,
        squashY: hoveredSlot ? 0.985 : 1,
        duration: 0.38,
        ease: "power3.out",
        overwrite: "auto",
      });
    },

    frame(action, elapsed, subject) {
      cinema = { action, elapsed, subject };
      renderNow(performance.now());
    },

    pick(clientX, clientY) {
      if (pose !== "ready" || cinema) return null;
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      // Check front-to-back (reverse order of hitBoxes)
      for (let i = hitBoxes.length - 1; i >= 0; i--) {
        const box = hitBoxes[i];
        const dx = px - box.cx;
        const dy = py - box.cy;
        const cos = Math.cos(-box.angle);
        const sin = Math.sin(-box.angle);
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        // Only count upper/visible book portion above bag pocket rim
        if (Math.abs(lx) <= box.w * 0.5 && ly >= -box.h * 0.52 && ly <= box.h * 0.28) {
          return box.subject;
        }
      }
      return null;
    },

    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      killTweens();
      canvas.removeEventListener("webglcontextlost", onContextLost);
    },
  };
}
