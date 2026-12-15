const button = document.querySelector('.menu-toggle');
const menu = document.querySelector('.menu');
button.addEventListener('click', () => {
  const isOpen = menu.classList.toggle('open');
  button.setAttribute('aria-expanded', String(isOpen));
  button.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
});
menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
  menu.classList.remove('open');
  button.setAttribute('aria-expanded', 'false');
}));

if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const cursor = document.getElementById('portfolio-cursor') || document.createElement('div');
  cursor.id = 'portfolio-cursor';
  cursor.className = 'portfolio-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.innerHTML = '<span class="cursor-mark"><i class="cursor-liquid-glint"></i><i class="cursor-liquid-stream cursor-liquid-stream-one"></i><i class="cursor-liquid-stream cursor-liquid-stream-two"></i><i class="cursor-liquid-drop cursor-liquid-drop-one"></i><i class="cursor-liquid-drop cursor-liquid-drop-two"></i><i class="cursor-liquid-drop cursor-liquid-drop-three"></i></span><span class="cursor-label">MOVE</span>';
  document.body.append(cursor);
  document.body.classList.add('liquid-cursor-enabled');

  const label = cursor.querySelector('.cursor-label');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0, speed: 0, lastX: null, lastY: null, lastTime: 0, frame: 0 };

  function applyLiquidMotion() {
    const speed = pointer.speed;
    cursor.style.setProperty('--cursor-speed', speed.toFixed(3));
    cursor.style.setProperty('--cursor-stretch-x', (1 + speed * .2).toFixed(3));
    cursor.style.setProperty('--cursor-stretch-y', (1 - speed * .06).toFixed(3));
    const tailWidth = 40 + speed * 30;
    cursor.style.setProperty('--cursor-tail-width', tailWidth + 'px');
    cursor.style.setProperty('--cursor-tail-left', (8 - tailWidth) + 'px');
    cursor.style.setProperty('--cursor-tail-height', (2 + speed * 2) + 'px');
    cursor.style.setProperty('--cursor-tail-opacity', (.82 + speed * .14).toFixed(3));
  }

  function followPointer() {
    const easing = reduceMotion ? .72 : .3;
    pointer.x += (pointer.targetX - pointer.x) * easing;
    pointer.y += (pointer.targetY - pointer.y) * easing;
    pointer.speed *= reduceMotion ? .82 : .91;
    applyLiquidMotion();
    cursor.style.transform = 'translate3d(' + pointer.x + 'px,' + pointer.y + 'px,0)';
    if (Math.abs(pointer.targetX - pointer.x) + Math.abs(pointer.targetY - pointer.y) > .2 || pointer.speed > .012) {
      pointer.frame = requestAnimationFrame(followPointer);
    } else pointer.frame = 0;
  }

  document.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointer.targetX = event.clientX;
    pointer.targetY = event.clientY;
    const now = performance.now();
    if (pointer.lastX !== null) {
      const dx = event.clientX - pointer.lastX;
      const dy = event.clientY - pointer.lastY;
      const distance = Math.hypot(dx, dy);
      if (distance > 0) {
        pointer.speed = Math.min(1, distance / Math.max(8, now - pointer.lastTime) / 2.1);
        cursor.style.setProperty('--cursor-angle', (Math.atan2(dy, dx) * 180 / Math.PI) + 'deg');
        applyLiquidMotion();
      }
    }
    pointer.lastX = event.clientX;
    pointer.lastY = event.clientY;
    pointer.lastTime = now;
    if (!pointer.frame) pointer.frame = requestAnimationFrame(followPointer);
    cursor.classList.add('is-visible');

    const target = event.target.closest && event.target.closest('a,button,[role="button"],.work-node,input,textarea,select,summary');
    const inPortfolio = event.target.closest && event.target.closest('.gallery-viewport');
    cursor.classList.toggle('is-open', Boolean(target));
    label.textContent = target ? 'OPEN' : inPortfolio ? 'ORBIT' : 'FLOW';
  }, { passive: true });

  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') return;
    const target = event.target.closest && event.target.closest('a,button,[role="button"],input,textarea,select');
    cursor.classList.toggle('is-dragging', !target);
  });
  document.addEventListener('pointerup', () => cursor.classList.remove('is-dragging'));
  document.addEventListener('pointercancel', () => cursor.classList.remove('is-dragging'));
  window.addEventListener('blur', () => cursor.classList.remove('is-visible', 'is-dragging', 'is-open'));
  window.addEventListener('pointerleave', () => {
    cursor.classList.remove('is-visible', 'is-dragging', 'is-open');
    pointer.speed = 0;
    pointer.lastX = pointer.lastY = null;
    applyLiquidMotion();
  });
}

