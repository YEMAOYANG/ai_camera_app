(function(){// Pure game rules. Lesson identities, quantities and scene choices come from data.
function regroup(left, right, base = 10) {
  if (![left, right, base].every(Number.isInteger) || left < 0 || right < 0 || base < 2) {
    throw new Error('Counts must be non-negative integers and the base at least two.');
  }
  const needed = base - left;
  if (needed < 0 || right < needed) throw new Error('These groups cannot fill one frame.');
  return { left, right, needed, remainder: right - needed, base, total: left + right };
}

function deliveryResult(groups, cargo) {
  if (!Number.isInteger(cargo) || cargo < 0 || cargo > groups.right) throw new Error('Invalid cargo');
  return { accepted: cargo === groups.needed, frame: groups.left + cargo,
    loose: groups.right - cargo, total: groups.total };
}

function launchVelocity(distance, flightSeconds) {
  if (!(distance > 0 && flightSeconds > 0)) throw new Error('Positive distance and time required');
  return distance / flightSeconds;
}

function makeProgress(levels) {
  if (!Array.isArray(levels) || levels.length < 1) throw new Error('At least one level is required');
  return { level: 0, mode: 'ready', completed: [], attempts: 0, paused: false, demo: false };
}

function awardLevel(progress, { demo = false, mistakes = 0 } = {}) {
  if (demo || progress.demo || progress.completed.some(row => row.level === progress.level)) return false;
  progress.completed.push({ level: progress.level, stars: Math.max(1, 3 - mistakes), mistakes });
  return true;
}

function answerQuestion(question, choice, previous = null) {
  if (!question.options.some(option => option.id === choice)) throw new Error('Unknown option');
  if (previous?.correct) return previous;
  const attempts = (previous?.attempts ?? 0) + 1;
  return { choice, correct: choice === question.answer, attempts,
    // A first miss never exposes the correct choice or explanation.
    feedback: choice === question.answer ? question.analysis :
      (attempts === 1 ? question.retry : question.hint),
    firstTryCorrect: attempts === 1 && choice === question.answer };
}

function publicEvidence(progress, quiz, { demo = false } = {}) {
  if (demo) return null;
  return { kind: 'local-preview', games: progress.map(game => ({ id: game.id,
    completed: game.completed.map(row => ({ ...row })) })),
  quiz: Object.entries(quiz).map(([id, value]) => ({ id, correct: value.correct,
    attempts: value.attempts, firstTryCorrect: value.firstTryCorrect })),
  oralExplanation: '待观察', realWorldPractice: '待观察' };
}

window.MiraMath={regroup,deliveryResult,launchVelocity,makeProgress,awardLevel,answerQuestion,publicEvidence};})();
/* Phaser owns sprites, collisions, motion and tweening. K owns the classroom
 * lifecycle, first-action demonstration receipt, recorded cues and G6 results.
 * All lesson quantities, titles, assets and recorded cues arrive in spec. */
