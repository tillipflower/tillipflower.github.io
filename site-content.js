(() => {
  const helper = window.PortfolioData;
  if (!helper) return;

  const $ = (selector, root) => (root || document).querySelector(selector);
  const cleanPath = value => String(value || '').replace(/^\/+/, '').replace(/\/+$/, '');
  const textNode = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text || '';
    return node;
  };

  function safeUrl(value) {
    if (!value) return '';
    try {
      const url = new URL(value, location.origin + '/');
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (_) { return ''; }
  }

  function updateNavigation(categories) {
    const menu = $('.menu');
    if (!menu) return;
    const existing = Array.from(menu.querySelectorAll('a'));
    const biography = existing.find(link => /biography/i.test(link.textContent) || /#biography/.test(link.getAttribute('href') || ''));
    const contact = existing.find(link => /contact/i.test(link.textContent) || /contact/i.test(link.getAttribute('href') || ''));
    const items = [];
    if (biography) items.push(biography);
    if (biography) biography.textContent = 'ABOUT';
    categories.forEach(category => {
      const link = document.createElement('a');
      link.textContent = category.name || category.id;
      link.href = '/?category=' + encodeURIComponent(category.id);
      link.dataset.category = category.id;
      const selected = new URLSearchParams(location.search).get('category') || ((currentCategory(categories) || {}).id || '');
      if (selected === category.id) { link.className = 'is-current'; link.setAttribute('aria-current', 'page'); }
      items.push(link);
    });
    if (contact) items.push(contact);
    const admin = document.createElement('a');
    admin.className = 'admin-plus';
    admin.href = '/admin/';
    admin.textContent = '+';
    admin.setAttribute('aria-label', 'Manage portfolio');
    items.push(admin);
    menu.replaceChildren(...items);
  }

  function addLinks(parent, links) {
    (links || []).forEach(item => {
      const href = safeUrl(item.href);
      if (!href) return;
      const link = textNode('a', 'media-link', (item.title || 'Open link') + ' ↗');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      parent.appendChild(link);
    });
  }

  const RICH_TAGS = new Set(['P', 'DIV', 'BR', 'STRONG', 'B', 'EM', 'I', 'UL', 'OL', 'LI', 'H3', 'BLOCKQUOTE', 'A', 'IMG']);
  function appendRichText(target, value) {
    const parsed = new DOMParser().parseFromString(String(value || ''), 'text/html');
    const copy = (source, parent) => Array.from(source.childNodes).forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) { parent.appendChild(document.createTextNode(node.textContent || '')); return; }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toUpperCase();
      if (!RICH_TAGS.has(tag)) { copy(node, parent); return; }
      const clean = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = safeUrl(node.getAttribute('href') || '');
        if (!href) { copy(node, parent); return; }
        clean.href = href;
        clean.target = '_blank';
        clean.rel = 'noopener noreferrer';
      }
      if (tag === 'IMG') {
        const src = safeUrl(node.getAttribute('src') || '');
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

  let sharedDialog = null;
  function ensureProjectDialog() {
    if (sharedDialog && sharedDialog.isConnected) return sharedDialog;
    sharedDialog = $('#project-dialog');
    if (sharedDialog) return sharedDialog;
    const dialog = document.createElement('dialog');
    dialog.id = 'shared-project-dialog';
    dialog.className = 'project-dialog';
    dialog.setAttribute('aria-labelledby', 'shared-project-title');
    const bar = document.createElement('div');
    bar.className = 'dialog-bar';
    const label = textNode('span', 'detail-meta', 'WORK / PORTFOLIO');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'CLOSE ×';
    close.setAttribute('aria-label', 'Close project details');
    close.addEventListener('click', () => dialog.close());
    bar.append(label, close);
    const title = textNode('h2', '', '');
    title.id = 'shared-project-title';
    const meta = textNode('p', 'detail-meta', '');
    const content = document.createElement('div');
    content.className = 'detail-content';
    dialog.append(bar, title, meta, content);
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    document.body.appendChild(dialog);
    sharedDialog = dialog;
    return dialog;
  }

  function showProject(work) {
    if (typeof window.showPortfolioWork === 'function') {
      window.showPortfolioWork(work);
      return;
    }
    const dialog = ensureProjectDialog();
    const label = dialog.querySelector('.dialog-bar span');
    const title = dialog.querySelector('h2');
    const metaNodes = dialog.querySelectorAll('.detail-meta');
    const meta = metaNodes[metaNodes.length - 1];
    const content = dialog.querySelector('.detail-content');
    label.textContent = (work.category || 'WORK') + ' / ' + (work.year || '');
    title.textContent = work.title || 'Untitled work';
    meta.textContent = work.meta || work.summary || '';
    content.replaceChildren();
    if (work.cover && work.type !== 'videos') {
      const src = safeUrl(work.cover);
      if (src) {
        const image = document.createElement('img');
        image.className = 'detail-cover';
        image.src = src;
        image.alt = work.title || '';
        content.appendChild(image);
      }
    }
    if (work.bodyHtml) appendRichText(content, work.bodyHtml);
    else {
      const lines = Array.isArray(work.details) && work.details.length ? work.details : (work.summary ? [work.summary] : []);
      lines.forEach(line => content.appendChild(textNode('p', '', line)));
    }
    if (work.type === 'videos') {
      (work.archiveItems || []).forEach(item => {
        const href = safeUrl(item.href || item.url);
        if (!href) return;
        const link = textNode('a', 'media-link', (item.title || work.title) + ' ↗');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        content.appendChild(link);
      });
    } else {
      const galleryItems = [...(work.gallery || []), ...(work.type === 'images' ? (work.archiveItems || []) : [])];
      if (galleryItems.length) {
        const grid = textNode('div', 'detail-gallery');
        galleryItems.forEach(item => {
          const src = safeUrl(item.src || item.url);
          if (!src) return;
          const figure = document.createElement('figure');
          const image = document.createElement('img');
          image.src = src;
          image.alt = item.title || work.title || '';
          image.loading = 'lazy';
          figure.appendChild(image);
          if (item.title) figure.appendChild(textNode('figcaption', '', item.title));
          grid.appendChild(figure);
        });
        content.appendChild(grid);
      }
    }
    addLinks(content, work.links);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', 'open');
  }

  function renderWorkCard(work, index) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'managed-work-card';
    card.setAttribute('aria-label', 'Read ' + (work.title || 'work'));
    const imageWrap = document.createElement('span');
    imageWrap.className = 'managed-work-image';
    const cover = safeUrl(work.cover || (work.archiveItems && work.archiveItems[0] && (work.archiveItems[0].src || work.archiveItems[0].thumbnail)));
    if (cover) {
      const image = document.createElement('img');
      image.src = cover;
      image.alt = '';
      image.loading = 'lazy';
      imageWrap.appendChild(image);
    } else {
      imageWrap.appendChild(textNode('span', 'managed-work-placeholder', work.type === 'videos' ? '▶' : '▧'));
    }
    const number = textNode('span', 'managed-work-number', String(index + 1).padStart(2, '0'));
    imageWrap.appendChild(number);
    const title = textNode('span', 'managed-work-title', work.title || 'Untitled work');
    const meta = textNode('span', 'managed-work-meta', (work.year || '—') + ' · ' + (work.label || work.type || 'PROJECT'));
    card.append(imageWrap, title, meta);
    card.addEventListener('click', () => showProject(work));
    return card;
  }

  function renderCategory(category, works) {
    const content = $('.page-content');
    if (!content) return;
    content.replaceChildren();
    content.classList.add('managed-category-page');
    content.appendChild(textNode('h1', 'page-title', category.name || category.id));
    const note = textNode('p', 'managed-page-note', 'SELECT A WORK TO READ');
    content.appendChild(note);
    if (works.length) {
      const grid = document.createElement('div');
      grid.className = 'managed-work-grid';
      works.forEach((work, index) => grid.appendChild(renderWorkCard(work, index)));
      content.appendChild(grid);
    } else {
      content.appendChild(textNode('p', 'muted', 'ยังไม่มีผลงานในหมวดนี้'));
    }
  }

  function updateHomeWorkLists(data) {
    const home = $('.home-content');
    if (!home) return;
    home.querySelectorAll('.home-list').forEach(section => section.remove());
    (data.categories || []).forEach(category => {
      const projects = (data.works || []).filter(work => work.category === category.id && work.type === 'project');
      if (!projects.length) return;
      const section = textNode('section', 'home-list dynamic-home-list');
      section.appendChild(textNode('h2', '', category.name || category.id));
      const byYear = new Map();
      projects.forEach(work => {
        const year = work.year || '—';
        if (!byYear.has(year)) byYear.set(year, []);
        byYear.get(year).push(work);
      });
      byYear.forEach((yearWorks, year) => {
        const row = textNode('div', 'year-row');
        row.appendChild(textNode('span', '', year));
        const entries = document.createElement('div');
        yearWorks.forEach(work => {
          const title = textNode('button', 'home-work-link', work.title);
          title.type = 'button';
          title.addEventListener('click', () => showProject(work));
          entries.appendChild(title);
          if (work.meta) entries.appendChild(textNode('small', '', work.meta));
        });
        row.appendChild(entries);
        section.appendChild(row);
      });
      home.appendChild(section);
    });
  }

  function currentCategory(categories) {
    const current = cleanPath(location.pathname);
    return categories.find(category => {
      if (!category.path) return false;
      const path = cleanPath(category.path);
      return current === path || current === path.replace(/\/index\.html$/i, '') || current === path.replace(/index\.html$/i, '');
    });
  }

  async function init() {
    try {
      const data = await helper.load();
      updateNavigation(data.categories || helper.DEFAULT_CATEGORIES);
      updateHomeWorkLists(data);
      const category = currentCategory(data.categories || []);
      if (!category) return;
      const works = (data.works || []).filter(work => work.category === category.id);
      renderCategory(category, works);
    } catch (error) {
      console.error('Portfolio content could not be loaded.', error);
    }
  }

  init();
})();