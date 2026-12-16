(() => {
  const app = document.getElementById('portfolio-console');
  if (!app) return;

  const $ = (selector, root) => (root || document).querySelector(selector);
  const stageContent = $('#stage-content');
  const viewport = $('#gallery-viewport');
  const index = $('#work-index');
  const log = $('#walk-log');
  const dialog = $('#project-dialog');
  let categories = [];
  const views = { '3d': 'PROJECT MAP', planes: 'PROJECT PLANES', venn: 'PROJECT FIELDS', table: 'FULL WORK INDEX', rogue: 'MUSEUM WALK' };
  let works = [];
  let mode = '3d';
  let activeCategory = 'ALL';
  let selectedId = '';
  let focusedId = '';
  let lastTap = { id: '', time: 0 };
  let seen = new Set();
  let turns = 0;
  let player = { x: 1, y: 12 };
  let yaw = -.12;
  let pitch = .08;
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let dragMode = 'orbit';
  let dragState = null;
  let resizeTimer = 0;
  let orbitLinks = new Map();
  let mapWorld = null;
  let openDetailsTimer = 0;

  function addLog(message) {
    const line = document.createElement('p');
    line.textContent = message;
    log.prepend(line);
    while (log.children.length > 3) log.lastElementChild.remove();
  }

  function shortText(value, limit) {
    const text = (value || '').replace(/\s+/g, ' ').trim();
    return text.length > limit ? text.slice(0, limit - 1).trim() + '…' : text;
  }

  function codeFor(item) {
    const i = works.findIndex(work => work.id === item.id) + 1;
    return String(i).padStart(2, '0');
  }

  function yearFrom(value) {
    const match = String(value || '').match(/20\d{2}/);
    return match ? match[0] : '—';
  }

  function absoluteUrl(value, base) {
    try { return new URL(value, new URL(base, location.href)).href; }
    catch (_) { return value; }
  }

  function extractPage(page, html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const imageNodes = Array.from(doc.querySelectorAll('.project-hero img, .project-gallery img, .image-gallery img, .photo-gallery img, .project-photo-grid img'));
    const images = imageNodes.map((image, i) => ({
      title: image.getAttribute('alt') || page.label + ' image ' + (i + 1),
      src: absoluteUrl(image.getAttribute('src'), page.path)
    }));
    const videoNodes = Array.from(doc.querySelectorAll('.video-card'));
    const videos = videoNodes.map((card, i) => {
      const anchor = $('.video-thumb', card);
      const image = $('img', card);
      const paragraph = $('p', card);
      const title = paragraph ? paragraph.textContent.split('·')[0].trim() : (image && image.alt) || page.label + ' video ' + (i + 1);
      return {
        title: title || page.label + ' video ' + (i + 1),
        src: image ? absoluteUrl(image.getAttribute('src'), page.path) : '',
        href: anchor ? anchor.href : ''
      };
    });
    const entries = [];
    const blocks = Array.from(doc.querySelectorAll('.statement, .project-block'));
    blocks.forEach((block, i) => {
      const heading = $('h2', block);
      const title = heading ? heading.textContent.trim() : page.label + ' project ' + (i + 1);
      const paragraphs = Array.from(block.querySelectorAll('p')).map(p => p.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      const detailLines = paragraphs.filter(text => text && !/^watch on youtube|^see exhibition|^program|^more\s/i.test(text));
      const metaNode = $('.project-meta, .location', block);
      const meta = metaNode ? metaNode.textContent.replace(/\s+/g, ' ').trim() : page.label;
      const links = Array.from(block.querySelectorAll('a[href]')).map(a => ({ title: a.textContent.replace(/\s+/g, ' ').trim() || 'Open related project', href: a.href }));
      const cover = images.length ? images[i % images.length].src : (videos.length ? videos[i % videos.length].src : '');
      const text = detailLines.join('\n\n');
      entries.push({
        id: page.category.toLowerCase() + '-project-' + (i + 1),
        category: page.category,
        type: 'project',
        title: title,
        meta: meta,
        year: yearFrom(meta + ' ' + text),
        summary: shortText(detailLines.find(line => line.length > 28) || meta || title, 180),
        details: detailLines,
        links: links,
        cover: cover,
        sourcePath: page.path,
        label: 'PROJECT'
      });
    });

    if (images.length) entries.push({
      id: page.category.toLowerCase() + '-image-archive', category: page.category, type: 'images',
      title: page.label + ' / Image archive', meta: images.length + ' ORIGINAL IMAGES', year: '—',
      summary: 'Browse the restored portfolio photographs and exhibition documentation.',
      details: [], links: [], cover: images[0].src, archiveItems: images, sourcePath: page.path, label: 'IMAGE ARCHIVE'
    });
    if (videos.length) entries.push({
      id: page.category.toLowerCase() + '-video-archive', category: page.category, type: 'videos',
      title: page.label + ' / Video archive', meta: videos.length + ' SELECTED VIDEOS', year: '—',
      summary: 'Open the original video previews and watch the projects on YouTube.',
      details: [], links: [], cover: videos[0].src, archiveItems: videos, sourcePath: page.path, label: 'VIDEO ARCHIVE'
    });
    return entries;
  }

  function categoryName(id) {
    const category = categories.find(item => item.id === id);
    return category ? (category.name || category.id) : (id || '—');
  }

  function renderFilters() {
    const filterList = $('.filter-list');
    if (!filterList) return;
    const buttons = [new Option('00 → ALL', 'ALL')];
    categories.forEach((category, index) => buttons.push(new Option(String(index + 1).padStart(2, '0') + ' → ' + (category.name || category.id), category.id)));
    filterList.replaceChildren(...buttons.map(option => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.filter = option.value;
      button.setAttribute('aria-pressed', String(option.value === activeCategory));
      button.textContent = option.textContent;
      return button;
    }));
  }

  function visibleWorks() {
    return works.filter(work => activeCategory === 'ALL' || work.category === activeCategory);
  }

  function currentSelection() {
    return works.find(work => work.id === selectedId) || null;
  }

  function setZoom(value) {
    zoom = Math.max(.55, Math.min(1.85, value));
    applyOrbit();
  }

  function resetOrbit() {
    yaw = -.12; pitch = .08; zoom = 1; panX = 0; panY = 0;
    if (mapWorld) { mapWorld.targetYaw = yaw; mapWorld.targetPitch = pitch; }
    applyOrbit();
    addLog('VIEW / RESET TO CENTER');
  }

  function updateStatus() {
    $('#stat-works').textContent = String(works.length).padStart(2, '0');
    $('#stat-seen').textContent = String(seen.size).padStart(2, '0');
    $('#stat-view').textContent = mode === '3d' ? 'MAP' : mode === 'rogue' ? '1BIT' : mode.toUpperCase();
    $('#stage-counter').textContent = String(visibleWorks().length).padStart(2, '0') + ' / ' + String(works.length).padStart(2, '0');
    $('#index-count').textContent = String(visibleWorks().length).padStart(2, '0');
    $('#stage-heading').textContent = 'SELECTED WORK / ' + views[mode];
  }

  function updateSelectedPanel() {
    const work = currentSelection();
    const panel = $('#selected-panel');
    if (!work) {
      panel.querySelector('h2').textContent = 'HOVER A WORK';
      $('#selected-kind').textContent = 'SELECT A MARKER OR INDEX ITEM';
      $('#selected-title').textContent = '—';
      $('#selected-summary').textContent = 'Move over a work or choose one from the index.';
      $('#selected-open').hidden = true;
      return;
    }
    panel.querySelector('h2').textContent = 'SELECTED / ' + codeFor(work);
    $('#selected-kind').textContent = categoryName(work.category) + ' · ' + work.label;
    $('#selected-title').textContent = work.title;
    $('#selected-summary').textContent = work.summary || work.meta;
    $('#selected-open').hidden = false;
    $('#selected-open').onclick = event => { event.preventDefault(); openDetails(work); };
    document.querySelectorAll('[data-work-id]').forEach(node => {
      node.setAttribute('aria-pressed', String(node.getAttribute('data-work-id') === work.id));
    });
  }

  function selectWork(work, shouldLog) {
    if (!work) return;
    selectedId = work.id;
    seen.add(work.id);
    updateSelectedPanel();
    $('#stat-seen').textContent = String(seen.size).padStart(2, '0');
    document.querySelectorAll('.orbit-link').forEach(path => path.classList.toggle('is-selected', path.dataset.workId === work.id));
    if (shouldLog !== false) addLog('SELECTED ' + codeFor(work) + ' / ' + shortText(work.title.toUpperCase(), 46));
  }

  function focusWorkCard(work) {
    focusedId = work.id;
    document.querySelectorAll('.node-position').forEach(holder => {
      const card = $('.work-node', holder);
      holder.classList.toggle('is-focused', Boolean(card && card.dataset.workId === focusedId));
    });
    if (mapWorld && mapWorld.canvas.isConnected) {
      const record = mapWorld.nodes.find(item => item.work.id === work.id);
      if (record) {
        const point = record.unit;
        mapWorld.targetYaw = Math.atan2(-point.x, point.z);
        const rotatedZ = -point.x * Math.sin(mapWorld.targetYaw) + point.z * Math.cos(mapWorld.targetYaw);
        mapWorld.targetPitch = Math.max(-1.05, Math.min(1.05, Math.atan2(point.y, rotatedZ)));
        if (mapWorld.reducedMotion) {
          yaw = mapWorld.targetYaw;
          pitch = mapWorld.targetPitch;
          mapWorld.targetYaw = null;
          mapWorld.targetPitch = null;
        }
      }
    }
    applyOrbit();
  }

  function workNode(work, className) {
    const holder = document.createElement('div');
    holder.className = className || 'node-position';
    const button = document.createElement('button');
    button.className = 'work-node';
    button.type = 'button';
    button.dataset.workId = work.id;
    button.setAttribute('aria-pressed', String(work.id === selectedId));
    button.setAttribute('aria-label', 'Select ' + work.title + ', ' + categoryName(work.category));
    const code = document.createElement('span');
    code.className = 'node-code';
    code.textContent = codeFor(work);
    button.appendChild(code);
    if (work.cover) {
      const image = document.createElement('img');
      image.className = 'node-cover';
      image.src = work.cover;
      image.alt = '';
      image.loading = 'lazy';
      button.appendChild(image);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'node-cover-fallback';
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.textContent = work.type === 'videos' ? '▶' : '▧';
      button.appendChild(placeholder);
    }
    const title = document.createElement('span');
    title.className = 'node-title';
    title.textContent = shortText(work.title, 54);
    const field = document.createElement('span');
    field.className = 'node-field';
    field.textContent = categoryName(work.category);
    button.append(title, field);
    attachWorkEvents(button, work);
    holder.appendChild(button);
    return holder;
  }

  function attachWorkEvents(button, work) {
    button.addEventListener('mouseenter', () => selectWork(work, false));
    button.addEventListener('focus', () => selectWork(work, false));
    button.addEventListener('click', () => {
      selectWork(work);
      if (mode === '3d' && mapWorld && mapWorld.walkToWork) mapWorld.walkToWork(work);
      focusWorkCard(work);
      window.clearTimeout(openDetailsTimer);
      openDetailsTimer = window.setTimeout(() => openDetails(work), 420);
    });
    button.addEventListener('dblclick', event => {
      event.preventDefault();
      window.clearTimeout(openDetailsTimer);
      openDetails(work);
    });
  }

  function renderIndex() {
    index.replaceChildren();
    visibleWorks().forEach(work => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'work-index-item';
      button.dataset.workId = work.id;
      button.setAttribute('aria-pressed', String(work.id === selectedId));
      const number = document.createElement('span');
      number.className = 'index-number';
      number.textContent = codeFor(work);
      const title = document.createElement('span');
      title.className = 'index-title';
      title.textContent = work.title;
      const category = document.createElement('small');
      category.textContent = categoryName(work.category) + ' · ' + work.label;
      button.append(number, title, category);
      attachWorkEvents(button, work);
      index.appendChild(button);
    });
  }

  function render3d(items) {
    if (mapWorld && mapWorld.raf) cancelAnimationFrame(mapWorld.raf);
    if (mapWorld && mapWorld.walkerRaf) cancelAnimationFrame(mapWorld.walkerRaf);
    const field = document.createElement('div');
    field.className = 'space-field map-field';
    const scene = document.createElement('div');
    scene.className = 'map-scene';
    const canvas = document.createElement('canvas');
    canvas.className = 'particle-map';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d', { alpha: true });
    const palette = ['#174dff', '#a51cff', '#f124c8', '#f15a29', '#a4df00', '#10b8d7', '#ffbf00'];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const particleCount = Math.max(620, Math.min(1020, items.length * 38));
    const particles = Array.from({ length: particleCount }, (_, i) => {
      const y = 1 - (i / Math.max(1, particleCount - 1)) * 2;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = goldenAngle * i;
      return {
        x: Math.cos(angle) * ring,
        y: y,
        z: Math.sin(angle) * ring,
        color: palette[Math.floor((((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * palette.length)]
      };
    });
    const nodes = items.map((work, i) => {
      let x, y, z;
      if (items.length <= 10) {
        const angle = goldenAngle * i + (categories.findIndex(category => category.id === work.category) || 0) * .35;
        z = i % 2 === 0 ? .28 : .58;
        const ring = Math.sqrt(1 - z * z);
        x = Math.cos(angle) * ring;
        y = Math.sin(angle) * ring;
      } else {
        z = 1 - 2 * ((i + .5) / items.length);
        const ring = Math.sqrt(Math.max(0, 1 - z * z));
        const angle = goldenAngle * i;
        x = Math.cos(angle) * ring;
        y = Math.sin(angle) * ring;
      }
      const holder = workNode(work, 'node-position map-position');
      holder.style.left = '0px';
      holder.style.top = '0px';
      holder.style.setProperty('--node-delay', Math.min(i * 34, 520) + 'ms');
      scene.appendChild(holder);
      return { work: work, holder: holder, unit: { x: x, y: y, z: z }, focus: 0, projection: null };
    });
    scene.appendChild(canvas);
    const walker = makeWorldWalker();
    scene.appendChild(walker);
    field.appendChild(scene);
    stageContent.appendChild(field);

    const world = {
      field: field,
      scene: scene,
      canvas: canvas,
      ctx: ctx,
      nodes: nodes,
      walker: walker,
      walkerRaf: 0,
      walkerCurrent: null,
      walkerFrom: null,
      walkerTo: null,
      walkerStart: 0,
      walkerDuration: 0,
      walkerPauseUntil: 0,
      walkerResting: true,
      particles: particles,
      width: 0,
      height: 0,
      dpr: 1,
      raf: 0,
      lastTime: 0,
      targetYaw: null,
      targetPitch: null,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches
    };
    mapWorld = world;

    function resize() {
      const rect = viewport.getBoundingClientRect();
      const nextWidth = Math.max(1, rect.width);
      const nextHeight = Math.max(1, rect.height);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.35);
      const changed = nextWidth !== world.width || nextHeight !== world.height || nextDpr !== world.dpr;
      world.width = nextWidth;
      world.height = nextHeight;
      world.dpr = nextDpr;
      if (changed) {
        canvas.width = Math.round(world.width * world.dpr);
        canvas.height = Math.round(world.height * world.dpr);
        canvas.style.width = world.width + 'px';
        canvas.style.height = world.height + 'px';
        ctx.setTransform(world.dpr, 0, 0, world.dpr, 0, 0);
      }
    }

    function project(point, lift) {
      const w = world.width;
      const h = world.height;
      const sphereRadius = Math.min(w * .425, h * .415);
      const scale3d = 1 + (lift || 0);
      let x = point.x * sphereRadius * scale3d;
      let y = point.y * sphereRadius * scale3d;
      let z = point.z * sphereRadius * scale3d;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const camera = Math.max(w, h) * 2.65;
      const perspective = camera / Math.max(camera * .45, camera - z2);
      return {
        x: w * .5 + panX + x1 * perspective * zoom,
        y: h * .51 + panY + y2 * perspective * zoom,
        depth: z2,
        scale: perspective * zoom,
        visible: z2 > -sphereRadius * .12
      };
    }

    function cameraToWorldPoint(x, y, z) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const y1 = y * cp + z * sp;
      const z1 = -y * sp + z * cp;
      return { x: x * cy - z1 * sy, y: y1, z: x * sy + z1 * cy };
    }

    function randomWalkerPoint(forceFront) {
      if (!forceFront && Math.random() < .12) {
        const vertical = Math.random() * 2 - 1;
        const angle = Math.random() * Math.PI * 2;
        const ring = Math.sqrt(1 - vertical * vertical);
        return { x: ring * Math.cos(angle), y: vertical, z: ring * Math.sin(angle) };
      }
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * .76;
      return cameraToWorldPoint(Math.cos(angle) * radius, Math.sin(angle) * radius, Math.sqrt(1 - radius * radius));
    }

    function beginWalkerTrip(target, time) {
      if (!world.walkerCurrent) world.walkerCurrent = { ...target };
      world.walkerFrom = { ...world.walkerCurrent };
      world.walkerTo = target;
      const dot = Math.max(-1, Math.min(1,
        world.walkerFrom.x * target.x + world.walkerFrom.y * target.y + world.walkerFrom.z * target.z
      ));
      const arc = Math.acos(dot) * Math.min(world.width * .4, world.height * .42);
      world.walkerDuration = Math.max(850, Math.min(6500, arc / 44 * 1000));
      world.walkerStart = time || performance.now();
      world.walkerPauseUntil = 0;
      world.walkerResting = false;
      walker.classList.add('is-walking');
    }

    function interpolateWalker(from, to, progress) {
      const dot = Math.max(-1, Math.min(1, from.x * to.x + from.y * to.y + from.z * to.z));
      const angle = Math.acos(dot);
      if (angle < .001) return { ...to };
      const sine = Math.sin(angle) || 1;
      const a = Math.sin((1 - progress) * angle) / sine;
      const b = Math.sin(progress * angle) / sine;
      return { x: from.x * a + to.x * b, y: from.y * a + to.y * b, z: from.z * a + to.z * b };
    }

    function walkToScreenPoint(clientX, clientY) {
      const rect = viewport.getBoundingClientRect();
      const sceneRect = scene.getBoundingClientRect();
      const sphereRadius = Math.min(world.width * .425, world.height * .415);
      let x = (clientX - sceneRect.left - (world.width * .5 + panX)) / Math.max(1, sphereRadius * zoom);
      let y = -(clientY - sceneRect.top - (world.height * .51 + panY)) / Math.max(1, sphereRadius * zoom);
      const screenRadius = Math.hypot(x, y);
      if (screenRadius > .76) { x *= .76 / screenRadius; y *= .76 / screenRadius; }
      const camera = Math.max(world.width, world.height) * 2.65;
      let cameraX = x, cameraY = y;
      for (let i = 0; i < 4; i += 1) {
        const cameraZ = Math.sqrt(Math.max(.01, 1 - cameraX * cameraX - cameraY * cameraY));
        const perspective = camera / Math.max(camera * .45, camera - cameraZ * sphereRadius);
        cameraX = x / perspective;
        cameraY = y / perspective;
      }
      const cameraZ = Math.sqrt(Math.max(.01, 1 - cameraX * cameraX - cameraY * cameraY));
      beginWalkerTrip(cameraToWorldPoint(cameraX, cameraY, cameraZ));
      addLog('WALKER / FOLLOWING YOUR TAP');
    }

    function updateWalker(time) {
      if (!walker.isConnected || mapWorld !== world) return;
      if (!world.walkerCurrent) {
        world.walkerCurrent = randomWalkerPoint();
        world.walkerFrom = { ...world.walkerCurrent };
        world.walkerTo = { ...world.walkerCurrent };
        world.walkerPauseUntil = time + 700;
        world.walkerResting = true;
      }
      if (world.walkerResting && time >= world.walkerPauseUntil) {
        beginWalkerTrip(randomWalkerPoint(), time);
      } else if (!world.walkerResting && world.walkerTo) {
        const progress = Math.min(1, (time - world.walkerStart) / world.walkerDuration);
        const eased = progress * progress * (3 - 2 * progress);
        world.walkerCurrent = interpolateWalker(world.walkerFrom, world.walkerTo, eased);
        if (progress >= 1) {
          world.walkerCurrent = { ...world.walkerTo };
          world.walkerResting = true;
          world.walkerPauseUntil = time + 850 + Math.random() * 1150;
          walker.classList.remove('is-walking');
        }
      }
      const point = project(world.walkerCurrent, .025);
      walker.style.left = point.x + 'px';
      walker.style.top = point.y + 'px';
      walker.style.zIndex = String(Math.round(160 + point.depth));
      walker.style.visibility = point.visible ? 'visible' : 'hidden';
      walker.style.transform = 'translate(-50%,-50%) scale(' + Math.max(.56, Math.min(1.25, .78 * point.scale)) + ')';
      if (!world.walkerResting && point.visible) {
        const dx = point.x - (world.walkerScreenX || point.x);
        const dy = point.y - (world.walkerScreenY || point.y);
        if (Math.hypot(dx, dy) > .35) walker.style.setProperty('--walker-angle', Math.atan2(dy, dx) * 180 / Math.PI + 'deg');
      }
      world.walkerScreenX = point.x;
      world.walkerScreenY = point.y;
      world.walkerRaf = requestAnimationFrame(updateWalker);
    }

    world.walkToScreen = walkToScreenPoint;
    world.walkToWork = function(work) {
      const record = nodes.find(item => item.work.id === work.id);
      if (record) beginWalkerTrip({ ...record.unit });
    };

    function makeWorldWalker() {
      const actor = document.createElement('div');
      actor.className = 'world-walker';
      actor.setAttribute('aria-hidden', 'true');
      actor.innerHTML = '<svg class="walker-figure" viewBox="0 0 260 130" focusable="false"><defs><linearGradient id="walker-skin" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#eaffd4"/><stop offset=".48" stop-color="#58e820"/><stop offset="1" stop-color="#218e18"/></linearGradient><radialGradient id="walker-eye" cx=".34" cy=".28"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#dce4dd"/><stop offset="1" stop-color="#8b9b91"/></radialGradient></defs><ellipse class="walker-shadow" cx="160" cy="105" rx="34" ry="6"/><g class="walker-tentacles"><path class="walker-limb" d="M148 49 C125 47 105 52 83 59 C62 65 43 76 22 80"/><path class="walker-limb" d="M171 49 C193 53 208 61 226 72 C239 79 249 81 256 80"/><path class="walker-limb" d="M153 56 C146 69 132 73 132 86 C132 98 145 100 153 89 C159 81 160 73 160 61"/><path class="walker-limb" d="M166 57 C174 68 181 75 177 87 C174 98 161 100 156 91"/><path class="walker-highlight" d="M148 46 C124 44 104 49 82 56 C60 63 41 73 21 77"/><path class="walker-highlight" d="M172 46 C194 50 210 58 228 69 C240 76 250 78 257 77"/><path class="walker-highlight" d="M153 55 C146 68 132 72 132 85 C132 97 145 99 153 88 C159 80 160 72 160 60"/><path class="walker-highlight" d="M166 56 C174 67 181 74 177 86 C174 97 161 99 156 90"/><path class="walker-ridge" d="M143 48 C112 48 79 58 45 72"/><path class="walker-ridge" d="M174 49 C201 56 224 69 248 77"/><path class="walker-ridge" d="M152 61 C146 75 138 77 139 87 C140 93 145 93 150 87"/><circle class="walker-joint" cx="30" cy="78" r="2.2"/><circle class="walker-joint" cx="247" cy="79" r="2.2"/><circle class="walker-joint" cx="137" cy="91" r="2.2"/><circle class="walker-joint" cx="174" cy="90" r="2.2"/></g><circle class="walker-head" cx="160" cy="43" r="14"/><circle class="walker-eye" cx="160" cy="43" r="11.5"/><circle class="walker-pupil" cx="160.5" cy="43" r="2.2"/><path class="walker-glint" d="M155 38 Q158 35 162 37"/></svg><span class="walker-label">WALK</span>';
      return actor;
    }

    function traceSpherePath(points, color, lineWidth, alpha) {
      ctx.beginPath();
      let open = false;
      points.forEach(point => {
        const p = project(point, 0);
        if (p.visible) {
          if (!open) { ctx.moveTo(p.x, p.y); open = true; }
          else ctx.lineTo(p.x, p.y);
        } else open = false;
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.globalAlpha = alpha;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function drawScene(time) {
      if (!canvas.isConnected || mapWorld !== world) return;
      const w = world.width, h = world.height;
      const cx = w * .5 + panX, cy = h * .51 + panY;
      ctx.clearRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(cx - w * .07, cy - h * .1, 2, cx, cy, Math.min(w, h) * .52);
      glow.addColorStop(0, 'rgba(220,228,255,.20)');
      glow.addColorStop(.67, 'rgba(240,240,248,.10)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const meridianSamples = 84;
      for (let latIndex = -2; latIndex <= 2; latIndex += 1) {
        const latitude = latIndex * .33;
        const ring = [];
        for (let i = 0; i <= meridianSamples; i += 1) {
          const a = i / meridianSamples * Math.PI * 2;
          ring.push({ x: Math.cos(latitude) * Math.cos(a), y: Math.sin(latitude), z: Math.cos(latitude) * Math.sin(a) });
        }
        traceSpherePath(ring, '#9397a5', .7, .19);
      }
      for (let longitude = 0; longitude < Math.PI; longitude += Math.PI / 5) {
        const arc = [];
        for (let i = 0; i <= meridianSamples; i += 1) {
          const a = -Math.PI / 2 + i / meridianSamples * Math.PI;
          arc.push({ x: Math.cos(a) * Math.cos(longitude), y: Math.sin(a), z: Math.cos(a) * Math.sin(longitude) });
        }
        traceSpherePath(arc, '#a6a8b0', .65, .16);
      }

      world.particles.forEach((point, i) => {
        const p = project(point, 0);
        if (!p.visible) return;
        const depth = Math.max(0, Math.min(1, .4 + p.depth / (Math.min(h * .44, w * .38) * 1.8)));
        const radius = (.65 + ((i * 17) % 13) / 9) * Math.max(.58, Math.min(1.4, p.scale));
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = point.color;
        ctx.globalAlpha = .22 + depth * .62;
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      const centerPoint = { x: cx, y: cy };
      nodes.forEach(record => {
        const focused = record.work.id === focusedId;
        record.focus += ((focused ? .34 : 0) - record.focus) * .10;
        const p = project(record.unit, record.focus);
        record.projection = p;
        if (!p.visible) return;
        const categoryIndex = Math.max(0, categories.findIndex(category => category.id === record.work.category));
        const color = palette[categoryIndex % palette.length];
        ctx.beginPath();
        ctx.moveTo(centerPoint.x, centerPoint.y);
        const bendX = (centerPoint.x + p.x) * .5 + (p.y - centerPoint.y) * .08;
        const bendY = (centerPoint.y + p.y) * .5 - (p.x - centerPoint.x) * .08;
        ctx.quadraticCurveTo(bendX, bendY, p.x, p.y);
        ctx.strokeStyle = focused ? color : '#8a8d98';
        ctx.lineWidth = focused ? 1.5 : .8;
        ctx.globalAlpha = focused ? .78 : .28;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, focused ? 3.2 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = .85;
        ctx.fill();
        ctx.globalAlpha = 1;
      });

      nodes.forEach(record => {
        const p = record.projection || project(record.unit, record.focus);
        const front = p.visible && p.x > -180 && p.x < w + 180 && p.y > -150 && p.y < h + 150;
        const holder = record.holder;
        holder.style.left = p.x + 'px';
        holder.style.top = p.y + 'px';
        holder.style.zIndex = String(Math.round(120 + p.depth));
        holder.style.visibility = front ? 'visible' : 'hidden';
        holder.style.pointerEvents = front ? 'auto' : 'none';
        const scale = Math.max(.76, Math.min(1.12, .86 + p.depth / (Math.max(w, h) * 5)));
        holder.style.transform = 'translate(-50%,-50%) scale(' + (record.work.id === focusedId ? scale * 1.08 : scale) + ')';
      });
    }

    function animate(time) {
      if (mapWorld !== world || !canvas.isConnected) return;
      const delta = world.lastTime ? Math.min(40, time - world.lastTime) : 16;
      world.lastTime = time;
      if (!dragState && !world.reducedMotion && !dialog.open) yaw += delta * .000012;
      if (world.targetYaw !== null) {
        let difference = ((world.targetYaw - yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        yaw += difference * .075;
        if (Math.abs(difference) < .004) world.targetYaw = null;
      }
      if (world.targetPitch !== null) {
        pitch += (world.targetPitch - pitch) * .075;
        if (Math.abs(world.targetPitch - pitch) < .004) world.targetPitch = null;
      }
      drawScene(time);
      if (!world.reducedMotion || world.targetYaw !== null || world.targetPitch !== null) world.raf = requestAnimationFrame(animate);
    }
    world.draw = () => drawScene(performance.now());
    world.fit = resize;
    resize();
    world.walkerCurrent = randomWalkerPoint(true);
    world.walkerFrom = { ...world.walkerCurrent };
    world.walkerTo = { ...world.walkerCurrent };
    world.walkerPauseUntil = performance.now() + 750;
    world.walkerResting = true;
    drawScene(performance.now());
    world.walkerRaf = requestAnimationFrame(updateWalker);
    if (!world.reducedMotion) world.raf = requestAnimationFrame(animate);
  }

  function renderPlanes(items) {
    const wrapper = document.createElement('div');
    wrapper.className = 'planes-view';
    const defaultNotes = { ARTS: 'INSTALLATION · VISUAL PERFORMANCE', CURATORIAL: 'EXHIBITIONS · PROGRAMS', COMMERCIAL: 'GRAPHIC · IMMERSIVE · FILM' };
    const planeNames = ['X · Y', 'X · Z', 'Z · Y'];
    const planes = categories.map((category, index) => ({
      category: category.id,
      name: category.name || category.id,
      note: defaultNotes[category.id] || 'WORKS · DOCUMENTATION',
      plane: planeNames[index % planeNames.length]
    }));
    planes.forEach((plane, planeIndex) => {
      const entries = items.filter(work => work.category === plane.category);
      const section = document.createElement('section');
      section.className = 'plane-panel';
      const title = document.createElement('h3');
      title.textContent = plane.plane;
      const label = document.createElement('div');
      label.className = 'plane-categories';
      label.textContent = String(planeIndex + 1).padStart(2, '0') + ' → ' + plane.name + ' / ' + plane.note;
      const markers = document.createElement('div');
      markers.className = 'plane-markers';
      entries.forEach(work => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'plane-dot';
        button.dataset.workId = work.id;
        button.title = work.title;
        button.setAttribute('aria-label', 'Select ' + work.title);
        button.setAttribute('aria-pressed', String(work.id === selectedId));
        button.textContent = codeFor(work);
        attachWorkEvents(button, work);
        markers.appendChild(button);
      });
      section.append(title, label, markers);
      wrapper.appendChild(section);
    });
    stageContent.appendChild(wrapper);
  }

  function renderVenn(items) {
    const wrapper = document.createElement('div');
    wrapper.className = 'venn-view';
    const classicVenn = categories.length === 3 && ['ARTS', 'CURATORIAL', 'COMMERCIAL'].every(id => categories.some(category => category.id === id));
    if (!classicVenn) wrapper.classList.add('multi-venn');
    const circleClasses = { ARTS: 'arts-circle', CURATORIAL: 'curatorial-circle', COMMERCIAL: 'commercial-circle' };
    const names = categories.map(category => ({
      category: category.id,
      name: category.name || category.id,
      className: classicVenn ? circleClasses[category.id] : ''
    }));
    names.forEach(group => {
      const circle = document.createElement('section');
      circle.className = 'venn-circle' + (group.className ? ' ' + group.className : '');
      const heading = document.createElement('h3');
      heading.textContent = group.name;
      const markers = document.createElement('div');
      markers.className = 'venn-items';
      items.filter(work => work.category === group.category).forEach(work => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'venn-item';
        button.dataset.workId = work.id;
        button.title = work.title;
        button.setAttribute('aria-label', 'Select ' + work.title);
        button.setAttribute('aria-pressed', String(work.id === selectedId));
        button.textContent = codeFor(work);
        attachWorkEvents(button, work);
        markers.appendChild(button);
      });
      circle.append(heading, markers);
      wrapper.appendChild(circle);
    });
    stageContent.appendChild(wrapper);
  }

  function renderTable(items) {
    const wrapper = document.createElement('div');
    wrapper.className = 'table-view';
    const table = document.createElement('table');
    table.className = 'work-table';
    table.innerHTML = '<thead><tr><th>#</th><th>TITLE</th><th>FIELD</th><th>KIND</th><th>YEAR</th></tr></thead>';
    const tbody = document.createElement('tbody');
    items.forEach(work => {
      const row = document.createElement('tr');
      const cells = [codeFor(work), '', categoryName(work.category), work.label, work.year];
      cells.forEach((value, i) => {
        const cell = document.createElement('td');
        if (i === 1) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'table-select';
          button.dataset.workId = work.id;
          button.setAttribute('aria-pressed', String(work.id === selectedId));
          button.textContent = work.title;
          attachWorkEvents(button, work);
          cell.appendChild(button);
        } else cell.textContent = value;
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    wrapper.appendChild(table);
    stageContent.appendChild(wrapper);
  }

  function renderRogue(items) {
    const wrapper = document.createElement('div');
    wrapper.className = 'rogue-view';
    const map = document.createElement('div');
    map.className = 'rogue-map';
    map.tabIndex = 0;
    map.setAttribute('role', 'application');
    map.setAttribute('aria-label', 'Museum map. Use arrow keys or WASD to move, then Enter to open the selected work.');
    ['room-one', 'room-two', 'room-three', 'room-four'].forEach(name => {
      const room = document.createElement('span');
      room.className = 'rogue-room ' + name;
      room.setAttribute('aria-hidden', 'true');
      map.appendChild(room);
    });
    const playerMarker = document.createElement('span');
    playerMarker.className = 'rogue-you';
    playerMarker.textContent = '@';
    playerMarker.setAttribute('aria-label', 'You are here');
    map.appendChild(playerMarker);
    items.forEach((work, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rogue-work';
      button.dataset.workId = work.id;
      button.title = work.title;
      button.setAttribute('aria-label', codeFor(work) + ' ' + work.title);
      button.setAttribute('aria-pressed', String(work.id === selectedId));
      button.textContent = codeFor(work).slice(-1);
      const col = 3 + (i % 5) * 5;
      const row = 2 + Math.floor(i / 5) * 2;
      button.style.gridColumn = String(col);
      button.style.gridRow = String(row);
      button.addEventListener('mouseenter', () => selectWork(work, false));
      button.addEventListener('focus', () => selectWork(work, false));
      button.addEventListener('click', event => {
        event.stopPropagation();
        const now = Date.now();
        if (lastTap.id === work.id && now - lastTap.time < 850) openDetails(work);
        else { selectWork(work); addLog('TAP AGAIN TO OPEN ' + codeFor(work)); }
        lastTap = { id: work.id, time: now };
      });
      button.addEventListener('dblclick', event => { event.preventDefault(); openDetails(work); });
      map.appendChild(button);
    });
    const note = document.createElement('p');
    note.className = 'rogue-map-note';
    note.textContent = 'CLICK TO WALK · WALK NEAR A MARKER · ENTER TO READ';
    wrapper.append(map, note);
    playerMarker.style.gridColumn = String(player.x + 1);
    playerMarker.style.gridRow = String(player.y + 1);
    map.addEventListener('click', event => {
      const rect = map.getBoundingClientRect();
      player.x = Math.max(1, Math.min(27, Math.floor((event.clientX - rect.left) / rect.width * 29)));
      player.y = Math.max(1, Math.min(13, Math.floor((event.clientY - rect.top) / rect.height * 15)));
      playerMarker.style.gridColumn = String(player.x + 1);
      playerMarker.style.gridRow = String(player.y + 1);
      turns += 1;
      $('#stat-turns').textContent = String(turns).padStart(4, '0');
      addLog('WALKED TO ' + player.x + ' · ' + player.y);
    });
    stageContent.appendChild(wrapper);
  }

  function renderStage() {
    const items = visibleWorks();
    document.body.classList.toggle('map-walker-active', mode === '3d');
    if (mapWorld && mapWorld.raf) cancelAnimationFrame(mapWorld.raf);
    if (mapWorld && mapWorld.walkerRaf) cancelAnimationFrame(mapWorld.walkerRaf);
    mapWorld = null;
    stageContent.replaceChildren();
    stageContent.className = 'stage-content view-' + mode;
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'stage-empty';
      empty.textContent = works.length ? 'NO WORKS IN THIS CATEGORY YET' : 'NO WORKS PUBLISHED YET';
      stageContent.appendChild(empty);
      $('#stage-hint').hidden = mode === 'table';
      $('#stage-controls').hidden = true;
      updateStatus();
      return;
    }
    if (mode === '3d') render3d(items);
    else if (mode === 'planes') renderPlanes(items);
    else if (mode === 'venn') renderVenn(items);
    else if (mode === 'table') renderTable(items);
    else renderRogue(items);
    const hint = $('#stage-hint');
    hint.hidden = mode === 'table';
    hint.textContent = mode === '3d' ? 'TAP THE MAP TO GUIDE THE WALKER · IT WANDERS WHEN IDLE · DRAG TO ROTATE · + / − TO ZOOM' : mode === 'rogue' ? 'ARROWS / WASD TO WALK · ENTER / Z / X TO OPEN' : 'CLICK A WORK TO READ';
    $('#stage-controls').hidden = mode !== '3d';
    updateStatus();
  }

  function renderAll() {
    renderFilters();
    renderIndex();
    renderStage();
    updateSelectedPanel();
  }

  function safeDetailUrl(value) {
    try {
      const url = new URL(value, location.href);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch (_) { return ''; }
  }

  function appendSafeRichHtml(target, value) {
    const allowed = new Set(['P', 'DIV', 'BR', 'STRONG', 'B', 'EM', 'I', 'UL', 'OL', 'LI', 'H3', 'BLOCKQUOTE', 'A', 'IMG']);
    const parsed = new DOMParser().parseFromString(String(value || ''), 'text/html');
    const copy = (source, parent) => Array.from(source.childNodes).forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) { parent.appendChild(document.createTextNode(node.textContent || '')); return; }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toUpperCase();
      if (!allowed.has(tag)) { copy(node, parent); return; }
      const clean = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = safeDetailUrl(node.getAttribute('href') || '');
        if (!href) { copy(node, parent); return; }
        clean.href = href;
        clean.target = '_blank';
        clean.rel = 'noopener noreferrer';
      }
      if (tag === 'IMG') {
        const src = safeDetailUrl(node.getAttribute('src') || '');
        if (!src) return;
        clean.src = src;
        clean.alt = node.getAttribute('alt') || '';
        clean.loading = 'lazy';
      }
      copy(node, clean);
      parent.appendChild(clean);
    });
    copy(parsed.body, target);
  }

  function renderDetailsContent(work) {
    const content = $('#detail-content');
    content.replaceChildren();
    if (work.cover && work.type !== 'videos') {
      const coverSrc = safeDetailUrl(work.cover);
      if (coverSrc) {
        const cover = document.createElement('img');
        cover.className = 'detail-cover';
        cover.src = coverSrc;
        cover.alt = work.title;
        content.appendChild(cover);
      }
    }
    const projectGallery = Array.isArray(work.gallery) ? work.gallery : [];
    if (work.type === 'images') {
      const grid = document.createElement('div');
      grid.className = 'detail-gallery';
      [...projectGallery, ...(work.archiveItems || [])].forEach(item => {
        const src = safeDetailUrl(item.src || item.url);
        if (!src) return;
        const figure = document.createElement('figure');
        const image = document.createElement('img');
        image.loading = 'lazy';
        image.src = src;
        image.alt = item.title || work.title;
        const caption = document.createElement('figcaption');
        caption.textContent = item.title || '';
        figure.append(image, caption);
        grid.appendChild(figure);
      });
      content.appendChild(grid);
    } else if (work.type === 'videos') {
      (work.archiveItems || []).forEach(item => {
        const href = safeDetailUrl(item.href || item.url);
        if (!href) return;
        const anchor = document.createElement('a');
        anchor.className = 'detail-video';
        anchor.href = href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        const src = safeDetailUrl(item.src || item.thumbnail);
        if (src) {
          const image = document.createElement('img');
          image.loading = 'lazy';
          image.src = src;
          image.alt = '';
          anchor.appendChild(image);
        }
        const title = document.createElement('span');
        title.textContent = (item.title || work.title) + ' ↗';
        anchor.appendChild(title);
        content.appendChild(anchor);
      });
    } else {
      if (work.bodyHtml) appendSafeRichHtml(content, work.bodyHtml);
      else {
        const lines = Array.isArray(work.details) && work.details.length ? work.details : (work.summary ? [work.summary] : []);
        lines.forEach(text => {
          const paragraph = document.createElement('p');
          paragraph.textContent = text;
          content.appendChild(paragraph);
        });
      }
      if (projectGallery.length) {
        const grid = document.createElement('div');
        grid.className = 'detail-gallery';
        projectGallery.forEach(item => {
          const src = safeDetailUrl(item.src);
          if (!src) return;
          const figure = document.createElement('figure');
          const image = document.createElement('img');
          image.loading = 'lazy';
          image.src = src;
          image.alt = item.title || work.title;
          const caption = document.createElement('figcaption');
          caption.textContent = item.title || '';
          figure.append(image, caption);
          grid.appendChild(figure);
        });
        content.appendChild(grid);
      }
    }
    (work.links || []).forEach(item => {
      const href = safeDetailUrl(item.href);
      if (!href) return;
      const anchor = document.createElement('a');
      anchor.className = 'media-link detail-link';
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = (item.title || 'Open link') + ' ↗';
      content.appendChild(anchor);
      content.appendChild(document.createElement('br'));
    });
  }

  function openDetails(work) {
    window.clearTimeout(openDetailsTimer);
    openDetailsTimer = 0;
    if (!work) return;
    selectWork(work, false);
    $('#detail-number').textContent = categoryName(work.category) + ' / ' + codeFor(work) + ' / ' + work.label;
    $('#detail-title').textContent = work.title;
    $('#detail-meta').textContent = work.meta || categoryName(work.category);
    const pageLink = $('#detail-page-link');
    if (work.sourcePath) {
      pageLink.href = work.sourcePath;
      pageLink.hidden = false;
    } else {
      pageLink.hidden = true;
    }
    renderDetailsContent(work);
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
    else dialog.setAttribute('open', 'open');
    addLog('OPENED ' + shortText(work.title.toUpperCase(), 45));
  }

  function applyOrbit() {
    if (!mapWorld || !mapWorld.canvas.isConnected) return;
    mapWorld.draw();
  }

  function movePlayer(dx, dy) {
    player.x = Math.max(1, Math.min(27, player.x + dx));
    player.y = Math.max(1, Math.min(13, player.y + dy));
    const marker = $('.rogue-you');
    if (marker) {
      marker.style.gridColumn = String(player.x + 1);
      marker.style.gridRow = String(player.y + 1);
    }
    turns += 1;
    $('#stat-turns').textContent = String(turns).padStart(4, '0');
    const near = visibleWorks().find((work, i) => {
      const col = 3 + (i % 5) * 5;
      const row = 2 + Math.floor(i / 5) * 2;
      return Math.abs(col - player.x) <= 1 && Math.abs(row - player.y) <= 1;
    });
    if (near) { selectWork(near, false); addLog('NEAR ' + codeFor(near) + ' / PRESS ENTER TO READ'); }
    else addLog('YOU WALKED / ROOM ' + player.x + ':' + player.y);
  }

  function changeView(nextMode) {
    mode = nextMode;
    document.querySelectorAll('.view-switch [data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === mode)));
    renderAll();
    addLog('VIEW / ' + views[mode]);
  }

  function setFilter(category) {
    activeCategory = category;
    document.querySelectorAll('.filter-list [data-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === category)));
    if (!visibleWorks().some(work => work.id === focusedId)) focusedId = '';
    if (!visibleWorks().some(work => work.id === selectedId)) {
      const next = visibleWorks()[0];
      selectedId = next ? next.id : '';
    }
    renderAll();
    addLog('FIELD / ' + (category === 'ALL' ? 'ALL' : categoryName(category)));
  }

  document.querySelectorAll('.view-switch [data-view]').forEach(button => button.addEventListener('click', () => changeView(button.dataset.view)));
  $('.filter-list').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (button) setFilter(button.dataset.filter);
  });
  $('#stage-controls').addEventListener('click', event => {
    const button = event.target.closest('[data-stage-action]');
    if (!button) return;
    event.preventDefault();
    if (button.dataset.stageAction === 'zoom-in') setZoom(zoom + .12);
    else if (button.dataset.stageAction === 'zoom-out') setZoom(zoom - .12);
    else resetOrbit();
  });
  $('#dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  viewport.addEventListener('pointerdown', event => {
    if (mode !== '3d' || event.target.closest('button')) return;
    dragMode = event.shiftKey || event.button === 2 ? 'pan' : 'orbit';
    dragState = { x: event.clientX, y: event.clientY, yaw: yaw, pitch: pitch, panX: panX, panY: panY };
    viewport.classList.add('is-manipulating');
    if (viewport.setPointerCapture) viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (!dragState || mode !== '3d') return;
    if (event.buttons === 0 && event.pointerType !== 'touch') {
      dragState = null;
      viewport.classList.remove('is-manipulating');
      return;
    }
    const dx = event.clientX - dragState.x;
    const dy = event.clientY - dragState.y;
    if (dragMode === 'pan') {
      panX = dragState.panX + dx;
      panY = dragState.panY + dy;
    } else {
      yaw = dragState.yaw + dx * .0042;
      pitch = Math.max(-1.12, Math.min(1.12, dragState.pitch + dy * .0033));
      if (mapWorld) { mapWorld.targetYaw = null; mapWorld.targetPitch = null; }
    }
    applyOrbit();
  });
  viewport.addEventListener('pointerup', event => {
    const wasTap = dragState && Math.hypot(event.clientX - dragState.x, event.clientY - dragState.y) < 7;
    dragState = null;
    viewport.classList.remove('is-manipulating');
    if (wasTap && mode === '3d' && !event.target.closest('button') && mapWorld && mapWorld.walkToScreen) {
      mapWorld.walkToScreen(event.clientX, event.clientY);
    }
  });
  viewport.addEventListener('pointercancel', () => { dragState = null; viewport.classList.remove('is-manipulating'); });
  viewport.addEventListener('contextmenu', event => { if (mode === '3d') event.preventDefault(); });
  viewport.addEventListener('wheel', event => {
    if (mode !== '3d' || (!event.ctrlKey && !event.metaKey)) return;
    event.preventDefault();
    setZoom(zoom - Math.sign(event.deltaY) * .1);
  }, { passive: false });
  viewport.addEventListener('click', event => {
    if (mode !== '3d' || event.target.closest('button')) return;
    viewport.focus();
  });
  viewport.addEventListener('dblclick', event => {
    if (mode !== '3d' || event.target.closest('button')) return;
    resetOrbit();
  });

  document.addEventListener('keydown', event => {
    if (dialog.open) {
      if (event.key === 'Escape' || event.key.toLowerCase() === 'b') dialog.close();
      return;
    }
    if (event.target.matches('input, textarea, select, [contenteditable=true]')) return;
    const key = event.key.toLowerCase();
    if (mode === 'rogue' && app.contains(event.target)) {
      const movement = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
      if (movement[key]) { event.preventDefault(); movePlayer(movement[key][0], movement[key][1]); return; }
      if (key === 'enter' || key === 'z' || key === 'x') { event.preventDefault(); openDetails(currentSelection()); return; }
    }
    if ((key === 'enter' || key === 'z' || key === 'x') && event.target === viewport) { event.preventDefault(); openDetails(currentSelection()); }
    if ((key === '+' || key === '=') && mode === '3d') { event.preventDefault(); setZoom(zoom + .12); }
    if ((key === '-' || key === '_') && mode === '3d') { event.preventDefault(); setZoom(zoom - .12); }
    if (event.target.closest && event.target.closest('.work-index-item') && key === 'enter') { event.preventDefault(); openDetails(currentSelection()); }
    if (key === 'escape' || key === 'b') { if (dialog.open) dialog.close(); }
  });

  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => { if (mode === '3d') renderStage(); }, 120);
  });

  window.showPortfolioWork = openDetails;

  async function init() {
    try {
      const data = await window.PortfolioData.load();
      categories = Array.isArray(data.categories) ? data.categories : window.PortfolioData.DEFAULT_CATEGORIES;
      works = Array.isArray(data.works) ? data.works : [];
      const requestedCategory = new URLSearchParams(location.search).get('category');
      activeCategory = requestedCategory && categories.some(category => category.id === requestedCategory)
        ? requestedCategory
        : ((categories[0] && categories[0].id) || 'ALL');
      renderFilters();
      selectedId = (works.find(work => work.type === 'project') || works[0] || {}).id || '';
      renderAll();
      addLog('READY / ' + works.length + ' WORKS / ' + (data.source === 'canonical' ? 'SHARED DATA' : 'ORIGINAL INDEX'));
      $('#stat-turns').textContent = '0000';
    } catch (error) {
      stageContent.innerHTML = '<p class="stage-loading">INDEX UNAVAILABLE · USE THE FULL PAGES BELOW</p>';
      addLog('INDEX UNAVAILABLE / FULL PAGE LINKS REMAIN BELOW');
      console.error(error);
    }
  }

  init();
})();

