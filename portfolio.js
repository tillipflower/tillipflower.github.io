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
    yaw = -8; pitch = 36; zoom = 1; panX = 0; panY = 0;
    const room = $('.spatial-room') || $('.map-scene');
    if (room) room.style.transformOrigin = '50% 50%';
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
      focusWorkCard(work);
      openDetails(work);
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
      category.textContent = categoryName(work.category) + ' · ' + work.label;
      button.append(number, title, category);
      attachWorkEvents(button, work);
      index.appendChild(button);
    });
  }

  function render3d(items) {
    const field = document.createElement('div');
    field.className = 'space-field map-field';
    const scene = document.createElement('div');
    scene.className = 'map-scene';
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'particle-map');
    svg.setAttribute('viewBox', '0 0 1200 700');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const palette = ['#174dff', '#b51cff', '#f124c8', '#f15a29', '#a4df00', '#10b8d7', '#ffbf00'];
    const randomFor = seedValue => {
      let seed = seedValue >>> 0;
      return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    };
    const addSvgElement = (tag, attributes) => {
      const element = document.createElementNS(svgNS, tag);
      Object.keys(attributes).forEach(key => element.setAttribute(key, attributes[key]));
      svg.appendChild(element);
      return element;
    };
    addSvgElement('path', { d: 'M 35 385 C 165 270 245 300 365 355 S 560 440 660 325 S 860 188 1000 285 S 1110 414 1180 330', fill: 'none', stroke: '#a9a9a9', 'stroke-width': '1', opacity: '.55' });
    addSvgElement('path', { d: 'M 70 180 C 280 70 310 625 575 530 S 910 130 1125 515', fill: 'none', stroke: '#c9c9c9', 'stroke-width': '1', opacity: '.5' });
    addSvgElement('path', { d: 'M 600 85 L 600 620 M 155 350 L 1050 350', fill: 'none', stroke: '#c6c6c6', 'stroke-width': '1', opacity: '.7' });
    addSvgElement('path', { d: 'M 590 350 L 610 350 M 600 340 L 600 360', fill: 'none', stroke: '#222', 'stroke-width': '2' });

    categories.forEach((category, categoryIndex) => {
      const random = randomFor(9031 + categoryIndex * 7919);
      const color = palette[categoryIndex % palette.length];
      const opacity = activeCategory === 'ALL' || activeCategory === category.id ? '.82' : '.14';
      const count = Math.max(110, Math.min(190, items.length * 10));
      const stream = document.createElementNS(svgNS, 'path');
      const offset = categoryIndex - (categories.length - 1) / 2;
      const y1 = 350 + offset * 74;
      const y2 = 350 - offset * 56;
      stream.setAttribute('d', 'M 45 ' + y1 + ' C 220 ' + (y1 - 150) + ' 320 ' + (y1 + 160) + ' 490 ' + (y1 + 28) + ' S 755 ' + (y2 - 145) + ' 900 ' + y2 + ' S 1070 ' + (y2 + 125) + ' 1180 ' + (y2 - 18));
      stream.setAttribute('fill', 'none');
      stream.setAttribute('stroke', color);
      stream.setAttribute('stroke-width', '1');
      stream.setAttribute('opacity', activeCategory === 'ALL' || activeCategory === category.id ? '.17' : '.035');
      svg.appendChild(stream);
      for (let index = 0; index < count; index += 1) {
        const u = random();
        const x = 30 + u * 1140;
        const curve = y1 + Math.sin(u * Math.PI * 2.2 + categoryIndex * .7) * 96 + Math.sin(u * Math.PI * 5.1 + categoryIndex) * 31;
        const noise = (random() + random() + random() - 1.5) * 122;
        const circle = document.createElementNS(svgNS, random() > .91 ? 'rect' : 'circle');
        const radius = .8 + random() * 2.4;
        if (circle.tagName.toLowerCase() === 'rect') {
          circle.setAttribute('x', String(x));
          circle.setAttribute('y', String(curve + noise));
          circle.setAttribute('width', String(radius * 2));
          circle.setAttribute('height', String(radius * 2));
        } else {
          circle.setAttribute('cx', String(x));
          circle.setAttribute('cy', String(curve + noise));
          circle.setAttribute('r', String(radius));
        }
        circle.setAttribute('fill', color);
        circle.setAttribute('opacity', String((.23 + random() * .7) * (opacity === '.82' ? 1 : .32)));
        svg.appendChild(circle);
      }
      if (categoryIndex < 5) {
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', String(570));
        label.setAttribute('y', String(118 + categoryIndex * 25));
        label.setAttribute('fill', color);
        label.setAttribute('font-size', '12');
        label.setAttribute('font-family', 'Inconsolata, monospace');
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('opacity', opacity);
        label.textContent = category.name || category.id;
        svg.appendChild(label);
      }
    });
    scene.appendChild(svg);
    const columns = viewport.clientWidth < 620 ? 3 : 5;
    const rows = Math.ceil(items.length / columns);
    items.forEach((work, index) => {
      const holder = workNode(work, 'node-position map-position');
      const column = index % columns;
      const row = Math.floor(index / columns);
      const left = 7 + (column + .5) * 86 / columns + (row % 2 ? 2 : -2);
      const top = 20 + (row + .52) * 60 / Math.max(1, rows) + Math.sin(index * 1.7) * 3.3;
      holder.style.left = left + '%';
      holder.style.top = top + '%';
      holder.style.setProperty('--node-order', String(20 + row));
      holder.style.setProperty('--node-delay', Math.min(index * 28, 500) + 'ms');
      if (work.id === focusedId) holder.classList.add('is-focused');
      scene.appendChild(holder);
    });
    field.appendChild(scene);
    stageContent.appendChild(field);
    applyOrbit();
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
    hint.textContent = mode === '3d' ? 'DRAG TO PAN · CLICK A WORK TO READ · + / − TO ZOOM' : mode === 'rogue' ? 'ARROWS / WASD TO WALK · ENTER / Z / X TO OPEN' : 'CLICK A WORK TO READ';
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
    const room = $('.spatial-room');
    if (!room) {
      const map = $('.map-scene');
      if (!map) return;
      map.style.transform = 'translate3d(' + panX + 'px,' + panY + 'px,0) scale(' + zoom + ')';
      document.querySelectorAll('.map-position').forEach((holder, index) => {
        holder.classList.remove('is-back-side', 'is-occluded');
        holder.style.setProperty('--focus-x', '0px');
        holder.style.setProperty('--focus-y', '0px');
        holder.style.setProperty('--focus-z', '0px');
        const selected = holder.classList.contains('is-focused');
        holder.style.zIndex = String(selected ? 7000 : 20 + index);
        holder.style.transform = 'translate(-50%,-50%) scale(' + (selected ? '1.07' : '1') + ')';
      });
      return;
    }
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
    if (mode !== '3d' || event.target.closest('button') || event.pointerType === 'touch') return;
    dragMode = 'pan';
    dragState = { x: event.clientX, y: event.clientY, yaw: yaw, pitch: pitch, panX: panX, panY: panY };
    viewport.classList.add('is-manipulating');
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (!dragState || mode !== '3d') return;
    if (event.buttons === 0) {
      dragState = null;
      viewport.classList.remove('is-manipulating');
      return;
    }
    if (dragMode === 'pan') {
      panX = dragState.panX + event.clientX - dragState.x;
      panY = dragState.panY + event.clientY - dragState.y;
    } else {
      panX = dragState.panX + event.clientX - dragState.x;
      panY = dragState.panY + event.clientY - dragState.y;
    }
    applyOrbit();
  });
  viewport.addEventListener('pointerup', () => { dragState = null; viewport.classList.remove('is-manipulating'); });
  viewport.addEventListener('pointercancel', () => { dragState = null; viewport.classList.remove('is-manipulating'); });
  viewport.addEventListener('contextmenu', event => { if (mode === '3d') event.preventDefault(); });
  viewport.addEventListener('wheel', event => {
    if (mode !== '3d' || (!event.ctrlKey && !event.metaKey)) return;
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const room = $('.spatial-room');
    if (room) {
      const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width - 0.05) / 0.9 * 100));
      const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height - 0.03) / 0.94 * 100));
      room.style.transformOrigin = x + '% ' + y + '%';
    }
    setZoom(zoom - Math.sign(event.deltaY) * .1);
    applyOrbit();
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

