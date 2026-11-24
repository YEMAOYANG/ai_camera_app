// Independent Leaf V5 page. Approved shutterScout/v1 owns every move and success.
const leafCameraConfig = {"levels":[{"rate":0.64,"range":110,"aperture":154,"shots":[1,0],"photoViews":{"top":"camphor-top","side":"camphor-side"}},{"rate":0.86,"range":166,"aperture":132,"shots":[0,1],"photoViews":{"top":"maize-top","side":"maize-side"}},{"rate":1.12,"range":218,"aperture":108,"shots":[1,0,1],"photoViews":{"top":"ginkgo-new-top","side":"ginkgo-new-side"}}],"voiceLead":true,"doneText":"这里留下的是模拟观察照片；实物观察还待你和成人去做。","observation":{"sceneId":"scene-keep-two-views-of-one-leaf","trials":{"leaf-viewpoints-v5":{"top":["camphor-top","maize-top","ginkgo-new-top"],"side":["camphor-side","maize-side","ginkgo-new-side"]}}},"art":{"sticker":"__IMG:ginkgo-view-top__","frames":["__IMG:leaf-camera__"],"icons":{"camphor-top":"__IMG:camphor-top__","camphor-side":"__IMG:camphor-side__","maize-top":"__IMG:maize-top__","maize-side":"__IMG:maize-side__","ginkgo-new-top":"__IMG:ginkgo-view-top__","ginkgo-new-side":"__IMG:ginkgo-view-side__"}},"cues":[{"goal":"camera-1-goal","hint":"camera-1-hint","hint2":"camera-1-hint2","praise":"camera-1-praise"},{"goal":"camera-2-goal","hint":"camera-2-hint","hint2":"camera-2-hint2","praise":"camera-2-praise"},{"goal":"camera-3-goal","hint":"camera-3-hint","hint2":"camera-3-hint2","praise":"camera-3-praise"}]};

function leafCameraDisplay(world, level) {
  const phase = .5 + .5 * Math.cos(world.t * level.rate * 3.12 + .54);
  const pose = phase >= .54 ? 'top' : 'side';
  const wanted = level.shots[world.photos.length];
  return { live: level.photoViews[pose],
    goal: wanted === undefined ? null : level.photoViews[wanted === 1 ? 'top' : 'side'],
    photos: world.photos.map(photo => photo.view) };
}

function leafInstallCameraPictures(spec, config) {
  const root = document.querySelector('#leaf-camera-pictures');
  document.body.appendChild(root);
  const live = document.querySelector('#leaf-live-view');
  const goal = document.querySelector('#leaf-current-goal');
  const earned = document.querySelector('#earned-first-photo');
  const photos = document.querySelector('#leaf-earned-photos');
  const sources = Object.entries(config.art.icons);
  const bank = (parent, slot) => sources.map(([key, source]) => {
    const image = document.createElement('img'); image.src = source; image.alt = '';
    image.dataset.leafView = key; image.dataset.leafSlot = slot; image.hidden = true;
    parent.appendChild(image); return image;
  });
  const liveImages = bank(live, 'live'), goalImages = bank(goal, 'goal'), earnedImages = bank(earned, 'first');
  const photoBanks = Array.from({ length: 3 }, (_, index) => {
    const frame = document.createElement('div'); frame.className = 'leaf-photo'; photos.appendChild(frame);
    return { frame, images: bank(frame, String(index)) };
  });
  let ready = false, failed, previousWorld;
  const all = [...liveImages, ...goalImages, ...earnedImages, ...photoBanks.flatMap(value => value.images)];
  Promise.all(all.map(image => image.decode())).then(() => { ready = true; }, error => { failed = error; });
  const show = (images, key) => images.forEach(image => { image.hidden = image.dataset.leafView !== key; });
  function layout() {
    const box = K.stage().getBoundingClientRect(), compact = box.width < innerWidth * .85;
    const set = (node, x, y, width, height) => Object.assign(node.style,
      { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
    if (compact) {
      set(live, box.left - 54, box.top + 5, 50, Math.min(82, box.height - 8));
      set(goal, box.left, Math.max(0, box.top - 34), box.width, 32);
      set(earned, box.left - 54, box.bottom - 51, 50, 48);
      set(photos, box.left, box.bottom + 1, box.width, Math.max(0, Math.min(34, innerHeight - box.bottom - 2)));
    } else {
      set(live, 28, 180, 182, 145); set(goal, innerWidth / 2 - 115, 78, 230, 88);
      set(earned, 1040, 190, 200, 152); set(photos, innerWidth / 2 - 210, 523, 420, 90);
    }
  }
  const update = spec.update, drawTop = spec.drawTop;
  spec.update = (game, dt) => {
    if (failed) throw new Error('Leaf view image failed: ' + failed.message);
    if (ready) update(game, dt);
  };
  spec.drawTop = (game, context) => {
    drawTop?.(game, context); layout();
    const world = game.data.w;
    root.hidden = !world || ['ready', 'done'].includes(game.state);
    if (!world) return;
    if (world !== previousWorld) { photoBanks.forEach(value => value.frame.hidden = true); previousWorld = world; }
    const display = leafCameraDisplay(world, game.data.level);
    show(liveImages, display.live); show(goalImages, display.goal);
    show(earnedImages, display.photos[0]); earned.hidden = !display.photos.length;
    photoBanks.forEach((value, index) => { value.frame.hidden = !display.photos[index]; show(value.images, display.photos[index]); });
    root.dataset.actualPhotos = String(world.photos.length);
    root.dataset.actor = game.auto ? 'teacher-or-autopilot' : 'player';
    if (world.photos.length && (!ready || !earnedImages.find(image => !image.hidden)?.naturalWidth)) {
      throw new Error('Actual first leaf photo is not ready for the result frame');
    }
  };
  return spec;
}

window.LeafViewpointsV5 = Object.freeze({ display: leafCameraDisplay });
K.hud({ title: '换角度观察叶', icon: '', levels: 3 }); K.owl();
K.ready({ title: '留下两种角度', sub: '看当前样图，移动取景框，再按快门。' });
K.game(leafInstallCameraPictures(K.gameTemplates.shutterScout(leafCameraConfig), leafCameraConfig));