(function (W) {
  'use strict';
  // These helpers describe this page's DOM controls, not the game's hit rules.
  const controlGeometry = Object.freeze({
    inkBounds(image, frame) {
      if (!image || !image.visible || !image.active) return null;
      const [width, height, left, top, right, bottom] = frame;
      const l = image.flipX ? width - right : left;
      const r = image.flipX ? width - left : right;
      return { x: image.x - image.displayWidth / 2 + l / width * image.displayWidth,
        y: image.y - image.displayHeight / 2 + top / height * image.displayHeight,
        w: (r - l) / width * image.displayWidth, h: (bottom - top) / height * image.displayHeight };
    },
    guardRect(control, body, part) {
      if (!control || !part || !(control.w > 0 && control.h > 0)) return null;
      // One visible part at a time: unioning the high count label with the
      // low boat would invent a solid corner of empty water beside a button.
      const w = control.w + part.w - body.w, h = control.h + part.h - body.h;
      if (!(w > 0 && h > 0)) return null;
      return { x: control.x - (part.x + part.w - body.x - body.w),
        y: control.y - (part.y + part.h - body.y - body.h), w, h };
    },
    syncGuard(guard, rect) {
      guard.object.body.enable = !!rect;
      guard.collider.active = !!rect;
      if (!rect) { guard.bounds = null; return; }
      if (guard.bounds && ['x', 'y', 'w', 'h'].every(k => guard.bounds[k] === rect[k])) return;
      guard.object.setPosition(rect.x + rect.w / 2, rect.y + rect.h / 2).setDisplaySize(rect.w, rect.h);
      guard.object.body.updateFromGameObject();
      guard.bounds = { ...rect };
    }
  });
  W.MiraPhaser = function (spec) {
    const P = W.Phaser, K = W.K;
    if (!P || !K || !Array.isArray(spec.levels) || !spec.levels.length) throw new Error('Invalid Phaser classroom');
    let scene, engine, g, queuedLevel = 0, lastPointer = false, lastAuto = -10;
    const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const palette = { ink: '#21483b', paper: '#fff8e9', orange: '#ce612f', gold: '#f0bd55' };
    const textStyle = size => ({ fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif', fontSize: size,
      fontStyle: 'bold', color: palette.ink, stroke: palette.paper, strokeThickness: 6 });

    class World extends P.Scene {
      constructor() { super('MiraLessonGame'); }
      preload() {
        for (const [key, url] of Object.entries(spec.assets)) this.load.image(key, url);
        this.load.on('loaderror', file => K.errs.push('Phaser asset: ' + file.key));
      }
      create() {
        scene = this;
        this.add.image(640, 360, 'background').setDisplaySize(1280, 720);
        this.layer = this.add.container();
        this.paint = this.add.graphics();
        this.countLayer = this.add.container();
        this.bodyObjects = [];
        this.physics.world.setBounds(28, 128, 1224, 542);
        this.reset(queuedLevel);
      }
      label(x, y, value, size = 44) {
        const object = this.add.text(x, y, String(value), textStyle(size)).setOrigin(.5);
        this.layer.add(object); return object;
      }
      picture(x, y, key, width, height = width) {
        const object = this.add.image(x, y, key).setDisplaySize(width, height);
        this.layer.add(object); return object;
      }
      clearLevel() {
        for (const object of this.bodyObjects) object.destroy();
        this.bodyObjects = [];
        this.controlGuards = null;
        this.physics.world.colliders.destroy();
        this.layer.removeAll(true); this.countLayer.removeAll(true); this.paint.clear();
        this.recentResult = null; this.landed = false; this.shot = false; this.finished = false;
      }
      reset(index) {
        this.clearLevel();
        this.cfg = (g?.autoLoop ? spec.demonstration : spec.levels[index]) || spec.levels[index];
        this.groups = W.MiraMath.regroup(this.cfg.left, this.cfg.right, this.cfg.base || 10);
        this.label(640, 124, `${this.cfg.left} + ${this.cfg.right} = ?`, 64);
        if (spec.mode === 'ferry') this.makeFerry(); else this.makeArc();
        this.publish();
      }
      publish() {
        if (!g) return;
        const guards = [...(this.controlGuards?.values() || [])].flat();
        g.data = { engine: 'Phaser ' + P.VERSION, mode: spec.mode,
          left: this.groups.left, right: this.groups.right, needed: this.groups.needed,
          remainder: this.groups.remainder, sum: this.groups.total,
          total: g.score?.total || 0, progress: g.stars.length,
          cargo: this.cargo?.length || 0, phase: this.phase || 0,
          position: this.actor ? { x: this.actor.x, y: this.actor.y } : null,
          supplied: this.tokens?.filter(token => token.active).map(token => ({ x: token.x, y: token.y })) || [],
          dock: { x: 945, y: 560 }, origin: this.origin,
          aim: this.aim, inFlight: !!this.shot, result: this.recentResult,
          canvasReady: true,
          // The stock observer reads data.w. Publish facts from the live scene;
          // none of the game rules read or restore this detached snapshot.
          w: { positionX: this.actor?.x ?? null, positionY: this.actor?.y ?? null,
            cargo: this.cargo?.length || 0, supplied: this.tokens?.filter(token => token.active).length || 0,
            needed: this.groups.needed, frame: this.recentResult?.frame ?? this.groups.left,
            phase: this.phase || 0, aim: this.aim ?? null, inFlight: !!this.shot,
            lastLanding: this.recentResult?.landed ?? null,
            bodyWidth: this.actor?.body?.width ?? null, bodyHeight: this.actor?.body?.height ?? null,
            uiGuardBodies: guards.length,
            uiActiveGuards: guards.filter(guard => guard.object.body.enable && guard.collider.active).length } };
      }
      frameSlots(count, orange = 0) {
        this.countLayer.removeAll(true);
        const box = this.add.graphics(); this.countLayer.add(box);
        box.fillStyle(0xfff8e9, .96).fillRoundedRect(684, 224, 540, 242, 28);
        box.lineStyle(4, 0x466e57, .9).strokeRoundedRect(684, 224, 540, 242, 28);
        for (let i = 0; i < this.groups.base; i++) {
          const x = 744 + i % 5 * 103, y = 285 + Math.floor(i / 5) * 112;
          box.lineStyle(2, 0x73937a, .7).strokeRoundedRect(x - 47, y - 47, 94, 94, 14);
          if (i < count) {
            const image = this.add.image(x, y - 4, 'rabbit').setDisplaySize(73, 90);
            if (i >= count - orange) image.setTint(0xffd59c);
            this.countLayer.add(image);
          }
        }
      }
      makeFerry() {
        this.cargo = []; this.tokens = [];
        this.frameSlots(this.groups.left);
        this.destinationCount = this.label(942, 192, this.groups.left, 46);
        this.supplyCount = this.label(274, 196, this.groups.right, 46);
        this.label(930, 503, spec.dockLabel, 32);
        for (let i = 0; i < this.groups.right; i++) {
          const token = this.picture(168 + i % 4 * 104, 280 + Math.floor(i / 4) * 114, 'rabbit', 76, 92);
          token.setData('index', i); this.tokens.push(token);
        }
        this.actor = this.add.rectangle(850, 574, 88, 54, 0xffffff, 0);
        this.physics.add.existing(this.actor);
        this.actor.body.setCollideWorldBounds(true).setDrag(1100, 1100).setMaxVelocity(420);
        this.bodyObjects.push(this.actor);
        this.visual = this.picture(this.actor.x, this.actor.y, 'boat', 178, 123);
        this.cargoLabel = this.label(this.actor.x + 100, this.actor.y - 55, '', 44).setVisible(false);
        this.cargoSprites = [];
        // Reuse each button's visible-part bodies; resize leaves no old bank.
        this.controlGuards = new Map();
        this.positionFerryArt();
        this.syncControlGuards();
        const obstacleCount = this.cfg.obstacles || 0;
        for (let i = 0; i < obstacleCount; i++) {
          const x = 625 + i * 105, y = 315 + i % 2 * 90;
          this.picture(x, y, 'buoy', 70, 82);
          const obstacle = this.add.circle(x, y, 25, 0xffffff, 0);
          this.physics.add.existing(obstacle, true); this.bodyObjects.push(obstacle);
          this.physics.add.collider(this.actor, obstacle);
        }
      }
      positionFerryArt() {
        this.visual.setPosition(this.actor.x, this.actor.y - 13);
        this.cargoSprites.forEach((image, i) => image.setPosition(
          this.actor.x + (i % 2 ? 30 : -30), this.actor.y - 44 - Math.floor(i / 2) * 55));
        this.cargoLabel.setPosition(this.actor.x + 100, this.actor.y - 55);
      }
      syncControlGuards() {
        if (!this.controlGuards || !this.actor?.body) return;
        const body = { x: this.actor.x - this.actor.body.halfWidth,
          y: this.actor.y - this.actor.body.halfHeight, w: this.actor.body.width, h: this.actor.body.height };
        // Alpha bounds are from the unchanged, SHA-bound lesson sprites.
        const artwork = [controlGeometry.inkBounds(this.visual, [240, 240, 11, 15, 240, 229]),
          ...this.cargoSprites.map(image => controlGeometry.inkBounds(image, [160, 175, 21, 1, 136, 169]))].filter(Boolean);
        if (this.cargoLabel.visible) {
          const r = this.cargoLabel.getBounds(); artwork.push({ x: r.x, y: r.y, w: r.width, h: r.height });
        }
        const buttons = new Set(document.querySelectorAll('.phaser-controls button,[data-phaser-action],.g-replay-cue'));
        for (const element of buttons) {
          let guards = this.controlGuards.get(element);
          if (!guards) { guards = []; this.controlGuards.set(element, guards); }
          while (guards.length < artwork.length) {
            const object = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0);
            this.physics.add.existing(object, true); this.bodyObjects.push(object);
            guards.push({ object, collider: this.physics.add.collider(this.actor, object), bounds: null });
          }
          const visible = !element.hidden && element.isConnected && element.getClientRects().length > 0 &&
            (!element.checkVisibility || element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
          const rect = visible ? K.pos(element) : null;
          guards.forEach((guard, i) => controlGeometry.syncGuard(guard, controlGeometry.guardRect(rect, body, artwork[i])));
        }
        for (const [element, guards] of this.controlGuards) {
          if (!buttons.has(element)) guards.forEach(guard => controlGeometry.syncGuard(guard, null));
        }
      }
      drive(input) {
        if (this.finished) return;
        const previousCargoCount = this.cargo.length;
        const body = this.actor.body, speed = this.cfg.speed || 380;
        let vx = ((input.keys.right ? 1 : 0) - (input.keys.left ? 1 : 0)) * speed;
        let vy = ((input.keys.down ? 1 : 0) - (input.keys.up ? 1 : 0)) * speed;
        if (input.pointer.down && !vx && !vy) {
          const dx = input.pointer.x - this.actor.x, dy = input.pointer.y - this.actor.y, len = Math.hypot(dx, dy);
          if (len > 10) { vx = dx / len * speed; vy = dy / len * speed; }
        }
        body.setVelocity(vx, vy);
        this.visual.setPosition(this.actor.x, this.actor.y - 13);
        if (vx) this.visual.setFlipX(vx < 0);
        for (const token of this.tokens) {
          if (token.active && distance(token, this.actor) < 43 && this.cargo.length < this.groups.right) {
            token.setVisible(false).setActive(false); this.cargo.push(token);
            this.cargoSprites.push(this.picture(this.actor.x, this.actor.y - 60, 'rabbit', 60, 74));
            K.sfx.pick();
          }
        }
        this.cargoLabel.setText(this.cargo.length).setVisible(this.cargo.length > 0);
        this.positionFerryArt();
        this.supplyCount.setText(this.tokens.filter(token => token.active).length);
        if (distance(this.actor, { x: 945, y: 560 }) < 75 && this.cargo.length && !this.dockLock) {
          this.dockLock = true;
          const result = W.MiraMath.deliveryResult(this.groups, this.cargo.length);
          if (result.accepted) {
            this.finished = true; body.setVelocity(0);
            this.frameSlots(result.frame, this.cargo.length);
            this.destinationCount.setText(result.frame);
            this.supplyCount.setText(result.loose);
            const loose = this.tokens.filter(token => token.active);
            loose.forEach((token, i) => token.setPosition(274 + (i - (loose.length - 1) / 2) * 105, 310));
            // Settle inside the accepted dock zone, clear of the ten-frame.
            this.actor.body.reset(945, 574);
            this.recentResult = { frame: result.frame, remaining: result.loose, total: result.total };
            this.label(640, 680, `${result.frame} + ${result.loose} = ${result.total}`, 58);
            this.cargoSprites.forEach(image => image.destroy()); this.cargoSprites = [];
            this.cargo = [];
            this.cargoLabel.setVisible(false);
            this.complete();
          } else {
            g.miss('capacity'); K.sfx.no();
            g.say(g.levelMisses === 1 ? spec.firstMiss : spec.secondMiss, 'no', 3);
          }
        }
        if (distance(this.actor, { x: 945, y: 560 }) > 130) this.dockLock = false;
        if (input.action && this.actor.x < 560 && this.cargo.length) {
          for (const token of this.cargo) token.setVisible(true).setActive(true);
          this.cargo = []; this.cargoSprites.forEach(image => image.destroy()); this.cargoSprites = [];
          this.cargoLabel.setVisible(false); this.supplyCount.setText(this.groups.right);
          this.actor.body.reset(610, 380);
          K.sfx.drop();
        }
        if (previousCargoCount !== this.cargo.length) { this.positionFerryArt(); this.syncControlGuards(); }
      }
      axisX(value) { return 112 + (value - 4) * 76; }
      makeArc() {
        this.phase = 0; this.origin = this.groups.left; this.aim = this.origin + 1;
        this.pads = [];
        const water = this.add.graphics(); this.layer.add(water);
        water.fillStyle(0xfff8e9, .9).fillRoundedRect(38, 510, 1204, 105, 24);
        for (let value = 4; value <= 18; value++) {
          const x = this.axisX(value), color = value === this.groups.base ? 0xd5723f : 0x496f59;
          const pad = this.add.rectangle(x, 536, 66, 22, color);
          this.physics.add.existing(pad, true); this.bodyObjects.push(pad); pad.setData('value', value); this.pads.push(pad);
          this.label(x, 583, value, 42);
        }
        this.actor = this.add.rectangle(this.axisX(this.origin), 460, 40, 24, 0xffffff, 0);
        this.physics.add.existing(this.actor);
        this.actor.body.setAllowGravity(false); this.bodyObjects.push(this.actor);
        this.visual = this.picture(this.actor.x, this.actor.y - 6, 'glider', 116, 70);
        for (const pad of this.pads) this.physics.add.collider(this.actor, pad, () => this.land(pad.getData('value')));
        this.aimDot = this.add.circle(this.axisX(this.aim), 490, 12, 0xe69b3f); this.layer.add(this.aimDot);
        this.phaseLabel = this.label(640, 206, spec.firstPhase, 37);
      }
      fire() {
        if (this.shot || this.finished) return;
        const gravity = 650, vy = 350, landingY = 513, startY = 460;
        const time = (vy + Math.sqrt(vy * vy + 2 * gravity * (landingY - startY))) / gravity;
        this.actor.setPosition(this.axisX(this.origin), startY);
        this.actor.body.reset(this.actor.x, startY);
        this.actor.body.setAllowGravity(true).setGravityY(gravity);
        this.actor.body.setVelocity((this.axisX(this.aim) - this.actor.x) / time, -vy);
        this.shot = true; this.landed = false; this.aimDot.setVisible(false); K.sfx.pick();
      }
      land(value) {
        if (!this.shot || this.landed || this.actor.body.velocity.y < -1) return;
        this.landed = true; this.shot = false;
        this.actor.body.setVelocity(0).setAllowGravity(false);
        const expected = this.phase === 0 ? this.groups.base : this.groups.total;
        if (value === expected) {
          this.recentResult = { origin: this.origin, landed: value, distance: value - this.origin };
          this.label(this.axisX(value), 425, '+' + (value - this.origin), 48);
          K.sfx.ok();
          if (this.phase === 0) {
            this.phase = 1; this.origin = this.groups.base; this.aim = this.origin + 1;
            this.phaseLabel.setText(spec.secondPhase); this.publish();
            if (g.autoLoop) { this.finished = true; this.complete(); }
            else g.after(.55, () => this.readyShot());
          } else {
            this.finished = true; this.label(640, 664, `${this.groups.base} + ${this.groups.remainder} = ${value}`, 54); this.complete();
          }
        } else {
          g.miss('landing'); K.sfx.no();
          g.say(g.levelMisses === 1 ? spec.firstMiss : spec.secondMiss, 'no', 3);
          g.after(.85, () => this.readyShot());
        }
      }
      readyShot() {
        if (this.finished) return;
        this.actor.body.reset(this.axisX(this.origin), 460);
        this.actor.body.setVelocity(0).setAllowGravity(false);
        this.aimDot.setVisible(true); this.landed = false;
      }
      aimInput(input) {
        if (this.shot || this.finished || this.landed) return;
        if (input.pointer.down) this.aim = clamp(Math.round((input.pointer.x - 112) / 76) + 4, this.origin + 1, 18);
        if (input.adjust) this.aim = clamp(this.aim + input.adjust, this.origin + 1, 18);
        this.aimDot.setPosition(this.axisX(this.aim), 491);
        if (input.action || (lastPointer && !input.pointer.down && input.pointer.active)) this.fire();
      }
      complete() {
        this.publish();
        // The core acknowledgement is issued only after Phaser rendered the result.
        engine.events.once('postrender', () => {
          if (!g || g.state !== 'play') return;
          if (!g.demoAction()) { g.awardPoint(); g.win(); }
        });
      }
      update() {
        if (this.visual && this.actor) {
          if (spec.mode === 'ferry') this.positionFerryArt();
          else this.visual.setPosition(this.actor.x, this.actor.y - 6);
        }
        this.syncControlGuards();
        this.publish();
        if (this.shot && this.actor.y > 700) {
          this.shot = false; g.miss('landing'); this.readyShot();
        }
      }
    }

    const canvas = document.createElement('canvas'); canvas.style.display = 'none';
    engine = new P.Game({ type: P.CANVAS, canvas, width: 1280, height: 720,
      banner: false, transparent: true, audio: { noAudio: true },
      loader: { imageLoadType: 'HTMLImageElement' },
      input: { keyboard: false, mouse: false, touch: false, gamepad: false },
      physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 }, fps: 60, fixedStep: true } },
      scene: World, fps: { target: 60, forceSetTimeOut: false }, autoFocus: false });

    let adjust = 0, action = false;
    const gameOptions = {
      levels: spec.levels.length, demoOnce: true, score: true, narration: spec.narration,
      doneTitle: spec.doneTitle, doneText: spec.doneText, finishMark: '<img src="' + spec.assets.sticker + '" alt="" style="width:140px;height:140px;object-fit:contain">',
      winPause: .8, bannerTime: .7,
      reset(current, index) {
        g = current; queuedLevel = index; lastPointer = false; lastAuto = -10;
        action = false; adjust = 0; g.keys = {};
        g.pointer = { x: 640, y: 360, down: false, active: false };
        if (scene) scene.reset(index);
      },
      update(current) {
        if (!scene || !current.data.canvasReady || current.inputBlocked()) return;
        const input = { keys: current.keys, pointer: current.pointer,
          action: action || current.taps.some(tap => tap.key), adjust };
        action = false; adjust = 0;
        if (spec.mode === 'ferry') scene.drive(input); else scene.aimInput(input);
        lastPointer = current.pointer.down;
      },
      autopilot(current) {
        if (!scene || !current.data.canvasReady || current.inputBlocked() || scene.finished) return;
        if (spec.mode === 'ferry') {
          let point;
          if (scene.cargo.length < scene.groups.needed) {
            if (scene.actor.x > 560 && scene.actor.y > 210) point = { x: scene.actor.x, y: 180 };
            else if (scene.actor.x > 560) point = { x: 500, y: 180 };
            else point = scene.tokens.find(token => token.active);
          }
          else if (scene.actor.x < 830 && scene.actor.y > 210) point = { x: scene.actor.x, y: 180 };
          else if (scene.actor.x < 830) point = { x: 850, y: 180 };
          else point = { x: 945, y: 560 };
          if (point) { current.pointer = { x: point.x, y: point.y, active: true, down: true }; }
        } else if (!scene.shot && !scene.landed && current.t - lastAuto > .65) {
          const value = scene.phase === 0 ? scene.groups.base : scene.groups.total;
          current.pointer = { x: scene.axisX(value), y: 490, active: true, down: true };
          action = true; lastAuto = current.t;
        }
      },
      draw(current, ctx) {
        if (scene) {
          const stopped = current.paused || current.state !== 'play' || current.inputBlocked();
          for (const button of document.querySelectorAll('.phaser-controls button,[data-phaser-action]')) {
            button.disabled = stopped || current.auto;
          }
          if (stopped && !scene.physics.world.isPaused) scene.physics.world.pause();
          if (!stopped && scene.physics.world.isPaused) scene.physics.world.resume();
          ctx.drawImage(canvas, 0, 0, 1280, 720);
        }
      }
    };
    g = K.game(gameOptions);
    g.follow('#phaser-goal', () => ({ x:380, y:76, w:520, h:100 }));
    g.follow('#phaser-origin', () => spec.mode === 'arc' && scene
      ? { x:scene.axisX(scene.groups.left)-90, y:410, w:180, h:210 }
      : { x:90, y:220, w:460, h:230 });
    g.follow('#phaser-target', () => spec.mode === 'arc' && scene
      ? { x:scene.axisX(scene.groups.base)-80, y:440, w:160, h:180 }
      : { x:676, y:216, w:556, h:260 });
    document.documentElement.dataset.phaserMode = spec.mode;
    for (const button of document.querySelectorAll('[data-phaser-direction]')) {
      const name = button.dataset.phaserDirection;
      const release = () => { g.keys[name] = false; };
      button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture(e.pointerId); g.keys[name] = true; });
      button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
    }
    document.querySelector('[data-phaser-action]')?.addEventListener('click', () => { action = true; });
    for (const button of document.querySelectorAll('[data-phaser-adjust]')) button.addEventListener('click', () => { adjust = Number(button.dataset.phaserAdjust); });
    const releaseInput = () => { g.keys = {}; g.pointer.down = false; lastPointer = false; action = false; };
    W.addEventListener('blur', releaseInput); document.addEventListener('visibilitychange', releaseInput);
    W.addEventListener('pagehide', () => { engine.destroy(true); });
    K.ready({ title: spec.title, sub: spec.introduction });
    W.MiraPhaser.current = { setState: state => K.onState(state), status: () => K.game.status(),
      destroy: () => engine.destroy(true), engineVersion: P.VERSION };
    return W.MiraPhaser.current;
  };
  W.MiraPhaser.controlGeometry = controlGeometry;
})(window);

