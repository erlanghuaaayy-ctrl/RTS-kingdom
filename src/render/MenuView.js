/**
 * Render: MenuView
 * Membangun dan mengelola tampilan menu awal.
 * Tidak berisi aturan gameplay; hanya membaca config & memanggil callback.
 */
import { GameConfig } from '../config/gameConfig.js';

export class MenuView {
  constructor(root, { settings, onChange, onStart }) {
    this.root = root;
    this.settings = { ...settings };
    this.onChange = onChange;
    this.onStart = onStart;
    this.errorEl = null;
  }

  mount() {
    this.root.innerHTML = '';
    this.root.className = 'app';

    const page = document.createElement('div');
    page.className = 'menu-page';

    page.appendChild(this._buildHeader());
    page.appendChild(this._buildMain());
    page.appendChild(this._buildFooter());

    this.root.appendChild(page);
    this._syncAll();
  }

  setErrors(errors) {
    if (!this.errorEl) return;
    this.errorEl.innerHTML = '';
    if (!errors || errors.length === 0) {
      this.errorEl.hidden = true;
      return;
    }
    this.errorEl.hidden = false;
    const title = document.createElement('div');
    title.className = 'error-title';
    title.textContent = 'Periksa pengaturan:';
    this.errorEl.appendChild(title);
    const ul = document.createElement('ul');
    for (const err of errors) {
      const li = document.createElement('li');
      li.textContent = err;
      ul.appendChild(li);
    }
    this.errorEl.appendChild(ul);
  }

  _buildHeader() {
    const header = document.createElement('header');
    header.className = 'menu-header';

    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.textContent = 'GDD v1.0 • Prototype Menu';

    const title = document.createElement('h1');
    title.className = 'game-title';
    title.innerHTML = '<span class="title-mark">⚔</span> RTS KERAJAAN <span class="title-mark">⚔</span>';

    const subtitle = document.createElement('p');
    subtitle.className = 'game-subtitle';
    subtitle.textContent = 'Lima kerajaan. Satu peta. Tanpa aliansi.';

    header.append(badge, title, subtitle);
    return header;
  }

  _buildMain() {
    const main = document.createElement('main');
    main.className = 'menu-main';

    const left = document.createElement('div');
    left.className = 'menu-column';
    left.appendChild(this._buildKingdomSection());

    const right = document.createElement('div');
    right.className = 'menu-column';
    right.appendChild(this._buildSettingsSection());
    right.appendChild(this._buildStartSection());

    main.append(left, right);
    return main;
  }

  _buildKingdomSection() {
    const section = this._section('1. Pilih Kerajaan', 'Pilih satu kerajaan untuk dimainkan. Kerajaan AI akan dipilih secara acak dari sisanya.');
    section.classList.add('section-kingdoms');

    const grid = document.createElement('div');
    grid.className = 'kingdom-grid';

    this.kingdomCards = new Map();
    for (const k of GameConfig.kingdoms) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'kingdom-card';
      card.dataset.kingdomId = k.id;
      card.style.setProperty('--kingdom-color', k.color);
      card.innerHTML = `
        <div class="kingdom-card-top">
          <span class="kingdom-crest" aria-hidden="true">${this._crestFor(k.id)}</span>
          <span class="kingdom-name">${escapeHtml(k.name)}</span>
        </div>
        <div class="kingdom-meta">
          <span class="meta-label">Pemimpin</span>
          <span class="meta-value leader-value">${escapeHtml(k.leaderName)}</span>
        </div>
        <div class="kingdom-meta">
          <span class="meta-label">Unit Khusus</span>
          <span class="meta-value">${escapeHtml(k.specialUnitName)}</span>
        </div>
        <div class="kingdom-meta">
          <span class="meta-label">Gaya</span>
          <span class="meta-value">${escapeHtml(k.description)}</span>
        </div>
        <div class="kingdom-selected-mark" aria-hidden="true">DIPILIH</div>
      `;
      card.addEventListener('click', () => this._update('kingdomId', k.id));
      this.kingdomCards.set(k.id, card);
      grid.appendChild(card);
    }

