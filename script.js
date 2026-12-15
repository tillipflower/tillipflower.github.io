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
  cursor.innerHTML = '<span class="cursor-mark"></span><span class="cursor-label">MOVE</span>';
  document.body.append(cursor);
  document.body.classList.add('liquid-cursor-enabled');

  const label = cursor.querySelector('.cursor-label');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.className = 'liquid-cursor-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0, speed: 0, lastX: null, lastY: null, lastTime: 0, frame: 0, lastFrame: 0, visible: false, nodes: [] };
  const nodeCount = 31;
  const spacing = 5.4;
  let pixelRatio = 1;
  let width = 0;
  let height = 0;

  function resizeCanvas() {
    pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  function seedChain(x, y) {
    pointer.nodes = Array.from({ length: nodeCount }, (_, i) => {
      const bend = Math.sin(i * .25) * Math.min(8, i * .42);
      const px = x + bend;
      const py = y + i * spacing;
      return { x: px, y: py, oldX: px, oldY: py };
    });
  }

  function smoothPoints(nodes) {
    const points = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[Math.max(0, i - 1)];
      const b = nodes[i];
      const c = nodes[i + 1];
      const d = nodes[Math.min(nodes.length - 1, i + 2)];
      const distance = Math.hypot(c.x - b.x, c.y - b.y);
      const steps = Math.max(2, Math.ceil(distance / 2.2));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        points.push({
          x: .5 * ((2 * b.x) + (-a.x + c.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 + (-a.x + 3 * b.x - 3 * c.x + d.x) * t3),
          y: .5 * ((2 * b.y) + (-a.y + c.y) * t + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t2 + (-a.y + 3 * b.y - 3 * c.y + d.y) * t3),
          progress: (i + t) / (nodes.length - 1)
        });
      }
    }
    const end = nodes[nodes.length - 1];
    points.push({ x: end.x, y: end.y, progress: 1 });
    return points;
  }

  function trace(points, offset = 0) {
    ctx.beginPath();
    points.forEach((p, i) => {
      const before = points[Math.max(0, i - 1)];
      const after = points[Math.min(points.length - 1, i + 1)];
      const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
      const nx = -(after.y - before.y) / length;
      const ny = (after.x - before.x) / length;
      const x = p.x + nx * offset;
      const y = p.y + ny * offset;
      if (!i) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  }

  function drawLiquidMetal(time) {
    ctx.clearRect(0, 0, width, height);
    if (!pointer.nodes.length) return;
    const points = smoothPoints(pointer.nodes);
    const speed = Math.min(pointer.speed, 1);
    const baseWidth = (reduceMotion ? 3.6 : 4.3) + speed * 1.25;

    trace(points);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(25,31,36,.18)';
    ctx.lineWidth = baseWidth + 3;
    ctx.shadowColor = 'rgba(18,24,29,.18)';
    ctx.shadowBlur = 7;
    ctx.stroke();
    ctx.shadowBlur = 0;

    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length;
      const ny = dx / length;
      const progress = (a.progress + b.progress) * .5;
      const ripple = reduceMotion ? 0 : Math.sin(time * .0026 - progress * 17) * .22;
      const thickness = Math.max(.68, baseWidth * (1 - progress * .82) + ripple);
      const gradient = ctx.createLinearGradient(a.x - nx * thickness, a.y - ny * thickness, a.x + nx * thickness, a.y + ny * thickness);
      gradient.addColorStop(0, '#353c42');
      gradient.addColorStop(.15, '#929a9f');
      gradient.addColorStop(.29, '#f5f7f8');
      gradient.addColorStop(.43, '#697178');
      gradient.addColorStop(.57, '#fff');
      gradient.addColorStop(.73, '#aab0b4');
      gradient.addColorStop(.86, '#434a50');
      gradient.addColorStop(1, '#d9dde0');
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = thickness;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    trace(points, -baseWidth * .18);
    ctx.strokeStyle = 'rgba(255,255,255,.78)';
    ctx.lineWidth = .65;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255,255,255,.72)';
    ctx.shadowBlur = 2.4;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Small flowing chrome beads soften the tapered end instead of making it a hard point.
    for (let i = 7; i < points.length - 3; i += 9) {
      const p = points[i];
      const radius = Math.max(.65, 1.65 * (1 - p.progress * .66));
      const bead = ctx.createRadialGradient(p.x - radius * .4, p.y - radius * .55, .1, p.x, p.y, radius * 1.4);
      bead.addColorStop(0, 'rgba(255,255,255,.9)');
      bead.addColorStop(.35, 'rgba(224,229,232,.88)');
      bead.addColorStop(.72, 'rgba(75,83,89,.86)');
      bead.addColorStop(1, 'rgba(255,255,255,.7)');
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = bead;
      ctx.fill();
    }
  }

  function animate(time) {
    if (!pointer.visible) {
      pointer.frame = 0;
      ctx.clearRect(0, 0, width, height);
      return;
    }
    const frameScale = pointer.lastFrame ? Math.min(1.7, (time - pointer.lastFrame) / 16.67) : 1;
    pointer.lastFrame = time;
    const easing = reduceMotion ? .62 : .38;
    pointer.x += (pointer.targetX - pointer.x) * easing;
    pointer.y += (pointer.targetY - pointer.y) * easing;
    cursor.style.transform = 'translate3d(' + pointer.x + 'px,' + pointer.y + 'px,0)';

    const anchorX = pointer.x;
    const anchorY = pointer.y + 11;
    if (!pointer.nodes.length) seedChain(anchorX, anchorY);
    const nodes = pointer.nodes;
    const headMoveX = anchorX - nodes[0].x;
    const headMoveY = anchorY - nodes[0].y;
    const damping = reduceMotion ? .84 : .948;
    const gravity = reduceMotion ? .025 : .105;
    for (let i = 1; i < nodes.length; i++) {
      const node = nodes[i];
      const progress = i / (nodes.length - 1);
      const vx = (node.x - node.oldX) * damping;
      const vy = (node.y - node.oldY) * damping;
      node.oldX = node.x;
      node.oldY = node.y;
      const wave = reduceMotion ? 0 : Math.sin(time * .0022 - i * .48) * .022;
      node.x += vx - headMoveX * .055 * Math.sin(progress * Math.PI) + wave * frameScale;
      node.y += vy + gravity * frameScale * frameScale - headMoveY * .045 * Math.sin(progress * Math.PI);
    }
    nodes[0].x = anchorX;
    nodes[0].y = anchorY;

    const iterations = reduceMotion ? 4 : 7;
    for (let pass = 0; pass < iterations; pass++) {
      nodes[0].x = anchorX;
      nodes[0].y = anchorY;
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 1;
        const correction = (distance - spacing) / distance;
        if (i === 0) {
          b.x -= dx * correction;
          b.y -= dy * correction;
        } else {
          a.x += dx * correction * .5;
          a.y += dy * correction * .5;
          b.x -= dx * correction * .5;
          b.y -= dy * correction * .5;
        }
      }
      nodes[0].x = anchorX;
      nodes[0].y = anchorY;
    }

    pointer.speed *= reduceMotion ? .8 : .965;
    drawLiquidMetal(time);
    pointer.frame = requestAnimationFrame(animate);
  }

  function startAnimation() {
    if (!pointer.frame) pointer.frame = requestAnimationFrame(animate);
  }

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas, { passive: true });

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
      }
    } else {
      pointer.x = pointer.targetX;
      pointer.y = pointer.targetY;
    }
    pointer.lastX = event.clientX;
    pointer.lastY = event.clientY;
    pointer.lastTime = now;
    pointer.visible = true;
    startAnimation();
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
  window.addEventListener('blur', () => {
    cursor.classList.remove('is-visible', 'is-dragging', 'is-open');
    pointer.visible = false;
    pointer.lastFrame = 0;
  });
  window.addEventListener('pointerleave', () => {
    cursor.classList.remove('is-visible', 'is-dragging', 'is-open');
    pointer.visible = false;
    pointer.speed = 0;
    pointer.lastX = pointer.lastY = null;
    pointer.lastFrame = 0;
    pointer.nodes = [];
  });
}

