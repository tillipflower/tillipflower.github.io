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
    categories.forEach(category => {
      const link = document.createElement('a');
      link.textContent = category.name || category.id;
      link.href = category.path ? '/' + cleanPath(category.path) : '/?category=' + encodeURIComponent(category.id);
      items.push(link);
    });
    if (contact) items.push(contact);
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

  function renderProject(work) {
    const article = textNode('article', 'project-block');
    article.appendChild(textNode('h2', 'project-title', work.title));
    article.appendChild(textNode('p', 'project-meta', work.meta || work.year || ''));
    const details = Array.isArray(work.details) && work.details.length ? work.details : (work.summary ? [work.summary] : []);
    details.forEach(line => article.appendChild(textNode('p', '', line)));
    addLinks(article, work.links);
    return article;
  }

  function renderImageArchive(work) {
    const section = textNode('section', 'image-gallery');
    section.appendChild(textNode('h2', 'project-title', work.title));
    const items = Array.isArray(work.archiveItems) ? work.archiveItems : [];
    items.forEach(item => {
      const src = safeUrl(item.src || item.url);
      if (!src) return;
      const figure = document.createElement('figure');
      const image = document.createElement('img');
      image.src = src;
      image.alt = item.title || work.title;
      image.loading = 'lazy';
      figure.appendChild(image);
      if (item.title) figure.appendChild(textNode('figcaption', '', item.title));
      section.appendChild(figure);
    });
    return section;
  }

  function renderVideoArchive(work) {
    const section = textNode('section', 'video-section');
    section.appendChild(textNode('h2', 'project-title', work.title));
    const grid = textNode('div', 'video-grid');
    (Array.isArray(work.archiveItems) ? work.archiveItems : []).forEach(item => {
      const href = safeUrl(item.href || item.url);
      if (!href) return;
      const card = textNode('article', 'video-card');
      const anchor = textNode('a', 'video-thumb', '');
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      const src = safeUrl(item.src || item.thumbnail);
      if (src) {
        const image = document.createElement('img');
        image.src = src;
        image.alt = item.title || '';
        image.loading = 'lazy';
        anchor.appendChild(image);
      }
      anchor.appendChild(textNode('span', '', '▶'));
      card.appendChild(anchor);
      card.appendChild(textNode('p', '', item.title || work.title));
      const watch = textNode('a', 'media-link', 'Watch video ↗');
      watch.href = href;
      watch.target = '_blank';
      watch.rel = 'noopener noreferrer';
      card.appendChild(watch);
      grid.appendChild(card);
    });
    section.appendChild(grid);
    return section;
  }

  function renderCategory(category, works) {
    const content = $('.page-content');
    if (!content) return;
    content.replaceChildren();
    content.classList.add('managed-category-page');
    content.appendChild(textNode('h1', 'page-title', category.name || category.id));

    const projects = works.filter(work => work.type === 'project');
    if (projects.length) {
      const timeline = textNode('section', 'timeline');
      timeline.appendChild(textNode('h2', 'category', 'PROJECTS'));
      projects.forEach(work => {
        const row = document.createElement('div');
        row.className = 'year-row';
        row.appendChild(textNode('span', '', work.year || '—'));
        const title = textNode('p', '', work.title);
        row.appendChild(title);
        timeline.appendChild(row);
      });
      content.appendChild(timeline);
      projects.forEach(work => content.appendChild(renderProject(work)));
    } else {
      content.appendChild(textNode('p', 'muted', 'ยังไม่มีผลงานในหมวดนี้'));
    }

    works.filter(work => work.type === 'images').forEach(work => content.appendChild(renderImageArchive(work)));
    works.filter(work => work.type === 'videos').forEach(work => content.appendChild(renderVideoArchive(work)));
  }

  function updateHomeWorkLists(data) {
    const home = $('.home-content');
    if (!home) return;
    home.querySelectorAll('.home-list').forEach(section => section.remove());
    (data.categories || []).forEach(category => {
      const projects = (data.works || []).filter(work => work.category === category.id && work.type === 'project');
      if (!projects.length) return;
      const section = textNode('section', 'home-list');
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
          entries.appendChild(textNode('p', '', work.title));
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
      if (data.source !== 'canonical') return;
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