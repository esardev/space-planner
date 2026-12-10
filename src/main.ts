/**
 * App shell: owns the plan history, the UI state and the wiring between the 2D editor,
 * the 3D scene, the library and the inspector.
 */
import './styles.css';
import type * as THREE from 'three';
import { History } from './core/history';
import {
  FLOORS,
  LIGHTS,
  addItem,
  addOpening,
  detectRooms,
  duplicateItem,
  emptyPlan,
  removeItem,
  removeOpening,
  removeWall,
  rotateItem,
  setWallHeight,
  setWallLength,
  setWallThickness,
  updateItem,
  updateOpening,
  wallLength,
  type FloorMaterial,
  type LightPreset,
  type Plan,
} from './core/plan';
import { describeIssue, findIssues, itemsWithIssues, type Issue } from './core/collision';
import { catalogEntry } from './core/catalog';
import { newItemFromCatalog } from './core/placement';
import { samplePlan } from './core/samples';
import { PlanError, decodeShare, encodeShare, fileName, parsePlan, serializePlan } from './core/serialize';
import { formatAngle, formatArea, formatLength, parseLength, degToRad, type UnitSystem } from './core/units';
import { Editor2D, parseTypedLength, type Selection, type Tool } from './ui/editor2d';
import { confirmModal, modal, toast } from './ui/dialogs';
import { icon, type IconName } from './ui/icons';
import { mountLibrary } from './app/library';
import { floorSwatch } from './three/materials';
import type { Scene3D } from './three/scene';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const esc = (t: string) =>
  t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const LS = {
  plan: 'space-planner:plan',
  unit: 'space-planner:unit',
  snap: 'space-planner:snap',
  theme: 'space-planner:theme',
};
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
};

const TOOLS: { id: Tool; name: string; key: string; ic: IconName }[] = [
  { id: 'select', name: 'Select & move', key: 'V', ic: 'select' },
  { id: 'wall', name: 'Draw walls', key: 'W', ic: 'wall' },
  { id: 'room', name: 'Rectangle room', key: 'B', ic: 'room' },
  { id: 'door', name: 'Door', key: 'D', ic: 'door' },
  { id: 'window', name: 'Window', key: 'N', ic: 'window' },
];
const WALL_COLORS = ['#e9e4dc', '#f4f1ea', '#d9d4ca', '#c9d3cf', '#d8c7b4', '#b9c4d0', '#3b3f46'];
const ITEM_COLORS = [
  '#5b6b7f',
  '#b0825a',
  '#8a6a4a',
  '#d9d2c5',
  '#3c3c42',
  '#3f7d4e',
  '#a4473b',
  '#2f5d7c',
  '#ece6dc',
];
const FLOOR_NAMES: Record<FloorMaterial, string> = {
  oak: 'Oak',
  walnut: 'Walnut',
  tile: 'Tile',
  concrete: 'Concrete',
  carpet: 'Carpet',
};
const LIGHT_META: Record<LightPreset, { name: string; ic: IconName }> = {
  day: { name: 'Day', ic: 'sun' },
  evening: { name: 'Evening', ic: 'sunset' },
  night: { name: 'Night', ic: 'moon' },
};

class App {
  history: History<Plan>;
  sel: Selection = null;
  tool: Tool = 'select';
  mode: '2d' | '3d' = '2d';
  unit: UnitSystem = read(LS.unit) === 'cm' ? 'cm' : 'm';
  snap = read(LS.snap) !== '0';
  issues: Issue[] = [];
  issueSet = new Set<string>();
  models = new Map<string, THREE.Object3D>();
  editor: Editor2D;
  scene: Scene3D | null = null;
  private sceneLoading: Promise<Scene3D> | null = null;
  private saveTimer = 0;
  private inspectorLock = false;
  private lib: { refresh(): void };
  private recAbort: AbortController | null = null;

  constructor(initial: Plan) {
    this.history = new History(initial);
    this.recomputeIssues();
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the host object reads live app state
    const self = this;
    this.editor = new Editor2D($<HTMLCanvasElement>('#plan'), {
      plan: () => self.plan,
      commit: (p, g) => self.commit(p, g),
      seal: () => self.history.seal(),
      selection: () => self.sel,
      select: (s) => self.select(s),
      tool: () => self.tool,
      setTool: (t) => self.setTool(t),
      unit: () => self.unit,
      snap: () => self.snap,
      issues: () => self.issueSet,
      hint: (t) => self.hint(t),
      askLength: (first) => self.askLength(first),
      notify: (t, k) => toast(t, k),
    });
    this.lib = mountLibrary($('#lib'), {
      add: (t) => this.addFurniture(t),
      importModel: () => $<HTMLInputElement>('#file-glb').click(),
      unit: () => this.unit,
    });
    this.buildChrome();
    this.bindKeys();
    this.bindDrop();
    this.refreshAll();
    this.hint(this.editor.toolHint());
    void this.persist();
  }

  get plan(): Plan {
    return this.history.present;
  }

  // ---- state ---------------------------------------------------------------------------

  commit(next: Plan, group?: string): void {
    if (!this.history.push(next, group)) return;
    this.afterChange();
  }