MiraPhaser({"mode": "arc", "title": "数轴送信员", "introduction": "先看老师做一次，再轮到你。", "demonstration": {"left": 7, "right": 5, "speed": 380, "obstacles": 0}, "levels": [{"left": 7, "right": 6, "speed": 380, "obstacles": 0}, {"left": 8, "right": 5, "speed": 380, "obstacles": 1}, {"left": 6, "right": 7, "speed": 380, "obstacles": 2}], "assets": {"background": "__IMG:background__", "rabbit": "__IMG:rabbit__", "boat": "__IMG:boat__", "glider": "__IMG:glider__", "buoy": "__IMG:buoy__", "sticker": "__IMG:star__"}, "narration": [{"goal": "glider-goal-1", "hint": "glider-hint", "hint2": "glider-help", "praise": "glider-praise"}, {"goal": "glider-goal-2", "hint": "glider-hint", "hint2": "glider-help", "praise": "glider-praise"}, {"goal": "glider-goal-3", "hint": "glider-hint", "hint2": "glider-help", "praise": "glider-praise"}], "dockLabel": "凑成十", "doneTitle": "小兔子顺利到家", "doneText": "两种办法，都把小兔算清楚了。", "firstMiss": "再看看空格或落点，想好再试。", "secondMiss": "先凑成十，再处理剩下的。", "firstPhase": "先找到十的落点", "secondPhase": "再走剩下的格数"});