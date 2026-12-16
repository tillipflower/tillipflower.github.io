(() => {
  const $ = selector => document.querySelector(selector);
  const REPO = 'tillipflower/tillipflower.github.io';
  const DATA_PATH = 'data/portfolio.json';
  const API_URL = 'https://api.github.com/repos/' + REPO + '/contents/' + DATA_PATH;
  let categories = [];
  let works = [];
  let token = '';
  let selectedWorkId = '';
  let selectedCategoryId = '';
  let editingNewWork = false;
  let initialized = false;
  let baselinePublishedData = null;

  const deepCopy = value => JSON.parse(JSON.stringify(value));
  const categoryName = id => (categories.find(item => item.id === id) || {}).name || id || '—';
  const normalizeId = value => {
    const id = String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return id || 'CATEGORY_' + Date.now().toString().slice(-6);
  };
  const splitLines = value => String(value || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const parsePairs = value => splitLines(value).map(line => {
    const parts = line.split('|').map(part => part.trim());
    return parts;
  });

  function setStatus(message, kind) {
    const pill = $('#content-status');
    pill.textContent = message;
    pill.className = 'status-pill' + (kind ? ' is-' + kind : '');
    $('#publish-message').textContent = message;
  }

  function renderCategoryOptions() {
    const filter = $('#work-category-filter');
    const activeFilter = filter.value || 'ALL';
    filter.replaceChildren(new Option('ทุกหมวดหมู่', 'ALL'));
    categories.forEach(category => filter.appendChild(new Option(category.name, category.id)));
    filter.value = categories.some(category => category.id === activeFilter) ? activeFilter : 'ALL';

    const select = $('#work-category');
    const active = select.value;
    select.replaceChildren();
    categories.forEach(category => select.appendChild(new Option(category.name, category.id)));
    if (categories.some(category => category.id === active)) select.value = active;
  }

  function renderCategories() {
    const list = $('#category-list');
    list.replaceChildren();
    categories.forEach((category, index) => {
      const row = document.createElement('li');
      row.className = 'category-row';
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'category-select';
      choose.textContent = category.name + ' · ' + works.filter(work => work.category === category.id).length;
      choose.addEventListener('click', () => openCategoryForm(category.id));
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'icon-button';
      up.textContent = '↑';
      up.setAttribute('aria-label', 'Move ' + category.name + ' up');
      up.disabled = index === 0;
      up.addEventListener('click', () => moveCategory(index, -1));
      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'icon-button';
      down.textContent = '↓';
      down.setAttribute('aria-label', 'Move ' + category.name + ' down');
      down.disabled = index === categories.length - 1;
      down.addEventListener('click', () => moveCategory(index, 1));
      row.append(choose, up, down);
      list.appendChild(row);
    });
    renderCategoryOptions();
  }

  function moveCategory(index, direction) {
    const destination = index + direction;
    if (destination < 0 || destination >= categories.length) return;
    const [item] = categories.splice(index, 1);
    categories.splice(destination, 0, item);
    renderCategories();
    renderWorks();
    setStatus('ปรับลำดับหมวดหมู่แล้ว · อย่าลืมเผยแพร่', '');
  }

  function openCategoryForm(id) {
    selectedCategoryId = id || '';
    const category = categories.find(item => item.id === id);
    $('#category-form').hidden = false;
    $('#category-name').value = category ? category.name : '';
    $('#category-id').value = category ? category.id : '';
    $('#category-id-note').textContent = category ? 'ID: ' + category.id + ' · ID คงเดิมเพื่อไม่ให้ลิงก์และผลงานเดิมขาด' : 'เพิ่มหมวดหมู่ใหม่ ใช้ ID ที่สร้างจากชื่อเพื่อเชื่อมข้อมูล';
    $('#delete-category').hidden = !category;
    $('#category-name').focus();
  }

  function closeCategoryForm() {
    selectedCategoryId = '';
    $('#category-form').hidden = true;
    $('#category-form').reset();
  }

  function saveCategory(event) {
    event.preventDefault();
    const name = $('#category-name').value.trim();
    if (!name) return;
    if (selectedCategoryId) {
      const current = categories.find(item => item.id === selectedCategoryId);
      if (current) current.name = name;
    } else {
      let id = normalizeId(name);
      while (categories.some(item => item.id === id)) id = id + '_' + Math.floor(Math.random() * 9 + 1);
      categories.push({ id: id, name: name, path: '' });
      selectedCategoryId = id;
    }
    renderCategories();
    renderWorks();
    closeCategoryForm();
    setStatus('บันทึกหมวดหมู่ในรายการแล้ว · กดเผยแพร่เพื่อใช้งานทุกหน้า', '');
  }

  function deleteCategory() {
    const category = categories.find(item => item.id === selectedCategoryId);
    if (!category) return;
    const linked = works.filter(work => work.category === category.id).length;
    const message = linked
      ? 'ลบหมวดหมู่ “' + category.name + '” และผลงาน ' + linked + ' รายการในหมวดนี้หรือไม่? การเผยแพร่จะลบออกจากหน้าเว็บทุกหน้า (ยังย้อนกลับได้จากประวัติ GitHub)'
      : 'ลบหมวดหมู่ “' + category.name + '” หรือไม่?';
    if (!window.confirm(message)) return;
    categories = categories.filter(item => item.id !== category.id);
    works = works.filter(work => work.category !== category.id);
    selectedWorkId = '';
    closeCategoryForm();
    renderAll();
    setStatus('ลบหมวดหมู่แล้ว · กดเผยแพร่เพื่อยืนยันการเปลี่ยนแปลง', '');
  }

  function renderWorks() {
    const list = $('#work-list');
    const term = $('#work-search').value.trim().toLowerCase();
    const filter = $('#work-category-filter').value || 'ALL';
    const filtered = works.filter(work => (filter === 'ALL' || work.category === filter) && (!term || (work.title + ' ' + work.meta + ' ' + categoryName(work.category)).toLowerCase().includes(term)));
    $('#work-count').textContent = works.length;
    list.replaceChildren();
    filtered.forEach(work => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'work-item';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(work.id === selectedWorkId));
      const title = document.createElement('span');
      title.className = 'work-item-title';
      title.textContent = work.title || 'Untitled work';
      const meta = document.createElement('span');
      meta.className = 'work-item-meta';
      meta.textContent = categoryName(work.category) + ' · ' + (work.label || work.type || 'PROJECT');
      button.append(title, meta);
      button.addEventListener('click', () => openWork(work.id));
      list.appendChild(button);
    });
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'field-note';
      empty.textContent = works.length ? 'ไม่พบผลงานที่ค้นหา' : 'ยังไม่มีผลงาน กด “เพิ่มผลงาน” หรือโหลดจากเว็บไซต์ปัจจุบัน';
      list.appendChild(empty);
    }
    renderCategories();
  }

  function fillWorkForm(work) {
    $('#work-title').value = work.title || '';
    $('#work-category').value = work.category || (categories[0] && categories[0].id) || '';
    $('#work-type').value = ['project', 'images', 'videos'].includes(work.type) ? work.type : 'project';
    $('#work-year').value = work.year || '';
    $('#work-label').value = work.label || 'PROJECT';
    $('#work-meta').value = work.meta || '';
    $('#work-summary').value = work.summary || '';
    $('#work-details').value = Array.isArray(work.details) ? work.details.join('\n') : '';
    $('#work-cover').value = work.cover || '';
    $('#work-links').value = (work.links || []).map(item => (item.title || 'Open link') + ' | ' + (item.href || '')).join('\n');
    $('#work-media').value = (work.archiveItems || []).map(item => {
      if (work.type === 'videos') return (item.title || '') + ' | ' + (item.href || '') + ' | ' + (item.src || '');
      return (item.title || '') + ' | ' + (item.src || item.url || '');
    }).join('\n');
    $('#work-id-note').textContent = work.id;
    $('#work-form-title').textContent = editingNewWork ? 'เพิ่มผลงานใหม่' : 'แก้ไขผลงาน';
    $('#delete-work').hidden = editingNewWork;
    $('#media-format').textContent = work.type === 'videos' ? 'วิดีโอ: ชื่อ | ลิงก์ | ภาพปก ต่อบรรทัด' : 'ภาพ: ชื่อ | URL ต่อบรรทัด';
  }

  function openWork(id) {
    const work = works.find(item => item.id === id);
    if (!work) return;
    selectedWorkId = id;
    editingNewWork = false;
    $('#work-empty').hidden = true;
    $('#work-form').hidden = false;
    fillWorkForm(work);
    renderWorks();
  }

  function beginNewWork() {
    if (!categories.length) {
      setStatus('เพิ่มหมวดหมู่ก่อนจึงจะเพิ่มผลงานได้', 'error');
      return;
    }
    selectedWorkId = 'work-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    editingNewWork = true;
    $('#work-empty').hidden = true;
    $('#work-form').hidden = false;
    fillWorkForm({
      id: selectedWorkId,
      category: $('#work-category-filter').value !== 'ALL' ? $('#work-category-filter').value : categories[0].id,
      type: 'project',
      label: 'PROJECT',
      details: [],
      links: [],
      archiveItems: []
    });
    $('#work-title').focus();
    renderWorks();
  }

  function readWorkForm() {
    const type = $('#work-type').value;
    const current = works.find(item => item.id === selectedWorkId) || {};
    const links = parsePairs($('#work-links').value).map(parts => ({ title: parts[0] || 'Open link', href: parts[1] || '' })).filter(item => item.href);
    let archiveItems = [];
    if (type === 'images') {
      archiveItems = parsePairs($('#work-media').value).map(parts => ({ title: parts[0] || '', src: parts[1] || '' })).filter(item => item.src);
    } else if (type === 'videos') {
      archiveItems = parsePairs($('#work-media').value).map(parts => ({ title: parts[0] || '', href: parts[1] || '', src: parts[2] || '' })).filter(item => item.href);
    }
    const cover = $('#work-cover').value.trim() || (archiveItems[0] && (archiveItems[0].src || '')) || current.cover || '';
    return {
      ...current,
      id: selectedWorkId,
      category: $('#work-category').value,
      type: type,
      title: $('#work-title').value.trim(),
      meta: $('#work-meta').value.trim(),
      year: $('#work-year').value.trim() || '—',
      label: $('#work-label').value.trim() || type.toUpperCase(),
      summary: $('#work-summary').value.trim(),
      details: splitLines($('#work-details').value),
      links: links,
      cover: cover,
      archiveItems: archiveItems
    };
  }

  function saveWork(event) {
    event.preventDefault();
    const work = readWorkForm();
    if (!work.title || !work.category) {
      setStatus('กรอกชื่อผลงานและเลือกหมวดหมู่ก่อน', 'error');
      return;
    }
    const index = works.findIndex(item => item.id === selectedWorkId);
    if (index < 0) works.push(work);
    else works[index] = work;
    editingNewWork = false;
    selectedWorkId = work.id;
    renderWorks();
    renderCategories();
    fillWorkForm(work);
    setStatus('บันทึกผลงานในรายการแล้ว · กดเผยแพร่เพื่อใช้งานทุกหน้า', '');
  }

  function deleteWork() {
    const work = works.find(item => item.id === selectedWorkId);
    if (!work || editingNewWork) return;
    if (!window.confirm('ลบ “' + work.title + '” ออกจากทุกหน้าเมื่อเผยแพร่หรือไม่? สามารถกู้คืนได้จากประวัติ GitHub')) return;
    works = works.filter(item => item.id !== selectedWorkId);
    selectedWorkId = '';
    $('#work-form').hidden = true;
    $('#work-empty').hidden = false;
    renderAll();
    setStatus('ลบผลงานแล้ว · กดเผยแพร่เพื่อยืนยันการเปลี่ยนแปลง', '');
  }

  function renderAll() {
    renderCategories();
    renderWorks();
    if (!selectedWorkId) {
      $('#work-form').hidden = true;
      $('#work-empty').hidden = false;
    }
  }

  function stable(value) {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  function decodeBase64(value) {
    const binary = atob(String(value || '').replace(/\s/g, ''));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function encodeBase64(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  async function githubRequest(url, options) {
    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options && options.headers || {})
      }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = result.message || ('GitHub returned ' + response.status);
      throw new Error(reason);
    }
    return result;
  }

  async function publish() {
    if (!token.trim()) {
      setStatus('วาง Fine-grained token ก่อนเผยแพร่', 'error');
      $('#github-token').focus();
      return;
    }
    if (!categories.length) {
      setStatus('ต้องมีอย่างน้อยหนึ่งหมวดหมู่', 'error');
      return;
    }
    const ids = new Set(categories.map(item => item.id));
    if (ids.size !== categories.length || works.some(work => !ids.has(work.category))) {
      setStatus('พบ ID ซ้ำหรือผลงานไม่มีหมวดหมู่ที่ถูกต้อง กรุณาตรวจรายการ', 'error');
      return;
    }
    const payload = {
      schemaVersion: 1,
      initialized: true,
      categories: categories,
      works: works
    };
    const button = $('#publish');
    button.disabled = true;
    button.textContent = 'กำลังบันทึก…';
    setStatus('กำลังตรวจข้อมูลล่าสุดบน GitHub…', '');
    try {
      const remote = await githubRequest(API_URL + '?ref=main', { method: 'GET' });
      const remoteText = decodeBase64(remote.content);
      const remoteData = JSON.parse(remoteText);
      if (baselinePublishedData && stable(remoteData) !== stable(baselinePublishedData)) {
        throw new Error('มีข้อมูลใหม่กว่าบน GitHub ตั้งแต่เปิดหน้านี้ โหลดหน้าใหม่ก่อน แล้วค่อยแก้อีกครั้งเพื่อป้องกันข้อมูลทับกัน');
      }
      const body = {
        message: 'Update portfolio content from admin',
        content: encodeBase64(JSON.stringify(payload, null, 2) + '\n'),
        sha: remote.sha,
        branch: 'main'
      };
      await githubRequest(API_URL, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      baselinePublishedData = deepCopy(payload);
      initialized = true;
      setStatus('เผยแพร่สำเร็จ · GitHub Pages จะอัปเดตทุกหน้าในไม่กี่นาที', 'ready');
    } catch (error) {
      setStatus('บันทึกไม่สำเร็จ: ' + error.message + ' · ตรวจ token และสิทธิ์ Contents read/write', 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'บันทึกและเผยแพร่ทุกหน้า';
    }
  }

  async function init() {
    try {
      const remote = await fetch('/data/portfolio.json?v=' + Date.now(), { cache: 'no-store' });
      baselinePublishedData = remote.ok ? await remote.json() : null;
      const data = await window.PortfolioData.load();
      categories = deepCopy(data.categories || window.PortfolioData.DEFAULT_CATEGORIES);
      works = deepCopy(data.works || []);
      initialized = data.source === 'canonical';
      renderAll();
      if (initialized) setStatus('เชื่อมกับข้อมูลกลาง · ' + works.length + ' รายการ', 'ready');
      else setStatus('นำเข้าข้อมูลจากหน้าเว็บไซต์เดิม · ' + works.length + ' รายการ · บันทึกครั้งแรกเพื่อเปิดใช้ระบบกลาง', '');
    } catch (error) {
      categories = deepCopy(window.PortfolioData.DEFAULT_CATEGORIES);
      works = [];
      renderAll();
      setStatus('โหลดข้อมูลไม่สำเร็จ: ' + error.message, 'error');
    }
  }

  $('#category-form').addEventListener('submit', saveCategory);
  $('#cancel-category').addEventListener('click', closeCategoryForm);
  $('#delete-category').addEventListener('click', deleteCategory);
  $('#add-category').addEventListener('click', () => openCategoryForm(''));
  $('#work-form').addEventListener('submit', saveWork);
  $('#add-work').addEventListener('click', beginNewWork);
  $('#delete-work').addEventListener('click', deleteWork);
  $('#work-search').addEventListener('input', renderWorks);
  $('#work-category-filter').addEventListener('change', renderWorks);
  $('#github-token').addEventListener('input', event => { token = event.target.value; });
  $('#publish').addEventListener('click', publish);
  init();
})();