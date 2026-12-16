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

{
  const cursor = document.getElementById('portfolio-cursor') || document.createElement('div');
  cursor.id = 'portfolio-cursor';
  cursor.className = 'portfolio-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.innerHTML = '<span class="cursor-mark"></span><span class="cursor-label">WALK</span>';
  document.body.append(cursor);
  document.body.classList.add('liquid-creature-enabled');

  const label = cursor.querySelector('.cursor-label');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const WALK_SPEED = reduceMotion ? .34 : .72;
  const canvas = document.createElement('canvas');
  canvas.className = 'liquid-cursor-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });
  const pointer = { x: 0, y: 0, goalX: 0, goalY: 0, vx: 0, vy: 0, speed: 0, frame: 0, lastFrame: 0, visible: true, initialized: false, mode: 'wander', nextWanderAt: 0, arms: [] };
  const nodeCount = 16;
  const spacing = 4.1;
  const armAngles = [.35, 1.05, 2.1, 2.79];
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

  function walkBounds() {
    const world = document.getElementById('gallery-viewport');
    if (!world) return { left: 22, top: 72, right: width - 22, bottom: height - 38 };
    const rect = world.getBoundingClientRect();
    const bounds = {
      left: Math.max(22, rect.left + 10),
      top: Math.max(74, rect.top + 18),
      right: Math.min(width - 22, rect.right - 10),
      bottom: Math.min(height - 38, rect.bottom - 16)
    };
    if (bounds.right - bounds.left < 100 || bounds.bottom - bounds.top < 100) {
      return { left: 22, top: 72, right: width - 22, bottom: height - 38 };
    }
    return bounds;
  }

  function seedArms(x, y, time) {
    pointer.arms = armAngles.map((angle, armIndex) => {
      const originX = x + Math.cos(angle) * 5;
      const originY = y + Math.sin(angle) * 5;
      const perpendicularX = -Math.sin(angle);
      const perpendicularY = Math.cos(angle);
      const reach = 54 + armIndex % 2 * 3;
      const foot = { x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach };
      const nodes = Array.from({ length: nodeCount }, (_, i) => {
        const progress = i / (nodeCount - 1);
        const bend = Math.sin(progress * Math.PI) * (armIndex % 2 ? -4 : 4);
        const px = originX + (foot.x - originX) * progress + perpendicularX * bend;
        const py = originY + (foot.y - originY) * progress + perpendicularY * bend;
        return { x: px, y: py, oldX: px, oldY: py };
      });
      const gaitPhaseOffset = armIndex % 2 === 0 ? 0 : 320;
      return {
        angle, index: armIndex, nodes, foot, step: null,
        nextStepAt: time, gaitPhaseOffset,
        lastGaitBeat: Math.floor((time + gaitPhaseOffset) / 640)
      };
    });
  }

  function stepFoot(arm, time) {
    const cadence = 640;
    const reach = 54 + arm.index % 2 * 3;
    const target = {
      x: pointer.x + Math.cos(arm.angle) * reach,
      y: pointer.y + Math.sin(arm.angle) * reach
    };
    const distance = Math.hypot(target.x - arm.foot.x, target.y - arm.foot.y);
    const gaitBeat = Math.floor((time + arm.gaitPhaseOffset) / cadence);
    const gaitPhase = ((time + arm.gaitPhaseOffset) % cadence) / cadence;
    const walkingStep = gaitBeat !== arm.lastGaitBeat && gaitPhase < .32;
    if (!arm.step && pointer.speed > .1 && walkingStep && time >= arm.nextStepAt) {
      const stride = gaitBeat % 2 === 0 ? 8 : -8;
      const sideX = -Math.sin(arm.angle);
      const sideY = Math.cos(arm.angle);
      const velocity = Math.hypot(pointer.vx, pointer.vy) || 1;
      const lead = Math.min(18, pointer.speed * 18);
      arm.step = {
        from: { ...arm.foot },
        to: {
          x: target.x + sideX * stride + pointer.vx / velocity * lead,
          y: target.y + sideY * stride + pointer.vy / velocity * lead
        },
        start: time,
        duration: Math.max(260, 360 - pointer.speed * 75)
      };
      arm.lastGaitBeat = gaitBeat;
    }
    if (!arm.step) return;
    const step = arm.step;
    const progress = Math.min(1, (time - step.start) / step.duration);
    const eased = progress * progress * (3 - 2 * progress);
    const lift = Math.sin(progress * Math.PI) * (15 + pointer.speed * 4);
    arm.foot.x = step.from.x + (step.to.x - step.from.x) * eased;
    arm.foot.y = step.from.y + (step.to.y - step.from.y) * eased - lift;
    if (progress >= 1) {
      arm.foot = { ...step.to };
      arm.step = null;
      arm.nextStepAt = time + 42 + arm.index * 24;
    }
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

  function drawSuckers(arm, time) {
    const nodes = arm.nodes;
    const side = arm.index % 2 === 0 ? 1 : -1;
    for (let i = 5; i < nodes.length - 1; i += 6) {
      const p = nodes[i];
      const before = nodes[i - 1];
      const after = nodes[i + 1];
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length * side;
      const ny = dx / length * side;
      const progress = i / (nodes.length - 1);
      const scale = 1 - progress * .38;
      const x = p.x + nx * 2.5;
      const y = p.y + ny * 2.5;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(dy, dx) + Math.sin(time * .0018 + i) * .08);
      ctx.beginPath();
      ctx.ellipse(0, 0, 2.7 * scale, 1.8 * scale, 0, 0, Math.PI * 2);
      const rim = ctx.createLinearGradient(-2.8 * scale, -2 * scale, 2.8 * scale, 2 * scale);
      rim.addColorStop(0, '#d8ffb8');
      rim.addColorStop(.32, '#1d7b19');
      rim.addColorStop(.62, '#b8ff73');
      rim.addColorStop(1, '#073b0d');
      ctx.fillStyle = rim;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, .1 * scale, .85 * scale, .58 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7,42,10,.82)';
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFootPad(arm, time) {
    const end = arm.foot;
    const nodes = arm.nodes;
    const before = nodes[nodes.length - 2];
    const angle = Math.atan2(end.y - before.y, end.x - before.x);
    const lift = arm.step ? Math.sin(Math.min(1, (time - arm.step.start) / arm.step.duration) * Math.PI) : 0;
    ctx.save();
    ctx.translate(end.x, end.y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.2 - lift * .7, 2.8 - lift * .4, 0, 0, Math.PI * 2);
    const pad = ctx.createLinearGradient(-4, -2, 4, 2);
    pad.addColorStop(0, '#092d0d');
    pad.addColorStop(.24, '#51d922');
    pad.addColorStop(.47, '#e5ffd1');
    pad.addColorStop(.72, '#37b91b');
    pad.addColorStop(1, '#103e12');
    ctx.fillStyle = pad;
    ctx.shadowColor = 'rgba(30,36,41,.2)';
    ctx.shadowBlur = 3;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(.45, .1, 1.35, .9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,42,10,.82)';
    ctx.fill();
    ctx.restore();
  }

  function drawArm(arm, time) {
    const points = smoothPoints(arm.nodes);
    const speed = Math.min(pointer.speed, 1);
    const baseWidth = (reduceMotion ? 3.8 : 4.7) + speed * 1.25 + (arm.index % 2) * .3;

    trace(points);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(69,255,29,.38)';
    ctx.lineWidth = baseWidth + 5;
    ctx.shadowColor = 'rgba(57,255,0,.58)';
    ctx.shadowBlur = 11;
    ctx.stroke();
    ctx.shadowBlur = 0;

    trace(points);
    ctx.strokeStyle = 'rgba(8,50,12,.42)';
    ctx.lineWidth = baseWidth + 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length;
      const ny = dx / length;
      const progress = (a.progress + b.progress) * .5;
      const ripple = reduceMotion ? 0 : Math.sin(time * .0025 - progress * 15 + arm.index) * .28;
      const thickness = Math.max(.62, baseWidth * (1 - progress * .8) + ripple);
      const gradient = ctx.createLinearGradient(a.x - nx * thickness, a.y - ny * thickness, a.x + nx * thickness, a.y + ny * thickness);
      gradient.addColorStop(0, '#06350c');
      gradient.addColorStop(.16, '#55d92b');
      gradient.addColorStop(.31, '#e8ffd8');
      gradient.addColorStop(.45, '#158b14');
      gradient.addColorStop(.59, '#f3ffe7');
      gradient.addColorStop(.75, '#6cef3a');
      gradient.addColorStop(.88, '#0a4410');
      gradient.addColorStop(1, '#c2ff87');
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = thickness;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    trace(points, -baseWidth * .17);
    ctx.strokeStyle = 'rgba(241,255,224,.96)';
    ctx.lineWidth = .82;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(77,255,31,.95)';
    ctx.shadowBlur = 5;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Tiny chrome suction cups give each moving strand an alien tentacle silhouette.
    drawSuckers(arm, time);
    drawFootPad(arm, time);
  }

  function drawLiquidMetal(time) {
    ctx.clearRect(0, 0, width, height);
    pointer.arms.forEach(arm => drawArm(arm, time));
  }

  function animate(time) {
    if (document.hidden) {
      pointer.frame = 0;
      pointer.lastFrame = 0;
      return;
    }
    const frameScale = pointer.lastFrame ? Math.min(1.7, (time - pointer.lastFrame) / 16.67) : 1;
    pointer.lastFrame = time;

    const mark = cursor.querySelector('.cursor-mark');
    const markRect = mark.getBoundingClientRect();
    const nextX = markRect.left + markRect.width * .5;
    const nextY = markRect.top + markRect.height * .5;
    pointer.vx = (nextX - pointer.x) / frameScale;
    pointer.vy = (nextY - pointer.y) / frameScale;
    pointer.x = nextX;
    pointer.y = nextY;
    pointer.speed = Math.min(1, Math.hypot(pointer.vx, pointer.vy) / WALK_SPEED);

    const distance = Math.hypot(pointer.goalX - pointer.x, pointer.goalY - pointer.y);
    if (pointer.mode === 'click' && distance < 10) {
      pointer.mode = 'wander';
      pointer.nextWanderAt = time + 900 + Math.random() * 1100;
      label.textContent = 'WALK';
    } else if (pointer.mode === 'wander' && distance < 12) {
      if (!pointer.nextWanderAt) pointer.nextWanderAt = time + 900 + Math.random() * 1100;
      else if (time >= pointer.nextWanderAt) chooseRandomGoal();
    }

    if (!pointer.arms.length) seedArms(pointer.x, pointer.y, time);
    const damping = reduceMotion ? .84 : .948;
    const gravity = reduceMotion ? .02 : .08;
    const iterations = reduceMotion ? 4 : 7;
    pointer.arms.forEach(arm => {
      stepFoot(arm, time);
      const anchorX = pointer.x + Math.cos(arm.angle) * 5;
      const anchorY = pointer.y + Math.sin(arm.angle) * 5;
      const nodes = arm.nodes;
      const headMoveX = anchorX - nodes[0].x;
      const headMoveY = anchorY - nodes[0].y;
      const lastNode = nodes.length - 1;
      const tailMoveX = arm.foot.x - nodes[lastNode].x;
      const tailMoveY = arm.foot.y - nodes[lastNode].y;
      for (let i = 1; i < lastNode; i++) {
        const node = nodes[i];
        const progress = i / (nodes.length - 1);
        const vx = (node.x - node.oldX) * damping;
        const vy = (node.y - node.oldY) * damping;
        node.oldX = node.x;
        node.oldY = node.y;
        const wave = reduceMotion ? 0 : Math.sin(time * .0021 - i * .43 + arm.index * 1.3) * .12;
        node.x += vx - headMoveX * .06 * (1 - progress) - tailMoveX * .06 * progress - Math.sin(arm.angle) * wave * frameScale;
        node.y += vy + gravity * frameScale * frameScale - headMoveY * .06 * (1 - progress) - tailMoveY * .06 * progress + Math.cos(arm.angle) * wave * frameScale;
      }
      nodes[0].x = anchorX;
      nodes[0].y = anchorY;
      nodes[lastNode].x = arm.foot.x;
      nodes[lastNode].y = arm.foot.y;

      for (let pass = 0; pass < iterations; pass++) {
        nodes[0].x = anchorX;
        nodes[0].y = anchorY;
        nodes[lastNode].x = arm.foot.x;
        nodes[lastNode].y = arm.foot.y;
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
          } else if (i === nodes.length - 2) {
            a.x += dx * correction;
            a.y += dy * correction;
          } else {
            a.x += dx * correction * .5;
            a.y += dy * correction * .5;
            b.x -= dx * correction * .5;
            b.y -= dy * correction * .5;
          }
        }
        nodes[0].x = anchorX;
        nodes[0].y = anchorY;
        nodes[lastNode].x = arm.foot.x;
        nodes[lastNode].y = arm.foot.y;
      }
    });

    pointer.speed *= reduceMotion ? .8 : .965;
    drawLiquidMetal(time);
    pointer.frame = requestAnimationFrame(animate);
  }

  function startAnimation() {
    if (!pointer.frame) pointer.frame = requestAnimationFrame(animate);
  }

  function moveCursorToGoal() {
    const distance = Math.hypot(pointer.goalX - pointer.x, pointer.goalY - pointer.y);
    const walkSeconds = Math.min(18, Math.max(3.5, distance / 82));
    cursor.style.transition = 'opacity .16s ease, transform ' + walkSeconds.toFixed(2) + 's cubic-bezier(.35,.05,.65,.95)';
    cursor.style.transform = 'translate3d(' + pointer.goalX + 'px,' + pointer.goalY + 'px,0)';
  }

  function chooseRandomGoal() {
    const bounds = walkBounds();
    const margin = 54;
    const left = Math.min(bounds.right - 20, bounds.left + margin);
    const right = Math.max(left + 1, bounds.right - margin);
    const top = Math.min(bounds.bottom - 20, bounds.top + margin);
    const bottom = Math.max(top + 1, bounds.bottom - margin);
    let x = pointer.x;
    let y = pointer.y;
    for (let attempt = 0; attempt < 8; attempt++) {
      x = left + Math.random() * Math.max(1, right - left);
      y = top + Math.random() * Math.max(1, bottom - top);
      if (Math.hypot(x - pointer.x, y - pointer.y) > 150) break;
    }
    pointer.goalX = x;
    pointer.goalY = y;
    pointer.mode = 'wander';
    pointer.nextWanderAt = 0;
    moveCursorToGoal();
  }

  function setWalkDestination(x, y) {
    const bounds = walkBounds();
    const margin = 46;
    pointer.goalX = Math.max(bounds.left + margin, Math.min(bounds.right - margin, x));
    pointer.goalY = Math.max(bounds.top + margin, Math.min(bounds.bottom - margin, y));
    pointer.mode = 'click';
    pointer.nextWanderAt = 0;
    label.textContent = 'FOLLOW';
    moveCursorToGoal();
  }

  resizeCanvas();
  window.addEventListener('resize', () => {
    resizeCanvas();
    if (pointer.initialized) chooseRandomGoal();
  }, { passive: true });
  window.addEventListener('scroll', () => {
    if (!pointer.initialized) return;
    const bounds = walkBounds();
    const inside = pointer.x >= bounds.left && pointer.x <= bounds.right && pointer.y >= bounds.top && pointer.y <= bounds.bottom;
    if (!inside) setWalkDestination((bounds.left + bounds.right) * .5, (bounds.top + bounds.bottom) * .5);
  }, { passive: true });
  const initialBounds = walkBounds();
  pointer.x = (initialBounds.left + initialBounds.right) * .5;
  pointer.y = (initialBounds.top + initialBounds.bottom) * .5;
  cursor.style.transition = 'none';
  cursor.style.transform = 'translate3d(' + pointer.x + 'px,' + pointer.y + 'px,0)';
  void cursor.offsetWidth;
  pointer.initialized = true;
  chooseRandomGoal();
  cursor.classList.add('is-visible');
  startAnimation();

  // A click or phone tap becomes a destination; the little creature walks there at its own pace.
  document.addEventListener('click', event => {
    setWalkDestination(event.clientX, event.clientY);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      const markRect = cursor.querySelector('.cursor-mark').getBoundingClientRect();
      pointer.x = markRect.left + markRect.width * .5;
      pointer.y = markRect.top + markRect.height * .5;
      pointer.vx = pointer.vy = pointer.speed = 0;
      pointer.lastFrame = 0;
      startAnimation();
    }
  });
}
