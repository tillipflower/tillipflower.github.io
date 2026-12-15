(() => {
  const app = document.getElementById('portfolio-console');
  if (!app) return;

  const $ = (selector, root) => (root || document).querySelector(selector);
  const stageContent = $('#stage-content');
  const viewport = $('#gallery-viewport');
  const cursor = $('#portfolio-cursor');
  const index = $('#work-index');
  const log = $('#walk-log');
  const dialog = $('#project-dialog');
  const pages = [
    { category: 'ARTS', label: 'Arts', path: 'arts/index.html' },
    { category: 'CURATORIAL', label: 'Curatorial', path: 'curatorial/index.html' },
    { category: 'COMMERCIAL', label: 'Commercial', path: 'commercial/index.html' }
  ];
  const views = { '3d': 'SPATIAL INDEX', planes: 'PROJECT PLANES', venn: 'PROJECT FIELDS', table: 'FULL WORK INDEX', rogue: 'MUSEUM WALK' };
  let works = [];
  let mode = '3d';
  let activeCategory = 'ALL';
  let selectedId = '';
  let focusedId = '';
  let lastTap = { id: '', time: 0 };
  let seen = new Set();
  let turns = 0;
  let player = { x: 1, y: 12 };
  let yaw = -8;
  let pitch = 36;
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let dragMode = 'orbit';
  let dragState = null;
  let resizeTimer = 0;
  let orbitLinks = new Map();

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

  function visibleWorks() {
    return works.filter(work => activeCategory === 'ALL' || work.category === activeCategory);
  }

  function currentSelection() {
    return works.find(work => work.id === selectedId) || null;
  }

  function updateStatus() {
    $('#stat-works').textContent = String(works.length).padStart(2, '0');
    $('#stat-seen').textContent = String(seen.size).padStart(2, '0');
    $('#stat-view').textContent = mode === 'rogue' ? '1BIT' : mode.toUpperCase();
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
    $('#selected-kind').textContent = work.category + ' · ' + work.label;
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
    button.setAttribute('aria-label', 'Select ' + work.title + ', ' + work.category);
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
    field.textContent = work.category;
    button.append(title, field);
    attachWorkEvents(button, work);
    holder.appendChild(button);
    return holder;
  }

  function attachWorkEvents(button, work) {
    button.addEventListener('mouseenter', () => selectWork(work, false));
    button.addEventListener('focus', () => selectWork(work, false));
    button.addEventListener('click', () => {
      const now = Date.now();
      if (lastTap.id === work.id && now - lastTap.time < 850) openDetails(work);
      else { selectWork(work); focusWorkCard(work); addLog('BROUGHT ' + codeFor(work) + ' FORWARD / CLICK AGAIN TO OPEN'); }
      lastTap = { id: work.id, time: now };
    });
    button.addEventListener('dblclick', event => { event.preventDefault(); openDetails(work); });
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
      category.textContent = work.category + ' · ' + work.label;
      button.append(number, title, category);
      attachWorkEvents(button, work);
      index.appendChild(button);
    });
  }

  function render3d(items) {
    const field = document.createElement('div');
    field.className = 'space-field';
    const room = document.createElement('div');
    room.className = 'spatial-room';
    room.innerHTML = '<div class="sphere-shell" aria-hidden="true"><span class="sphere-ring ring-equator"></span><span class="sphere-ring ring-diagonal-a"></span><span class="sphere-ring ring-diagonal-b"></span></div><span class="space-label label-top">ARTS · CURATORIAL · COMMERCIAL</span><span class="space-label label-left">20 WORKS IN ORBIT</span><span class="space-label label-right">INSTALLATION · PERFORMANCE</span><span class="space-label label-bottom">PAST · PRESENT · FUTURE</span>';
    const width = Math.max(360, viewport.clientWidth);
    const height = Math.max(350, viewport.clientHeight);
    const roomWidth = width * 0.9;
    const roomHeight = height * 0.94;
    const centerX = roomWidth / 2;
    const centerY = roomHeight / 2;
    const sphereRadius = Math.min(roomWidth * 0.38, roomHeight * 0.38);
    room.querySelector('.sphere-shell').style.width = (sphereRadius * 2) + 'px';
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    orbitLinks = new Map();
    const routes = document.createElement('div');
    routes.classList.add('orbit-routes');
    routes.setAttribute('aria-hidden', 'true');
    const origin = document.createElement('span');
    origin.className = 'orbit-origin';
    origin.setAttribute('aria-hidden', 'true');
    origin.appendChild(document.createElement('i'));
    room.append(routes, origin);
    items.forEach((work, i) => {
      let seed = 2166136261;
      for (const character of work.id) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
      const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const sphereY = 1 - 2 * ((i + 0.5) / Math.max(1, items.length));
      const sphereRing = Math.sqrt(Math.max(0, 1 - sphereY * sphereY));
      const angle = i * goldenAngle + Math.PI / 4;
      const sphereX = Math.cos(angle) * sphereRing * sphereRadius;
      const sphereOffsetY = sphereY * sphereRadius;
      const sphereZ = Math.sin(angle) * sphereRing * sphereRadius;
      const holder = workNode(work, 'node-position');
      holder.style.setProperty('--node-x', 'calc(50% + ' + sphereX + 'px)');
      holder.style.setProperty('--node-y', 'calc(50% + ' + sphereOffsetY + 'px)');
      holder.style.setProperty('--node-z', sphereZ + 'px');
      holder.dataset.sphereX = String(sphereX);
      holder.dataset.sphereY = String(sphereOffsetY);
      holder.dataset.sphereZ = String(sphereZ);
      holder.style.setProperty('--node-delay', Math.min(i * 45, 700) + 'ms');
      holder.style.setProperty('--float-duration', (5.6 + random() * 2.8) + 's');
      holder.style.setProperty('--float-delay', (-random() * 5) + 's');
      holder.style.setProperty('--card-tilt', (((random() * 2) - 1) * 2.2) + 'deg');
      holder.style.setProperty('--float-x', (((random() * 2) - 1) * 8) + 'px');
      if (work.id === focusedId) holder.classList.add('is-focused');
      const link = document.createElement('div');
      link.className = 'orbit-link' + (work.id === selectedId ? ' is-selected' : '');
      link.dataset.workId = work.id;
      routes.appendChild(link);
      orbitLinks.set(work.id, { element: link, x: sphereX, y: sphereOffsetY, z: sphereZ, centerX: centerX, centerY: centerY });
      const drift = document.createElement('div');
      drift.className = 'node-drift';
      const float = document.createElement('div');
      float.className = 'node-float';
      float.appendChild(holder.firstElementChild);
      drift.appendChild(float);
      holder.appendChild(drift);
      room.appendChild(holder);
    });
    field.appendChild(room);
    stageContent.appendChild(field);
    applyOrbit();
  }

  function renderPlanes(items) {
    const wrapper = document.createElement('div');
    wrapper.className = 'planes-view';
    const planes = [
      { category: 'ARTS', note: 'INSTALLATION · VISUAL PERFORMANCE', plane: 'X · Y' },
      { category: 'CURATORIAL', note: 'EXHIBITIONS · PROGRAMS', plane: 'X · Z' },
      { category: 'COMMERCIAL', note: 'GRAPHIC · IMMERSIVE · FILM', plane: 'Z · Y' }
    ];
    planes.forEach((plane, planeIndex) => {
      const entries = items.filter(work => work.category === plane.category);
      const section = document.createElement('section');
      section.className = 'plane-panel';
      const title = document.createElement('h3');
      title.textContent = plane.plane;
      const label = document.createElement('div');
      label.className = 'plane-categories';
      label.textContent = String(planeIndex + 1).padStart(2, '0') + ' → ' + plane.category + ' / ' + plane.note;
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
    const names = [
      { category: 'ARTS', className: 'arts-circle' },
      { category: 'CURATORIAL', className: 'curatorial-circle' },
      { category: 'COMMERCIAL', className: 'commercial-circle' }
    ];
    names.forEach(group => {
      const circle = document.createElement('section');
      circle.className = 'venn-circle ' + group.className;
      const heading = document.createElement('h3');
      heading.textContent = group.category;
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
      const cells = [codeFor(work), '', work.category, work.label, work.year];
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
    stageContent.replaceChildren();
    stageContent.className = 'stage-content view-' + mode;
    viewport.classList.toggle('cursor-enabled', mode === '3d');
    if (mode !== '3d') {
      cursor.classList.remove('is-visible', 'is-dragging', 'is-open');
      viewport.classList.remove('cursor-visible');
    }
    if (mode === '3d') render3d(items);
    else if (mode === 'planes') renderPlanes(items);
    else if (mode === 'venn') renderVenn(items);
    else if (mode === 'table') renderTable(items);
    else renderRogue(items);
    const hint = $('#stage-hint');
    hint.hidden = mode === 'table';
    hint.textContent = mode === '3d' ? 'DRAG ORBIT · SHIFT / RIGHT PAN · SCROLL ZOOM · DOUBLE CLICK EMPTY TO RESET' : mode === 'rogue' ? 'ARROWS / WASD TO WALK · ENTER / Z / X TO OPEN' : 'HOVER TO PREVIEW · CLICK TWICE TO OPEN';
    updateStatus();
  }

  function renderAll() {
    renderIndex();
    renderStage();
    updateSelectedPanel();
  }

  function renderDetailsContent(work) {
    const content = $('#detail-content');
    content.replaceChildren();
    if (work.cover && work.type !== 'videos') {
      const cover = document.createElement('img');
      cover.className = 'detail-cover';
      cover.src = work.cover;
      cover.alt = work.title;
      content.appendChild(cover);
    }
    if (work.type === 'images') {
      const grid = document.createElement('div');
      grid.className = 'detail-gallery';
      work.archiveItems.forEach(item => {
        const figure = document.createElement('figure');
        const image = document.createElement('img');
        image.loading = 'lazy';
        image.src = item.src;
        image.alt = item.title;
        const caption = document.createElement('figcaption');
        caption.textContent = item.title;
        figure.append(image, caption);
        grid.appendChild(figure);
      });
      content.appendChild(grid);
    } else if (work.type === 'videos') {
      work.archiveItems.forEach(item => {
        const anchor = document.createElement('a');
        anchor.className = 'detail-video';
        anchor.href = item.href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        const image = document.createElement('img');
        image.loading = 'lazy';
        image.src = item.src;
        image.alt = '';
        const title = document.createElement('span');
        title.textContent = item.title + ' ↗';
        anchor.append(image, title);
        content.appendChild(anchor);
      });
    } else {
      work.details.forEach(text => {
        const paragraph = document.createElement('p');
        paragraph.textContent = text;
        content.appendChild(paragraph);
      });
      work.links.forEach(item => {
        const anchor = document.createElement('a');
        anchor.className = 'media-link detail-link';
        anchor.href = item.href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.textContent = item.title + ' ↗';
        content.appendChild(anchor);
        content.appendChild(document.createElement('br'));
      });
    }
  }

  function openDetails(work) {
    if (!work) return;
    selectWork(work, false);
    $('#detail-number').textContent = work.category + ' / ' + codeFor(work) + ' / ' + work.label;
    $('#detail-title').textContent = work.title;
    $('#detail-meta').textContent = work.meta || work.category;
    $('#detail-page-link').href = work.sourcePath;
    renderDetailsContent(work);
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
    else dialog.setAttribute('open', 'open');
    addLog('OPENED ' + shortText(work.title.toUpperCase(), 45));
  }

  function applyOrbit() {
    const room = $('.spatial-room');
    if (!room) return;
    room.style.transform = 'translate3d(' + panX + 'px,' + panY + 'px,0) rotateX(' + pitch + 'deg) rotateZ(' + yaw + 'deg) scale(' + zoom + ')';
    const yawRad = yaw * Math.PI / 180;
    const pitchRad = pitch * Math.PI / 180;
    const focusDistance = 150;
    const focusedOffsets = new Map();
    const cameraDepths = new Map();
    document.querySelectorAll('.node-position').forEach(holder => {
      holder.classList.remove('is-occluded');
      const x = Number(holder.dataset.sphereX || 0);
      const y = Number(holder.dataset.sphereY || 0);
      const z = Number(holder.dataset.sphereZ || 0);
      const isFocused = holder.classList.contains('is-focused');
      const baseCameraY = Math.sin(yawRad) * x + Math.cos(yawRad) * y;
      const baseCameraDepth = Math.sin(pitchRad) * baseCameraY + Math.cos(pitchRad) * z;
      const distance = isFocused ? Math.max(85, Math.min(280, focusDistance - baseCameraDepth)) : 0;
      const focusX = Math.sin(yawRad) * Math.sin(pitchRad) * distance;
      const focusY = Math.cos(yawRad) * Math.sin(pitchRad) * distance;
      const focusZ = Math.cos(pitchRad) * distance;
      holder.classList.toggle('is-back-side', !isFocused && baseCameraDepth < -10);
      holder.style.setProperty('--focus-x', focusX + 'px');
      holder.style.setProperty('--focus-y', focusY + 'px');
      holder.style.setProperty('--focus-z', focusZ + 'px');
      const pointX = x + focusX;
      const pointY = y + focusY;
      const pointZ = z + focusZ;
      const cameraY = Math.sin(yawRad) * pointX + Math.cos(yawRad) * pointY;
      const cameraDepth = Math.sin(pitchRad) * cameraY + Math.cos(pitchRad) * pointZ;
      holder.style.zIndex = String(Math.round(cameraDepth * 10 + 3000));
      const billboard = $('.node-drift', holder);
      if (billboard) billboard.style.transform = 'rotateZ(' + (-yaw) + 'deg) rotateX(' + (-pitch) + 'deg)';
      const workId = holder.querySelector('.work-node')?.dataset.workId;
      focusedOffsets.set(workId, { x: focusX, y: focusY, z: focusZ, active: isFocused });
      cameraDepths.set(workId, cameraDepth);
    });
    orbitLinks.forEach((linkData, id) => {
      const focus = focusedOffsets.get(id) || { x: 0, y: 0, z: 0 };
      const dx = linkData.x + focus.x;
      const dy = linkData.y + focus.y;
      const dz = linkData.z + focus.z;
      const length = Math.hypot(dx, dy, dz) || 1;
      const angleZ = Math.atan2(dy, dx);
      const angleY = Math.asin(Math.max(-1, Math.min(1, -dz / length)));
      const cameraY = Math.sin(yawRad) * dx + Math.cos(yawRad) * dy;
      const cameraDepth = Math.sin(pitchRad) * cameraY + Math.cos(pitchRad) * dz;
      linkData.element.classList.toggle('is-back-side', !focus.active && cameraDepth < -10);
      linkData.element.style.left = linkData.centerX + 'px';
      linkData.element.style.top = linkData.centerY + 'px';
      linkData.element.style.width = length + 'px';
      linkData.element.style.transform = 'rotateZ(' + angleZ + 'rad) rotateY(' + angleY + 'rad)';
      linkData.element.style.zIndex = String(Math.round(cameraDepth * 5 + 1000));
    });
    const viewportRect = viewport.getBoundingClientRect();
    const projectedCards = Array.from(document.querySelectorAll('.node-position'))
      .filter(holder => !holder.classList.contains('is-back-side'))
      .map(holder => {
        const workId = holder.querySelector('.work-node')?.dataset.workId;
        return { holder, workId, rect: holder.getBoundingClientRect(), depth: cameraDepths.get(workId) || 0, focused: Boolean(focusedOffsets.get(workId)?.active) };
      })
      .sort((a, b) => Number(b.focused) - Number(a.focused) || b.depth - a.depth);
    const visibleRects = [];
    const occludedIds = new Set();
    projectedCards.forEach(card => {
      const centerX = card.rect.left + card.rect.width / 2;
      const centerY = card.rect.top + card.rect.height / 2;
      const insideViewport = centerX >= viewportRect.left && centerX <= viewportRect.right && centerY >= viewportRect.top && centerY <= viewportRect.bottom;
      const covered = visibleRects.some(rect => centerX >= rect.left && centerX <= rect.right && centerY >= rect.top && centerY <= rect.bottom);
      if (!card.focused && (!insideViewport || covered)) {
        card.holder.classList.add('is-occluded');
        occludedIds.add(card.workId);
      } else visibleRects.push(card.rect);
    });
    orbitLinks.forEach((linkData, id) => linkData.element.classList.toggle('is-occluded', occludedIds.has(id)));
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
    addLog('FIELD / ' + category);
  }

  document.querySelectorAll('.view-switch [data-view]').forEach(button => button.addEventListener('click', () => changeView(button.dataset.view)));
  document.querySelectorAll('.filter-list [data-filter]').forEach(button => button.addEventListener('click', () => setFilter(button.dataset.filter)));
  $('#dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  viewport.addEventListener('pointerdown', event => {
    if (mode !== '3d' || event.target.closest('button')) return;
    dragMode = event.button === 1 || event.button === 2 || event.shiftKey ? 'pan' : 'orbit';
    dragState = { x: event.clientX, y: event.clientY, yaw: yaw, pitch: pitch, panX: panX, panY: panY };
    viewport.classList.add('is-manipulating');
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (!dragState || mode !== '3d') return;
    if (event.buttons === 0) {
      dragState = null;
      viewport.classList.remove('is-manipulating');
      cursor.classList.remove('is-dragging');
      return;
    }
    if (dragMode === 'pan') {
      panX = dragState.panX + event.clientX - dragState.x;
      panY = dragState.panY + event.clientY - dragState.y;
    } else {
      yaw = dragState.yaw + (event.clientX - dragState.x) * 0.22;
      pitch = Math.max(28, Math.min(78, dragState.pitch - (event.clientY - dragState.y) * 0.18));
    }
    applyOrbit();
  });
  viewport.addEventListener('pointerup', () => { dragState = null; viewport.classList.remove('is-manipulating'); });
  viewport.addEventListener('pointercancel', () => { dragState = null; viewport.classList.remove('is-manipulating'); });
  viewport.addEventListener('contextmenu', event => { if (mode === '3d') event.preventDefault(); });
  viewport.addEventListener('wheel', event => {
    if (mode !== '3d') return;
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const room = $('.spatial-room');
    if (room) {
      const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width - 0.05) / 0.9 * 100));
      const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height - 0.03) / 0.94 * 100));
      room.style.transformOrigin = x + '% ' + y + '%';
    }
    zoom = Math.max(.55, Math.min(1.85, zoom - Math.sign(event.deltaY) * .1));
    applyOrbit();
  }, { passive: false });
  viewport.addEventListener('click', event => {
    if (mode !== '3d' || event.target.closest('button')) return;
    viewport.focus();
  });
  viewport.addEventListener('dblclick', event => {
    if (mode !== '3d' || event.target.closest('button')) return;
    yaw = -8; pitch = 36; zoom = 1; panX = 0; panY = 0;
    const room = $('.spatial-room');
    if (room) room.style.transformOrigin = '50% 50%';
    applyOrbit();
    addLog('VIEW / RESET TO CENTER');
  });

  const cursorState = { x: 0, y: 0, targetX: 0, targetY: 0, frame: 0, speed: 0, lastPointerX: null, lastPointerY: null, lastPointerTime: 0 };
  function applyCursorMotion() {
    const speed = cursorState.speed;
    cursor.style.setProperty('--cursor-speed', speed.toFixed(3));
    cursor.style.setProperty('--cursor-stretch-x', (1 + speed * .48).toFixed(3));
    cursor.style.setProperty('--cursor-stretch-y', (1 - speed * .12).toFixed(3));
    cursor.style.setProperty('--cursor-tail-width', (18 + speed * 24) + 'px');
    cursor.style.setProperty('--cursor-tail-height', (5 + speed * 4) + 'px');
    cursor.style.setProperty('--cursor-tail-opacity', (.3 + speed * .65).toFixed(3));
  }
  function moveCursor() {
    cursorState.x += (cursorState.targetX - cursorState.x) * 0.3;
    cursorState.y += (cursorState.targetY - cursorState.y) * 0.3;
    cursorState.speed *= .88;
    applyCursorMotion();
    cursor.style.transform = 'translate3d(' + cursorState.x + 'px,' + cursorState.y + 'px,0)';
    if (Math.abs(cursorState.targetX - cursorState.x) + Math.abs(cursorState.targetY - cursorState.y) > 0.2 || cursorState.speed > 0.012) {
      cursorState.frame = requestAnimationFrame(moveCursor);
    } else cursorState.frame = 0;
  }
  viewport.addEventListener('pointermove', event => {
    if (mode !== '3d' || event.pointerType === 'touch') return;
    const rect = viewport.getBoundingClientRect();
    cursorState.targetX = event.clientX - rect.left;
    cursorState.targetY = event.clientY - rect.top;
    const now = performance.now();
    if (cursorState.lastPointerX !== null) {
      const dx = event.clientX - cursorState.lastPointerX;
      const dy = event.clientY - cursorState.lastPointerY;
      const distance = Math.hypot(dx, dy);
      const elapsed = Math.max(8, now - cursorState.lastPointerTime);
      if (distance > 0) {
        cursorState.speed = Math.min(1, distance / elapsed / 2.1);
        cursor.style.setProperty('--cursor-angle', (Math.atan2(dy, dx) * 180 / Math.PI) + 'deg');
        applyCursorMotion();
      }
    }
    cursorState.lastPointerX = event.clientX;
    cursorState.lastPointerY = event.clientY;
    cursorState.lastPointerTime = now;
    if (!cursorState.frame) cursorState.frame = requestAnimationFrame(moveCursor);
    viewport.classList.add('cursor-visible');
    cursor.classList.add('is-visible');
    const overWork = Boolean(event.target.closest('.work-node'));
    cursor.classList.toggle('is-open', overWork);
    cursor.querySelector('.cursor-label').textContent = overWork ? 'OPEN' : dragState ? (dragMode === 'pan' ? 'PAN' : 'ROTATE') : 'ORBIT';
  });
  viewport.addEventListener('pointerdown', event => {
    if (mode !== '3d' || event.pointerType === 'touch') return;
    cursor.classList.toggle('is-dragging', !event.target.closest('button'));
    cursor.querySelector('.cursor-label').textContent = event.target.closest('.work-node') ? 'OPEN' : dragMode === 'pan' ? 'PAN' : 'ROTATE';
  });
  viewport.addEventListener('pointerup', () => cursor.classList.remove('is-dragging'));
  viewport.addEventListener('pointercancel', () => cursor.classList.remove('is-dragging'));
  viewport.addEventListener('pointerleave', () => {
    cursor.classList.remove('is-visible', 'is-dragging', 'is-open');
    viewport.classList.remove('cursor-visible');
    cursorState.speed = 0;
    cursorState.lastPointerX = cursorState.lastPointerY = null;
    applyCursorMotion();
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
    if (event.target.closest && event.target.closest('.work-index-item') && key === 'enter') { event.preventDefault(); openDetails(currentSelection()); }
    if (key === 'escape' || key === 'b') { if (dialog.open) dialog.close(); }
  });

  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => { if (mode === '3d') renderStage(); }, 120);
  });

  async function init() {
    try {
      const responses = await Promise.all(pages.map(async page => {
        const response = await fetch(page.path, { cache: 'no-cache' });
        if (!response.ok) throw new Error('Could not load ' + page.path);
        return extractPage(page, await response.text());
      }));
      works = responses.flat();
      if (!works.length) throw new Error('No portfolio items found');
      selectedId = (works.find(work => work.type === 'project') || works[0]).id;
      renderAll();
      addLog('READY / ' + works.length + ' WORKS FROM THE ORIGINAL INDEX');
      $('#stat-turns').textContent = '0000';
    } catch (error) {
      stageContent.innerHTML = '<p class="stage-loading">INDEX UNAVAILABLE · USE THE FULL PAGES BELOW</p>';
      addLog('INDEX UNAVAILABLE / FULL PAGE LINKS REMAIN BELOW');
      console.error(error);
    }
  }

  init();
})();