    section.appendChild(grid);
    return section;
  }

  _buildSettingsSection() {
    const section = this._section('2. Pengaturan Pertempuran', 'Atur lawan, kesulitan, dan ukuran peta secara terpisah.');
    section.classList.add('section-settings');

    // AI count
    const aiGroup = this._fieldGroup('Jumlah Lawan AI', '1 sampai 4 kerajaan AI.');
    const aiRow = document.createElement('div');
    aiRow.className = 'option-row';
    this.aiButtons = new Map();
    for (let i = GameConfig.minAIPlayers; i <= GameConfig.maxAIPlayers; i++) {
      const btn = this._optionButton(String(i), String(i));
      btn.addEventListener('click', () => this._update('aiCount', i));
      this.aiButtons.set(i, btn);
      aiRow.appendChild(btn);
    }
    aiGroup.appendChild(aiRow);
    section.appendChild(aiGroup);

    // Difficulty
    const diffGroup = this._fieldGroup('Tingkat Kesulitan', 'Mempengaruhi kecepatan persiapan dan frekuensi serangan AI.');
    const diffCol = document.createElement('div');
    diffCol.className = 'option-column';
    this.diffButtons = new Map();
    for (const d of GameConfig.difficulties) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-card';
      btn.dataset.value = d.id;
      btn.innerHTML = `
        <div class="option-card-head">
          <span class="option-card-title">${escapeHtml(d.name)}</span>
          <span class="option-card-check" aria-hidden="true">●</span>
        </div>
        <div class="option-card-desc">${escapeHtml(d.description)}</div>
      `;
      btn.addEventListener('click', () => this._update('difficulty', d.id));
      this.diffButtons.set(d.id, btn);
      diffCol.appendChild(btn);
    }
    diffGroup.appendChild(diffCol);
    section.appendChild(diffGroup);

    // Map size
    const mapGroup = this._fieldGroup('Ukuran Peta', 'Peta dibuat acak setiap permainan. Ukuran dipilih terpisah dari jumlah lawan.');
    const mapRow = document.createElement('div');
    mapRow.className = 'option-row option-row-maps';
    this.mapButtons = new Map();
    for (const m of GameConfig.mapSizes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-card option-card-map';
      btn.dataset.value = m.id;
      btn.innerHTML = `
        <div class="option-card-head">
          <span class="option-card-title">${escapeHtml(m.name)}</span>
          <span class="map-dims">${m.width}×${m.height}</span>
        </div>
        <div class="option-card-desc">${escapeHtml(m.description)}</div>
        <div class="option-card-foot">Saran: ${escapeHtml(m.recommendedPlayers)} kerajaan</div>
      `;
      btn.addEventListener('click', () => this._update('mapSize', m.id));
      this.mapButtons.set(m.id, btn);
      mapRow.appendChild(btn);
    }
    mapGroup.appendChild(mapRow);
    section.appendChild(mapGroup);

    return section;
  }

  _buildStartSection() {
    const section = document.createElement('div');
    section.className = 'start-section';

    this.summaryEl = document.createElement('div');
    this.summaryEl.className = 'selection-summary';

    this.errorEl = document.createElement('div');
    this.errorEl.className = 'error-box';
    this.errorEl.hidden = true;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'start-button';
    btn.id = 'btn-start';
    btn.innerHTML = '<span class="start-icon">▶</span> Mulai Permainan';
    btn.addEventListener('click', () => {
      if (this.onStart) this.onStart({ ...this.settings });
    });

    const note = document.createElement('p');
    note.className = 'start-note';
    note.textContent = 'Peta, posisi kerajaan, dan sumber daya dibuat acak saat permainan dimulai. Geser untuk memindahkan kamera; cubit atau scroll untuk zoom.';

    section.append(this.summaryEl, this.errorEl, btn, note);
    return section;
  }

  _buildFooter() {
    const footer = document.createElement('footer');
    footer.className = 'menu-footer';
    footer.innerHTML = `
      <span>RTS Kerajaan — Top-down 2D</span>
      <span class="footer-sep">•</span>
      <span>Tanpa diplomasi. Tanpa aliansi. Semua bermusuhan.</span>
    `;
    return footer;
  }

  _section(title, desc) {
    const section = document.createElement('section');
    section.className = 'panel';
    const h = document.createElement('h2');
    h.className = 'panel-title';
    h.textContent = title;
    const p = document.createElement('p');
    p.className = 'panel-desc';
    p.textContent = desc;
    section.append(h, p);
    return section;
  }

  _fieldGroup(label, hint) {
    const group = document.createElement('div');
    group.className = 'field-group';
    const labelEl = document.createElement('div');
    labelEl.className = 'field-label';
    labelEl.textContent = label;
    const hintEl = document.createElement('div');
    hintEl.className = 'field-hint';
    hintEl.textContent = hint;
    group.append(labelEl, hintEl);
    return group;
  }

  _optionButton(label, value) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-pill';
    btn.dataset.value = value;
    btn.textContent = label;
    return btn;
  }

  _update(key, value) {
    this.settings[key] = value;
    this._syncAll();
    if (this.onChange) this.onChange({ ...this.settings });
  }

  _syncAll() {
    // kingdoms
    for (const [id, card] of this.kingdomCards.entries()) {
      const selected = id === this.settings.kingdomId;
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
    // ai count
    for (const [count, btn] of this.aiButtons.entries()) {
      const selected = count === Number(this.settings.aiCount);
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
    // difficulty
    for (const [id, btn] of this.diffButtons.entries()) {
      const selected = id === this.settings.difficulty;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
    // map size
    for (const [id, btn] of this.mapButtons.entries()) {
      const selected = id === this.settings.mapSize;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
    this._renderSummary();
  }

  _renderSummary() {
    const k = GameConfig.kingdoms.find((x) => x.id === this.settings.kingdomId);
    const d = GameConfig.difficulties.find((x) => x.id === this.settings.difficulty);
    const m = GameConfig.mapSizes.find((x) => x.id === this.settings.mapSize);
    const ai = Number(this.settings.aiCount);
    if (!k || !d || !m) {
      this.summaryEl.textContent = '';
      return;
    }
    this.summaryEl.innerHTML = `
      <span class="summary-label">Ringkasan:</span>
      <span class="summary-chip" style="--chip:${escapeHtml(k.color)}">${escapeHtml(k.name)} · ${escapeHtml(k.leaderName)}</span>
      <span class="summary-sep">vs</span>
      <span class="summary-chip">${ai} Lawan AI</span>
      <span class="summary-chip">${escapeHtml(d.name)}</span>
      <span class="summary-chip">Peta ${escapeHtml(m.name)} (${m.width}×${m.height})</span>
    `;
  }

  _crestFor(id) {
    const map = {
      banteng: '🐂',
      sawit: '🌴',
      solo: '🪵',
      dpr: '🐀',
      unity: '✊',
    };
    return map[id] || '⚑';
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