  private afterChange(): void {
    // a selection whose object disappeared is dropped
    if (this.sel) {
      const list =
        this.sel.kind === 'wall'
          ? this.plan.walls
          : this.sel.kind === 'opening'
            ? this.plan.openings
            : this.plan.items;
      if (!list.some((x) => x.id === this.sel!.id)) this.sel = null;
    }
    this.recomputeIssues();
    this.refreshAll();
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persist(), 350);
  }

  private recomputeIssues(): void {
    this.issues = findIssues(this.plan);
    this.issueSet = itemsWithIssues(this.issues);
  }

  private async persist(): Promise<void> {
    write(LS.plan, serializePlan(this.plan));
    try {
      const token = await encodeShare(this.plan);
      history.replaceState(null, '', `${location.pathname}${location.search}#${token}`);
    } catch {
      /* CompressionStream missing: the share button explains */
    }
  }

  select(s: Selection): void {
    this.sel = s;
    this.refreshAll();
  }

  setTool(t: Tool): void {
    this.tool = t;
    if (t !== 'select') this.sel = null;
    if (this.mode === '3d' && t !== 'select') this.setMode('2d');
    this.editor.toolChanged();
    this.refreshAll();
  }

  undo(): void {
    if (this.history.undo()) this.afterChange();
  }

  redo(): void {
    if (this.history.redo()) this.afterChange();
  }

  replace(plan: Plan, why: string): void {
    this.history.reset(plan);
    this.models.clear();
    this.sel = null;
    this.afterChange();
    this.editor.fit();
    this.scene?.frameAll();
    toast(why);
  }

  hint(text: string): void {
    $('#hint').textContent = text;
  }

  // ---- actions -------------------------------------------------------------------------

  addFurniture(type: string, at?: { x: number; y: number }): void {
    const plan = this.plan;
    const draft = newItemFromCatalog(
      plan,
      type,
      at ?? (this.mode === '2d' ? this.editor.centre() : undefined),
    );
    if (!draft) return;
    const res = addItem(plan, draft);
    this.commit(res.plan);
    this.history.seal();
    this.select({ kind: 'item', id: res.id });
    if (this.tool !== 'select') this.setTool('select');
    const e = catalogEntry(type);
    const bad = this.issues.filter((i) => i.itemId === res.id);
    if (bad.length)
      toast(`${e?.name ?? 'Item'} placed — ${describeIssue(bad[0]!, this.plan).toLowerCase()}`, 'warn');
    else toast(`${e?.name ?? 'Item'} added`);
    if (matchMedia('(max-width: 860px)').matches) this.sheet('none');
  }

  deleteSelection(): void {
    const s = this.sel;
    if (!s) return;
    const p = this.plan;
    const next =
      s.kind === 'item'
        ? removeItem(p, s.id)
        : s.kind === 'opening'
          ? removeOpening(p, s.id)
          : removeWall(p, s.id);
    this.sel = null;
    this.commit(next);
    this.history.seal();
  }

  async askLength(first: string): Promise<number | null> {
    const r = await modal({
      title: 'Wall length',
      icon: 'ruler',
      body: 'Type the length of this wall. Bare numbers are read in your display unit; you can also type 350 cm, 3 m 20, 2400 mm or 12\'6".',
      fields: [{ id: 'len', label: 'Length', value: first, inputmode: 'decimal' }],
      ok: 'Place corner',
      validate: (v) =>
        parseTypedLength(v.len!, this.unit) === null ? 'Enter a length between 10 cm and 50 m' : null,
    });
    return r ? parseTypedLength(r.len!, this.unit) : null;
  }

  async newPlan(): Promise<void> {
    if (
      this.plan.walls.length &&
      !(await confirmModal(
        'Start a new plan?',
        'The current plan is replaced. You can undo by reloading only if you saved it.',
        'Start new',
        true,
      ))
    )
      return;
    this.replace(emptyPlan(), 'New empty plan — pick “Rectangle room” or “Draw walls” to begin');
    this.setTool('room');
  }

  async loadSample(): Promise<void> {
    if (
      this.plan.walls.length &&
      !(await confirmModal(
        'Load the sample flat?',
        'The current plan is replaced by the two-room sample.',
        'Load sample',
      ))
    )
      return;
    this.replace(samplePlan(), 'Sample flat loaded');
  }

  save(): void {
    download(new Blob([serializePlan(this.plan)], { type: 'application/json' }), fileName(this.plan));
    toast(`Saved ${fileName(this.plan)}`);
  }

  async openFile(f: File): Promise<void> {
    try {
      if (f.size > 2_000_000) throw new PlanError('The file is larger than 2 MB');
      this.replace(parsePlan(await f.text()), `Opened ${f.name}`);
    } catch (e) {
      toast(e instanceof PlanError ? e.message : 'Could not read that file', 'warn', 4200);
    }
  }

  async share(): Promise<void> {
    try {
      const token = await encodeShare(this.plan);
      const url = `${location.origin}${location.pathname}#${token}`;
      history.replaceState(null, '', url);
      let copied = false;
      try {
        await navigator.clipboard.writeText(url);
        copied = true;
      } catch {
        /* clipboard blocked: show the link */
      }
      await modal({
        title: copied ? 'Link copied' : 'Share link',
        icon: 'share',
        body: `The whole plan is packed into the link itself (${url.length.toLocaleString()} characters) — nothing is uploaded. Imported .glb models are not included.`,
        fields: [{ id: 'url', label: 'Link', value: url }],
        ok: 'Done',
        cancel: null,
      });
    } catch {
      toast('This browser cannot compress the plan for a link; use Save instead', 'warn', 4200);
    }
  }

  async ensureScene(): Promise<Scene3D> {
    if (this.scene) return this.scene;
    if (!this.sceneLoading) {
      this.sceneLoading = import('./three/scene').then(({ Scene3D }) => {
        // eslint-disable-next-line @typescript-eslint/no-this-alias -- the host object reads live app state
        const self = this;
        const s = new Scene3D($('#gl'), {
          plan: () => self.plan,
          commit: (p, g) => self.commit(p, g),
          seal: () => self.history.seal(),
          selection: () => self.sel,
          select: (x) => self.select(x),
          unit: () => self.unit,
          issues: () => self.issueSet,
          models: self.models,
          onWalk: (on) => self.onWalk(on),
        });
        this.scene = s;
        return s;
      });
    }
    return this.sceneLoading;
  }

  async setMode(m: '2d' | '3d'): Promise<void> {
    if (m === this.mode) return;
    this.mode = m;
    const app = $('#app');
    app.dataset.mode = m;
    $('#plan').hidden = m !== '2d';
    $('#gl').hidden = m !== '3d';
    $('#float2d').hidden = m !== '2d';
    $('#float3d').hidden = m !== '3d';
    for (const b of document.querySelectorAll('#modes [data-mode]'))
      b.setAttribute('aria-selected', String((b as HTMLElement).dataset.mode === m));
    if (m === '3d') {
      if (this.tool !== 'select') {
        this.tool = 'select';
        this.editor.toolChanged();
      }
      this.hint('Loading 3D…');
      try {
        const s = await this.ensureScene();
        if (this.mode !== '3d') return;
        s.setActive(true);
        if (!s.walking) s.frameAll();
        this.hint(
          'Drag to orbit · right-drag to pan · scroll to zoom · drag furniture to move it · F to walk through',
        );
      } catch (e) {
        console.error(e);
        toast('3D needs WebGL, which this browser has turned off', 'warn', 5000);
        this.setMode('2d');
      }
    } else {
      this.scene?.setActive(false);
      this.editor.request();
      this.hint(this.editor.toolHint());
    }
    this.refreshAll();
  }

  private onWalk(on: boolean): void {
    $('#walk-help').hidden = !on;
    $('#app').classList.toggle('walking', on);
    this.renderFloat3d();
    this.hint(
      on
        ? 'Walk: W A S D or arrows · drag or click to look · Shift to hurry · Esc or F to stop'
        : 'Drag to orbit · scroll to zoom · F to walk through',
    );
  }

  async screenshot(): Promise<void> {
    const s = await this.ensureScene();
    if (this.mode !== '3d') await this.setMode('3d');
    const blob = await s.screenshot();
    download(blob, fileName(this.plan).replace('.space.json', '.png'));
    toast('Screenshot saved');
  }

  async record(): Promise<void> {
    if (this.recAbort) return;
    const { Scene3D } = await import('./three/scene');
    if (!Scene3D.recorderType()) {
      toast('This browser cannot record video', 'warn');
      return;
    }
    await this.setMode('3d');
    const s = await this.ensureScene();
    const bar = $('#rec');
    const fill = $('#rec-fill');
    bar.hidden = false;
    this.recAbort = new AbortController();
    try {
      const { blob, ext } = await s.recordTurntable(
        12,
        (p) => {
          fill.style.width = `${(p * 100).toFixed(1)}%`;
          $('#rec-text').textContent = `Recording 360° · ${Math.round(p * 12)} / 12 s`;
        },
        this.recAbort.signal,
      );
      download(blob, fileName(this.plan).replace('.space.json', `-turntable.${ext}`));
      toast(`Turntable saved (${(blob.size / 1e6).toFixed(1)} MB ${ext.toUpperCase()})`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast((e as Error).message, 'warn', 4200);
      else toast('Recording cancelled', 'info');
    } finally {
      bar.hidden = true;
      this.recAbort = null;
    }
  }

  async importModel(f: File): Promise<void> {
    if (f.size > 60_000_000) {
      toast('Models up to 60 MB, please', 'warn');
      return;
    }
    try {
      const { Scene3D } = await import('./three/scene');
      const { object, size } = await Scene3D.loadGLB(await f.arrayBuffer());
      const guess = size.x > 0.05 && size.x < 15 ? size.x : 1;
      const r = await modal({
        title: 'How wide is it in real life?',
        icon: 'model',
        body: `<b>${esc(f.name)}</b> measures ${size.x.toFixed(2)} × ${size.z.toFixed(2)} × ${size.y.toFixed(2)} in its own units. Type its real width and I scale it uniformly.`,
        fields: [
          { id: 'w', label: 'Real width', value: formatLength(guess, this.unit), inputmode: 'decimal' },
        ],
        ok: 'Place model',
        validate: (v) => {
          const l = parseLength(v.w!, this.unit);
          return l === null || l < 0.05 || l > 20 ? 'Enter a width between 5 cm and 20 m' : null;
        },
      });
      if (!r) return;
      const width = parseLength(r.w!, this.unit)!;
      const k = width / Math.max(size.x, 1e-6);
      const id = `m${this.models.size + 1}-${Date.now().toString(36)}`;
      this.models.set(id, object);
      const at = this.mode === '2d' ? this.editor.centre() : undefined;
      const base = newItemFromCatalog(this.plan, 'plant', at)!;
      const res = addItem(this.plan, {
        type: 'model',
        x: base.x,
        y: base.y,
        rot: 0,
        w: Math.max(0.02, size.x * k),
        d: Math.max(0.02, size.z * k),
        h: Math.max(0.02, size.y * k),
        color: '#8891a0',
        label: f.name.replace(/\.glb$/i, '').slice(0, 40),
        model: id,
      });
      this.commit(res.plan);
      this.history.seal();
      this.select({ kind: 'item', id: res.id });
      toast(
        'Model placed. Imported models stay in this tab and are not saved in the plan file',
        'info',
        4600,
      );
    } catch (e) {
      console.warn(e);
      toast('That file is not a valid .glb model', 'warn', 4200);
    }
  }

  // ---- chrome --------------------------------------------------------------------------

  private buildChrome(): void {
    $('#logo').innerHTML = icon('logo');
    const tools = $('#tools');
    tools.innerHTML = TOOLS.map(
      (t) =>
        `<button class="ib tool" data-tool="${t.id}" aria-label="${t.name} (${t.key})" title="${t.name} · ${t.key}" aria-pressed="false">${icon(t.ic)}<kbd>${t.key}</kbd></button>`,
    ).join('');
    tools.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]');
      if (b) this.setTool(b.dataset.tool as Tool);
    });
    $('#undo').innerHTML = icon('undo');
    $('#redo').innerHTML = icon('redo');
    $('#undo').addEventListener('click', () => this.undo());
    $('#redo').addEventListener('click', () => this.redo());
    $('#mode-2d').innerHTML = `${icon('plan2d')}<span>2D plan</span>`;
    $('#mode-2d').setAttribute('aria-label', '2D plan (Tab)');
    $('#mode-3d').setAttribute('aria-label', '3D view (Tab)');
    $('#mode-3d').innerHTML = `${icon('cube')}<span>3D</span>`;
    $('#modes').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
      if (b) void this.setMode(b.dataset.mode as '2d' | '3d');
    });
    const file = $('#file');
    const fileBtns: [string, IconName, string, () => void][] = [
      ['new', 'file', 'New plan', () => void this.newPlan()],
      ['sample', 'sample', 'Load the sample flat', () => void this.loadSample()],
      ['open', 'open', 'Open a plan file · Ctrl+O', () => $<HTMLInputElement>('#file-open').click()],
      ['save', 'save', 'Save the plan as JSON · Ctrl+S', () => this.save()],
      ['share', 'share', 'Copy a share link', () => void this.share()],
      ['shot', 'camera', 'Screenshot of the 3D view', () => void this.screenshot()],
      ['rec', 'record', 'Record a 360° turntable video', () => void this.record()],
    ];
    file.innerHTML = fileBtns
      .map(
        ([id, ic, label]) =>
          `<button class="ib" data-f="${id}" aria-label="${label}" title="${label}">${icon(ic)}</button>`,
      )
      .join('');
    file.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-f]');
      const hit = b && fileBtns.find((x) => x[0] === b.dataset.f);
      hit?.[3]();
    });
    $<HTMLInputElement>('#file-open').addEventListener('change', (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) void this.openFile(f);
      (e.target as HTMLInputElement).value = '';
    });
    $<HTMLInputElement>('#file-glb').addEventListener('change', (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) void this.importModel(f);
      (e.target as HTMLInputElement).value = '';
    });
    $('#theme').addEventListener('click', () => {
      const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = t;
      write(LS.theme, t);
      this.editor.refreshTheme();
      this.renderTheme();
    });
    this.renderTheme();
    $('#help').innerHTML = icon('keyboard');
    $('#help').addEventListener('click', () => void this.showHelp());
    const name = $<HTMLInputElement>('#plan-name');
    name.addEventListener('input', () =>
      this.commit({ ...this.plan, name: name.value.slice(0, 80) || 'Untitled space' }, 'name'),
    );
    name.addEventListener('change', () => this.history.seal());

    $('#float2d').innerHTML = [
      ['fit', 'fit', 'Fit the plan to the view'],
      ['zin', 'plus', 'Zoom in'],
      ['zout', 'minus', 'Zoom out'],
    ]
      .map(
        ([id, ic, l]) =>
          `<button class="ib" data-z="${id}" aria-label="${l}" title="${l}">${ic === 'minus' ? '<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>' : icon(ic as IconName)}</button>`,
      )
      .join('');
    $('#float2d').addEventListener('click', (e) => {
      const z = (e.target as HTMLElement).closest<HTMLElement>('[data-z]')?.dataset.z;
      if (z === 'fit') this.editor.fit();
      if (z === 'zin') this.editor.zoom(1.25);
      if (z === 'zout') this.editor.zoom(0.8);
    });
    this.renderFloat3d();
    $('#float3d').addEventListener('click', async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
      if (!b) return;
      const s = await this.ensureScene();
      const v = b.dataset.v;
      if (v === 'walk') s.setWalk(!s.walking);
      if (v === 'frame') s.frameAll();
      if (v === 'labels') s.setLabels(!s.showLabels);
      if (v === 'low') s.setLowWalls(!s.lowWalls);
      if (v?.startsWith('light:')) this.commit({ ...this.plan, light: v.slice(6) as LightPreset });
      this.history.seal();
      this.renderFloat3d();
    });
    $('#rec-stop').innerHTML = `${icon('close')}<span>Stop</span>`;
    $('#rec-stop').addEventListener('click', () => this.recAbort?.abort());
    $('#walk-help').innerHTML =
      `${icon('walk')}<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · drag to look · <kbd>Esc</kbd> exit</span>`;

    $('#dock-lib').innerHTML = `${icon('layers')}<span>Furniture</span>`;
    $('#dock-stage').innerHTML = `${icon('plan2d')}<span>Plan</span>`;
    $('#dock-insp').innerHTML = `${icon('info')}<span>Details</span>`;
    document.querySelector('.dock')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sheet]');
      if (b) this.sheet(b.dataset.sheet as 'lib' | 'inspector' | 'none');
    });

    const insp = $('#inspector');
    insp.addEventListener('change', (e) => this.onInspector(e, true));
    insp.addEventListener('input', (e) => this.onInspector(e, false));
    insp.addEventListener('click', (e) => this.onInspectorClick(e));
  }

  sheet(which: 'lib' | 'inspector' | 'none'): void {
    const app = $('#app');
    const cur = app.dataset.sheet;
    const next = cur === which ? 'none' : which;
    app.dataset.sheet = next;
    for (const b of document.querySelectorAll('.dock [data-sheet]'))
      b.classList.toggle('on', (b as HTMLElement).dataset.sheet === next);
  }

  private renderTheme(): void {
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#theme').innerHTML = icon(dark ? 'sun' : 'moon');
    $('#theme').setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#060608' : '#f4f2ee');
  }

  private renderFloat3d(): void {
    const s = this.scene;
    const light = this.plan.light;
    $('#float3d').innerHTML = `
      <button class="ib ${s?.walking ? 'on' : ''}" data-v="walk" aria-pressed="${!!s?.walking}" aria-label="Walk through (F)" title="Walk through · F">${icon('walk')}</button>
      <button class="ib" data-v="frame" aria-label="Frame the whole plan" title="Frame all">${icon('orbit')}</button>
      <button class="ib ${s?.showLabels === false ? '' : 'on'}" data-v="labels" aria-pressed="${s?.showLabels !== false}" aria-label="Show measurements" title="Measurements">${icon('ruler')}</button>
      <button class="ib ${s?.lowWalls ? 'on' : ''}" data-v="low" aria-pressed="${!!s?.lowWalls}" aria-label="Cut-away walls" title="Cut-away walls">${icon('lowwall')}</button>
      <span class="sep"></span>
      ${LIGHTS.map((l) => `<button class="ib ${l === light ? 'on' : ''}" data-v="light:${l}" aria-pressed="${l === light}" aria-label="${LIGHT_META[l].name} light" title="${LIGHT_META[l].name}">${icon(LIGHT_META[l].ic)}</button>`).join('')}`;
  }

  private async showHelp(): Promise<void> {
    const rows: [string, string][] = [
      ['V W B D N', 'Select · walls · room · door · window'],
      ['Tab', 'Switch 2D / 3D'],
      ['Ctrl Z · Ctrl Shift Z', 'Undo · redo'],
      ['Del / Backspace', 'Delete the selection'],
      ['R · Shift R', 'Rotate 90° · 15°'],
      ['Arrows (Shift)', 'Nudge 1 cm (10 cm)'],
      ['Ctrl D', 'Duplicate'],
      ['0–9 while drawing', 'Type an exact wall length'],
      ['Enter · Esc', 'Finish · cancel the wall'],
      ['Space + drag', 'Pan the plan'],
      ['F', 'Walk through in 3D'],
      ['Alt while dragging', 'No snapping'],
      ['Ctrl S · Ctrl O', 'Save · open'],
    ];
    await modal({
      title: 'Keyboard shortcuts',
      icon: 'keyboard',
      body: `<table class="keys">${rows
        .map(
          ([k, d]) =>
            `<tr><td>${k
              .split(' ')
              .map((x) => (x.length <= 9 && x !== '·' && x !== '/' && x !== '+' ? `<kbd>${x}</kbd>` : x))
              .join(' ')}</td><td>${d}</td></tr>`,
        )
        .join('')}</table>`,
      ok: 'Got it',
      cancel: null,
    });
  }

  // ---- rendering -----------------------------------------------------------------------

  refreshAll(): void {
    for (const b of document.querySelectorAll<HTMLElement>('#tools [data-tool]')) {
      const on = b.dataset.tool === this.tool;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    $<HTMLButtonElement>('#undo').disabled = !this.history.canUndo;
    $<HTMLButtonElement>('#redo').disabled = !this.history.canRedo;
    const name = $<HTMLInputElement>('#plan-name');
    if (document.activeElement !== name) name.value = this.plan.name;
    this.editor.request();
    this.scene?.request();
    if (!this.inspectorLock) this.renderInspector();
    if (this.mode === '3d') this.renderFloat3d();
  }

  private lengthField(id: string, label: string, value: number, ic: IconName): string {
    return `<label class="field inline"><span>${icon(ic)}${label}</span><input data-k="${id}" value="${formatLength(value, this.unit)}" inputmode="decimal" spellcheck="false" /></label>`;
  }

  private renderInspector(): void {
    const el = $('#inspector');
    const p = this.plan;
    const s = this.sel;
    let html = '';
    if (s?.kind === 'item') {
      const it = p.items.find((x) => x.id === s.id);
      if (it) {
        const e = catalogEntry(it.type);
        const probs = this.issues.filter((i) => i.itemId === it.id);
        html = `<div class="panel-head"><span class="chip-ic" style="--c:${it.color}">${icon(it.model ? 'model' : 'sofa')}</span><h2>${esc(it.label ?? e?.name ?? 'Model')}</h2></div>
        <label class="field inline"><span>${icon('info')}Label</span><input data-k="label" value="${esc(it.label ?? '')}" placeholder="${esc(e?.name ?? 'Model')}" maxlength="60" /></label>
        ${this.lengthField('w', 'Width', it.w, 'ruler')}
        ${this.lengthField('d', 'Depth', it.d, 'ruler')}
        ${this.lengthField('h', 'Height', it.h, 'height')}
        <label class="field inline"><span>${icon('rotate')}Rotation</span><input data-k="rot" value="${formatAngle(it.rot)}" inputmode="decimal" /></label>
        <div class="swatches" role="group" aria-label="Colour">${ITEM_COLORS.map((c) => `<button class="sw ${c === it.color ? 'on' : ''}" data-color="${c}" style="--c:${c}" aria-label="Colour ${c}"></button>`).join('')}<label class="sw custom" aria-label="Custom colour">${icon('palette')}<input type="color" data-k="color" value="${it.color}" /></label></div>
        <div class="row-btns">
          <button class="btn" data-a="rot90">${icon('rotate')}<span>Rotate 90°</span></button>
          <button class="btn" data-a="dup">${icon('copy')}<span>Duplicate</span></button>
          <button class="btn danger" data-a="del">${icon('trash')}<span>Delete</span></button>
        </div>
        ${probs.length ? `<ul class="issues">${probs.map((i) => `<li>${icon('warning')}<span>${esc(describeIssue(i, p))}</span></li>`).join('')}</ul>` : `<p class="ok-line">${icon('ok')}<span>Fits — no overlaps</span></p>`}`;
      }
    } else if (s?.kind === 'wall') {
      const w = p.walls.find((x) => x.id === s.id);
      if (w) {
        const ops = p.openings.filter((o) => o.wallId === w.id);
        html = `<div class="panel-head"><span class="chip-ic">${icon('wall')}</span><h2>Wall</h2></div>
        ${this.lengthField('wl', 'Length', wallLength(w), 'ruler')}
        ${this.lengthField('wt', 'Thickness', w.thickness, 'layers')}
        <p class="fine">Changing the length moves the far end; walls joined to it follow. ${ops.length} opening${ops.length === 1 ? '' : 's'} on this wall.</p>
        <div class="row-btns">
          <button class="btn" data-a="add-door">${icon('door')}<span>Add door</span></button>
          <button class="btn" data-a="add-window">${icon('window')}<span>Add window</span></button>
          <button class="btn danger" data-a="del">${icon('trash')}<span>Delete</span></button>
        </div>`;
      }
    } else if (s?.kind === 'opening') {
      const o = p.openings.find((x) => x.id === s.id);
      if (o) {
        html = `<div class="panel-head"><span class="chip-ic">${icon(o.kind)}</span><h2>${o.kind === 'door' ? 'Door' : 'Window'}</h2></div>
        ${this.lengthField('ow', 'Width', o.width, 'ruler')}
        ${this.lengthField('oh', 'Height', o.height, 'height')}
        ${o.kind === 'window' ? this.lengthField('os', 'Sill height', o.sill, 'height') : ''}
        ${this.lengthField('oo', 'From wall start', o.offset, 'ruler')}
        <div class="row-btns"><button class="btn danger" data-a="del">${icon('trash')}<span>Delete</span></button></div>`;
      }
    }
    if (!html) html = this.planPanel();
    el.innerHTML = html;
  }

  private planPanel(): string {
    const p = this.plan;
    const rooms = detectRooms(p);
    const total = rooms.reduce((a, r) => a + r.clearArea, 0);
    const empty = p.walls.length === 0;
    return `<div class="panel-head"><span class="chip-ic">${icon('sample')}</span><h2>Plan</h2></div>
      ${
        empty
          ? `<div class="start"><p>Start with a room. Drag out a rectangle, or draw wall by wall with exact lengths.</p>
             <div class="row-btns"><button class="btn primary" data-a="tool-room">${icon('room')}<span>Rectangle room</span></button><button class="btn" data-a="tool-wall">${icon('wall')}<span>Draw walls</span></button></div>
             <button class="btn wide ghost" data-a="sample">${icon('sample')}<span>Or open the sample flat</span></button></div>`
          : `<div class="stats">
             <div class="stat"><span>${icon('room')}Rooms</span><b>${rooms.length}</b></div>
             <div class="stat"><span>${icon('ruler')}Floor area</span><b>${formatArea(total)}</b></div>
             <div class="stat"><span>${icon('wall')}Walls</span><b>${p.walls.length}</b></div>
             <div class="stat"><span>${icon('sofa')}Pieces</span><b>${p.items.length}</b></div></div>
             ${rooms.length ? `<ul class="rooms">${rooms.map((r, i) => `<li><span>${icon('room')}Room ${i + 1}</span><b>${formatArea(r.clearArea)}</b></li>`).join('')}</ul>` : `<p class="fine">${icon('info')} Close the walls into a loop to get a room with a floor and an area.</p>`}`
      }
      ${
        this.issues.length
          ? `<h3>${icon('warning')}Placement warnings <em>${new Set(this.issues.map((i) => i.itemId)).size}</em></h3><ul class="issues click">${dedupe(
              this.issues,
            )
              .slice(0, 8)
              .map(
                (i) =>
                  `<li><button data-a="goto" data-id="${i.itemId}">${icon('warning')}<span><b>${esc(itemName(p, i.itemId))}</b> — ${esc(describeIssue(i, p).toLowerCase())}</span></button></li>`,
              )
              .join('')}</ul>`
          : empty
            ? ''
            : `<p class="ok-line">${icon('ok')}<span>Everything fits — no overlaps</span></p>`
      }
      <h3>${icon('layers')}Floor</h3>
      <div class="floors" role="group" aria-label="Floor material">${FLOORS.map((f) => `<button class="floor ${f === p.floor ? 'on' : ''}" data-floor="${f}" aria-pressed="${f === p.floor}"><img src="${floorSwatch(f)}" alt="" width="40" height="40" /><span>${FLOOR_NAMES[f]}</span></button>`).join('')}</div>
      <h3>${icon('palette')}Walls</h3>
      <div class="swatches" role="group" aria-label="Wall colour">${WALL_COLORS.map((c) => `<button class="sw ${c === p.wallColor ? 'on' : ''}" data-wallcolor="${c}" style="--c:${c}" aria-label="Wall colour ${c}"></button>`).join('')}</div>
      ${this.lengthField('wh', 'Ceiling height', p.wallHeight, 'height')}
      <h3>${icon('sun')}Light</h3>
      <div class="seg mini" role="group" aria-label="Light preset">${LIGHTS.map((l) => `<button data-light="${l}" aria-pressed="${l === p.light}" class="${l === p.light ? 'on' : ''}">${icon(LIGHT_META[l].ic)}<span>${LIGHT_META[l].name}</span></button>`).join('')}</div>
      <h3>${icon('grid')}Settings</h3>
      <div class="seg mini" role="group" aria-label="Units"><button data-unit="m" class="${this.unit === 'm' ? 'on' : ''}" aria-pressed="${this.unit === 'm'}">${icon('ruler')}<span>Metres</span></button><button data-unit="cm" class="${this.unit === 'cm' ? 'on' : ''}" aria-pressed="${this.unit === 'cm'}">${icon('ruler')}<span>Centimetres</span></button></div>
      <label class="toggle"><input type="checkbox" data-k="snap" ${this.snap ? 'checked' : ''} /><i aria-hidden="true"></i>${icon('magnet')}<span>Snap to walls, angles and grid</span></label>
      <div class="row-btns"><button class="btn" data-a="new">${icon('file')}<span>New plan</span></button><button class="btn" data-a="sample">${icon('sample')}<span>Sample flat</span></button></div>
      <p class="fine">Everything stays in this browser. The address bar always holds the current plan, so a bookmark is a save.</p>`;
  }

  private onInspector(e: Event, final: boolean): void {
    const t = e.target as HTMLInputElement;
    const k = t.dataset.k;
    if (!k) return;
    const p = this.plan;
    const s = this.sel;
    const len = () => parseLength(t.value, this.unit);
    let next: Plan | null = null;
    if (k === 'snap') {
      this.snap = t.checked;
      write(LS.snap, this.snap ? '1' : '0');
      return;
    }
    if (k === 'label' && s?.kind === 'item')
      next = updateItem(p, s.id, { label: t.value.trim() ? t.value.slice(0, 60) : undefined });
    else if (k === 'color' && s?.kind === 'item') next = updateItem(p, s.id, { color: t.value });
    else if (!final)
      return; // lengths commit on change so half-typed numbers do not jump around
    else if (s?.kind === 'item' && (k === 'w' || k === 'd' || k === 'h')) {
      const l = len();
      if (l !== null && l >= 0.01 && l <= 20) next = updateItem(p, s.id, { [k]: l });
    } else if (k === 'rot' && s?.kind === 'item') {
      const d = Number(t.value.replace(/[^\d.-]/g, ''));
      if (Number.isFinite(d))
        next = updateItem(p, s.id, { rot: ((degToRad(d) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) });
    } else if (k === 'wl' && s?.kind === 'wall') {
      const l = len();
      if (l !== null) next = setWallLength(p, s.id, l);
    } else if (k === 'wt' && s?.kind === 'wall') {
      const l = len();
      if (l !== null) next = setWallThickness(p, s.id, l);
    } else if (s?.kind === 'opening' && (k === 'ow' || k === 'oh' || k === 'os' || k === 'oo')) {
      const l = len();
      const field = { ow: 'width', oh: 'height', os: 'sill', oo: 'offset' }[k] as 'width';
      if (l !== null) next = updateOpening(p, s.id, { [field]: l });
    } else if (k === 'wh') {
      const l = len();
      if (l !== null) next = setWallHeight(p, l);
    }
    if (next && next !== p) {
      this.inspectorLock = !final;
      this.commit(next, final ? undefined : `insp:${k}`);
      this.inspectorLock = false;
      if (final) this.history.seal();
    } else if (final) this.renderInspector(); // restore a rejected value
  }

  private onInspectorClick(e: Event): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    const p = this.plan;
    const s = this.sel;
    if (b.dataset.color && s?.kind === 'item') this.commit(updateItem(p, s.id, { color: b.dataset.color }));
    if (b.dataset.wallcolor) this.commit({ ...p, wallColor: b.dataset.wallcolor });
    if (b.dataset.floor) this.commit({ ...p, floor: b.dataset.floor as FloorMaterial });
    if (b.dataset.light) this.commit({ ...p, light: b.dataset.light as LightPreset });
    if (b.dataset.unit) {
      this.unit = b.dataset.unit as UnitSystem;
      write(LS.unit, this.unit);
      this.lib.refresh();
      this.refreshAll();
    }
    switch (b.dataset.a) {
      case 'rot90':
        if (s?.kind === 'item') this.commit(rotateItem(p, s.id, Math.PI / 2));
        break;
      case 'dup':
        if (s?.kind === 'item') {
          const r = duplicateItem(p, s.id);
          this.commit(r.plan);
          if (r.id) this.select({ kind: 'item', id: r.id });
        }
        break;
      case 'del':
        this.deleteSelection();
        break;
      case 'add-door':
      case 'add-window':
        if (s?.kind === 'wall') {
          const w = p.walls.find((x) => x.id === s.id)!;
          const r = addOpening(p, w.id, b.dataset.a === 'add-door' ? 'door' : 'window', wallLength(w) / 2);
          if (r.id) {
            this.commit(r.plan);
            this.select({ kind: 'opening', id: r.id });
          } else toast('No free space on this wall', 'warn');
        }
        break;
      case 'goto':
        this.select({ kind: 'item', id: b.dataset.id! });
        break;
      case 'tool-room':
        this.setTool('room');
        break;
      case 'tool-wall':
        this.setTool('wall');
        break;
      case 'sample':
        void this.loadSample();
        break;
      case 'new':
        void this.newPlan();
        break;
    }
    this.history.seal();
  }

  // ---- keyboard & drop -----------------------------------------------------------------

  private bindKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (document.querySelector('.modal-backdrop')) return;
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') {
        if (typing) return;
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if (mod && k === 'y') {
        e.preventDefault();
        this.redo();
        return;
      }
      if (mod && k === 's') {
        e.preventDefault();
        this.save();
        return;
      }
      if (mod && k === 'o') {
        e.preventDefault();
        $<HTMLInputElement>('#file-open').click();
        return;
      }
      if (typing) return;
      if (mod && k === 'd') {
        e.preventDefault();
        if (this.sel?.kind === 'item') {
          const r = duplicateItem(this.plan, this.sel.id);
          this.commit(r.plan);
          this.history.seal();
          if (r.id) this.select({ kind: 'item', id: r.id });
        }
        return;
      }
      if (mod || e.altKey) return;
      if (this.scene?.walking) {
        if (k === 'escape' || k === 'f') this.scene.setWalk(false);
        return;
      }
      if (this.editor.isDrawing() && /^[0-9.,]$/.test(e.key)) {
        e.preventDefault();
        void this.editor.typedLength(e.key);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        void this.setMode(this.mode === '2d' ? '3d' : '2d');
        return;
      }
      if (k === 'escape') {
        if (!this.editor.cancel()) {
          if (this.sel) this.select(null);
          else if (this.tool !== 'select') this.setTool('select');
        }
        return;
      }
      if (k === 'enter' && this.editor.isDrawing()) {
        this.editor.finishChain();
        return;
      }
      if (k === 'delete' || k === 'backspace') {
        if (this.sel) {
          e.preventDefault();
          this.deleteSelection();
        }
        return;
      }
      if (k === 'f' && this.mode === '3d') {
        void this.ensureScene().then((s) => s.setWalk(!s.walking));
        return;
      }
      if (k === '?') {
        void this.showHelp();
        return;
      }
      if (k === 'r' && this.sel?.kind === 'item') {
        this.commit(rotateItem(this.plan, this.sel.id, (e.shiftKey ? 15 : 90) * (Math.PI / 180)));
        this.history.seal();
        return;
      }
      if (k.startsWith('arrow') && this.sel?.kind === 'item') {
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 0.01;
        const it = this.plan.items.find((x) => x.id === this.sel!.id)!;
        const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
        const dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0;
        this.commit(
          updateItem(this.plan, it.id, {
            x: Math.round((it.x + dx) * 1000) / 1000,
            y: Math.round((it.y + dy) * 1000) / 1000,
          }),
          `nudge:${it.id}`,
        );
        return;
      }
      const tool = TOOLS.find((t) => t.key.toLowerCase() === k);
      if (tool && !e.shiftKey) this.setTool(tool.id);
    });
    window.addEventListener('keyup', (e) => {
      if (e.key.startsWith('Arrow')) this.history.seal();
    });
  }

  private bindDrop(): void {
    const stage = $('#stage');
    stage.addEventListener('dragover', (e) => {
      if (e.dataTransfer?.types.includes('text/x-space-item') || e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        stage.classList.add('drop');
      }
    });
    stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
    stage.addEventListener('drop', (e) => {
      e.preventDefault();
      stage.classList.remove('drop');
      const type = e.dataTransfer?.getData('text/x-space-item');
      if (type) {
        this.addFurniture(type, this.mode === '2d' ? this.editor.worldAt(e.clientX, e.clientY) : undefined);
        return;
      }
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      if (/\.glb$/i.test(f.name)) void this.importModel(f);
      else void this.openFile(f);
    });
  }
}

