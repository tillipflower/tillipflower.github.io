(() => {
  const DEFAULT_CATEGORIES = [
    { id: 'ARTS', name: 'ARTS', path: 'arts/index.html' },
    { id: 'CURATORIAL', name: 'CURATORIAL', path: 'curatorial/index.html' },
    { id: 'COMMERCIAL', name: 'COMMERCIAL', path: 'commercial/index.html' }
  ];

  function absoluteUrl(value, base) {
    try { return new URL(value, new URL(base, location.href)).href; }
    catch (_) { return value || ''; }
  }

  function shortText(value, limit) {
    const text = (value || '').replace(/\s+/g, ' ').trim();
    return text.length > limit ? text.slice(0, limit - 1).trim() + '…' : text;
  }

  function yearFrom(value) {
    const match = String(value || '').match(/20\d{2}/);
    return match ? match[0] : '—';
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
      const anchor = card.querySelector('.video-thumb');
      const image = card.querySelector('img');
      const paragraph = card.querySelector('p');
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
      const heading = block.querySelector('h2');
      const title = heading ? heading.textContent.trim() : page.label + ' project ' + (i + 1);
      const paragraphs = Array.from(block.querySelectorAll('p')).map(p => p.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      const detailLines = paragraphs.filter(text => text && !/^watch on youtube|^see exhibition|^program|^more\s/i.test(text));
      const metaNode = block.querySelector('.project-meta, .location');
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
      id: page.category.toLowerCase() + '-image-archive',
      category: page.category,
      type: 'images',
      title: page.label + ' / Image archive',
      meta: images.length + ' ORIGINAL IMAGES',
      year: '—',
      summary: 'Browse the restored portfolio photographs and exhibition documentation.',
      details: [],
      links: [],
      cover: images[0].src,
      archiveItems: images,
      sourcePath: page.path,
      label: 'IMAGE ARCHIVE'
    });
    if (videos.length) entries.push({
      id: page.category.toLowerCase() + '-video-archive',
      category: page.category,
      type: 'videos',
      title: page.label + ' / Video archive',
      meta: videos.length + ' SELECTED VIDEOS',
      year: '—',
      summary: 'Open the original video previews and watch the projects on YouTube.',
      details: [],
      links: [],
      cover: videos[0].src,
      archiveItems: videos,
      sourcePath: page.path,
      label: 'VIDEO ARCHIVE'
    });
    return entries;
  }

  async function loadLegacyWorks(categories) {
    const sourceCategories = (categories || DEFAULT_CATEGORIES).filter(category => category.path);
    const groups = await Promise.all(sourceCategories.map(async category => {
      const path = String(category.path).replace(/^\/+/, '');
      const response = await fetch('/' + path, { cache: 'no-cache' });
      if (!response.ok) throw new Error('Could not load ' + path);
      return extractPage({
        category: category.id,
        label: category.name || category.id,
        path: path
      }, await response.text());
    }));
    return groups.flat();
  }

  async function load() {
    let stored = null;
    try {
      const response = await fetch('/data/portfolio.json?v=' + Date.now(), { cache: 'no-store' });
      if (response.ok) stored = await response.json();
    } catch (_) {}

    const categories = stored && Array.isArray(stored.categories) && stored.categories.length
      ? stored.categories
      : DEFAULT_CATEGORIES;
    const works = stored && Array.isArray(stored.works) ? stored.works : [];
    if (stored && (stored.initialized === true || works.length > 0)) {
      return {
        schemaVersion: stored.schemaVersion || 1,
        initialized: true,
        categories: categories,
        works: works,
        source: 'canonical'
      };
    }
    return {
      schemaVersion: 1,
      initialized: false,
      categories: categories,
      works: await loadLegacyWorks(categories),
      source: 'legacy'
    };
  }

  window.PortfolioData = {
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    extractPage: extractPage,
    loadLegacyWorks: loadLegacyWorks,
    load: load
  };
})();