// A delivery-only layout adapter. It neither certifies Classic controls nor
// edits a frozen lesson. Only our self-contained K.game/Phaser pages opt in.
export function transientNativePhysics(html) {
  // These pages deliberately expose no per-widget save/restore API. Giving
  // them a checkpoint descriptor selects Native's restoration startup and
  // prevents its recorded teacher timeline from acquiring the ready lease.
  return typeof html === 'string'
    && html.includes('data-mira-vendor="phaser-4.2.1"')
    && html.includes('W.MiraPhaser = function (spec)')
    && html.includes('g = K.game(gameOptions);')
    && !html.includes('miraActivityCheckpoint');
}

export function nativePhysicsLayout(document, requestFrame, Observer) {
  const owned = new Map();
  let scheduled = false;
  const mark = (node, name) => {
    if (!node || node.hasAttribute(name)) return;
    node.setAttribute(name, '');
    if (!owned.has(node)) owned.set(node, new Set());
    owned.get(node).add(name);
  };
  function restore() {
    for (const [node, names] of owned) for (const name of names) node.removeAttribute(name);
    owned.clear();
  }
  function sync() {
    scheduled = false;
    const shell = document.querySelector('[data-mira-playback-shell]');
    const frame = shell && [...document.querySelectorAll('iframe[title^="Interactive Scene "]')]
      .find(node => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0
        && (node.checkVisibility?.({visibilityProperty:true,opacityProperty:true}) ?? true));
    const source = frame?.getAttribute('srcdoc') || '';
    if (!shell || !source.includes('W.MiraPhaser = function (spec)') || !source.includes('K.game=function')) {
      restore(); return;
    }
    mark(shell, 'data-mira-compact-student-game');
    mark(shell, 'data-mira-short-game-layout');
    let chat = document.querySelector('[data-mira-chrome="chat"]');
    while (chat?.parentElement && chat.parentElement !== shell) chat = chat.parentElement;
    if (chat?.parentElement !== shell) chat = null;
    if (chat && chat.getBoundingClientRect().width >= 44 && chat.getBoundingClientRect().height >= 44) {
      mark(chat, 'data-mira-short-game-chat');
    } else if (owned.get(chat)?.has('data-mira-short-game-chat')) {
      chat.removeAttribute('data-mira-short-game-chat');
      owned.get(chat).delete('data-mira-short-game-chat');
    }
  }
  const observer = new Observer(() => {
    if (!scheduled) { scheduled = true; requestFrame(sync); }
  });
  observer.observe(document.documentElement, {subtree:true,childList:true,attributes:true,
    attributeFilter:['class','style','srcdoc','hidden']});
  sync();
  return () => { observer.disconnect(); restore(); };
}

export function injectNativePhysicsLayout(html) {
  if (!/<\/body\s*>/i.test(html) || html.includes('id="mira-native-physics-layout"')) return html;
  const script = '<script id="mira-native-physics-layout">('
    + nativePhysicsLayout.toString() + ')(document,requestAnimationFrame,MutationObserver);</script>';
  return html.replace(/<\/body\s*>/i, script + '$&');
}