function dedupe(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => (seen.has(i.itemId) ? false : (seen.add(i.itemId), true)));
}

function itemName(p: Plan, id: string): string {
  const it = p.items.find((x) => x.id === id);
  return it ? (it.label ?? catalogEntry(it.type)?.name ?? 'Model') : 'Item';
}

function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function boot(): Promise<void> {
  let plan: Plan | null = null;
  let note = '';
  const hash = location.hash.slice(1);
  if (hash.startsWith('p1.')) {
    try {
      plan = await decodeShare(hash);
    } catch (e) {
      note = e instanceof PlanError ? `Shared link: ${e.message}` : 'The shared link could not be read';
    }
  }
  if (!plan) {
    const saved = read(LS.plan);
    if (saved) {
      try {
        plan = parsePlan(saved);
      } catch {
        plan = null;
      }
    }
  }
  const app = new App(plan ?? samplePlan());
  if (note) toast(note, 'warn', 5000);
  (window as unknown as { __planner: unknown }).__planner = {
    plan: () => app.plan,
    issues: () => app.issues,
    mode: () => app.mode,
    selection: () => app.sel,
    frameTime: () => app.scene?.frameTime ?? null,
    setMode: (m: '2d' | '3d') => app.setMode(m),
    scene: () => app.scene,
    /** Screen position (client px) of a plan point in the 2D view — used by the e2e and demo scripts. */
    toClient: (x: number, y: number) => {
      const r = app.editor.canvas.getBoundingClientRect();
      const v = app.editor.view;
      return { x: r.left + v.ox + x * v.scale, y: r.top + v.oy + y * v.scale };
    },
  };
  document.documentElement.classList.add('ready');
}

void boot();
