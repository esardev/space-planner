/**
 * The 3D view. Rebuilds walls, floors and furniture from the plan (only the parts that
 * changed), lights them by preset, and offers orbit, first-person walk, drag-to-move,
 * screenshots and a 360° turntable recording.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bounds, centroid, normalize, sub, type Vec2 } from '../core/geometry';
import {
  detectRooms,
  updateItem,
  vertices,
  wallAngle,
  wallLength,
  type Item,
  type LightPreset,
  type Plan,
} from '../core/plan';
import { catalogEntry } from '../core/catalog';
import { wallPieces } from '../core/wallpieces';
import { walkStep } from '../core/walk';
import { formatLength, type UnitSystem } from '../core/units';
import { buildFurniture, mat } from './furniture';
import { floorMaterial } from './materials';
import type { Selection } from '../ui/editor2d';

export interface SceneHost {
  plan(): Plan;
  commit(next: Plan, group?: string): void;
  seal(): void;
  selection(): Selection;
  select(sel: Selection): void;
  unit(): UnitSystem;
  issues(): Set<string>;
  models: Map<string, THREE.Object3D>;
  onWalk(on: boolean): void;
}

interface LightSpec {
  bg: string;
  ground: string;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  sun: string;
  sunI: number;
  sunPos: [number, number, number];
  env: number;
  lamps: number;
  exposure: number;
}

const LIGHTS: Record<LightPreset, LightSpec> = {
  day: {
    bg: '#cfdbe6',
    ground: '#a9b3a0',
    hemiSky: '#dceaff',
    hemiGround: '#8a7a66',
    hemi: 0.9,
    sun: '#fff4e2',
    sunI: 3.0,
    sunPos: [6, 12, 4],
    env: 0.55,
    lamps: 0,
    exposure: 1.0,
  },
  evening: {
    bg: '#3a2f45',
    ground: '#4b4038',
    hemiSky: '#ffb38a',
    hemiGround: '#2b2433',
    hemi: 0.45,
    sun: '#ff9a5a',
    sunI: 2.2,
    sunPos: [-10, 3.2, 6],
    env: 0.25,
    lamps: 5,
    exposure: 1.1,
  },
  night: {
    bg: '#0b1020',
    ground: '#161a24',
    hemiSky: '#3b4f86',
    hemiGround: '#0a0c12',
    hemi: 0.22,
    sun: '#8fa8ff',
    sunI: 0.35,
    sunPos: [4, 10, -6],
    env: 0.08,
    lamps: 9,
    exposure: 1.15,
  },
};

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Plan point → world (x, z). Plan y grows down the screen = +z. */
const W = (p: Vec2, y = 0) => new THREE.Vector3(p.x, y, p.y);

export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private labels: CSS2DRenderer;
  private orbit: OrbitControls;
  private structure = new THREE.Group();
  private furniture = new THREE.Group();
  private helpers = new THREE.Group();
  private wallLabels = new THREE.Group();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private ground: THREE.Mesh;
  private lamps: THREE.PointLight[] = [];
  private itemKeys = new Map<string, string>();
  private structKey = '';
  private lightKey = '';
  private active = false;
  private raf = 0;
  private clock = new THREE.Clock();
  private ray = new THREE.Raycaster();
  private drag: { id: string; grab: THREE.Vector3; moved: boolean } | null = null;
  private walkOn = false;
  private yaw = 0;
  private pitch = 0;
  private keys = new Set<string>();
  private look: { id: number; x: number; y: number } | null = null;
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private stickEl: HTMLElement;
  private recording = false;
  showLabels = true;
  lowWalls = false;
  private ro: ResizeObserver;
  private frameMs = 16;

  constructor(
    private readonly host: HTMLElement,
    private readonly app: SceneHost,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'gl';
    this.renderer.domElement.setAttribute('aria-label', '3D view of the plan');
    this.renderer.domElement.tabIndex = 0;
    host.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'labels';
    host.appendChild(this.labels.domElement);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);
    this.camera.position.set(8, 9, 12);
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.minDistance = 1.2;
    this.orbit.maxDistance = 80;
    this.orbit.addEventListener('change', () => this.request());

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: '#a9b3a0', roughness: 1 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.012;
    this.ground.receiveShadow = true;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(
      this.hemi,
      this.sun,
      this.sun.target,
      this.ground,
      this.structure,
      this.furniture,
      this.helpers,
      this.wallLabels,
    );

    this.stickEl = document.createElement('div');
    this.stickEl.className = 'stick';
    this.stickEl.innerHTML = '<span></span>';
    this.stickEl.hidden = true;
    host.appendChild(this.stickEl);

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('pointercancel', (e) => this.onUp(e));
    this.stickEl.addEventListener('pointerdown', (e) => this.onStick(e));
    this.stickEl.addEventListener('pointermove', (e) => this.onStick(e));
    this.stickEl.addEventListener('pointerup', (e) => this.onStick(e));
    this.stickEl.addEventListener('pointercancel', (e) => this.onStick(e));
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== el && this.walkOn) this.look = null;
    });
    window.addEventListener('keydown', (e) => {
      if (this.walkOn && !(e.target instanceof HTMLInputElement)) this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  // ---- lifecycle -----------------------------------------------------------------------

  setActive(on: boolean): void {
    this.active = on;
    if (on) {
      this.resize();
      this.request();
    } else if (this.walkOn) this.setWalk(false);
  }

  request(): void {
    if (!this.active || this.raf) return;
    this.raf = requestAnimationFrame(() => this.frame());
  }

  private resize(): void {
    const r = { width: this.host.clientWidth, height: this.host.clientHeight };
    if (r.width < 2 || r.height < 2 || this.recording) return;
    this.renderer.setSize(r.width, r.height, false);
    this.renderer.domElement.style.width = `${r.width}px`;
    this.renderer.domElement.style.height = `${r.height}px`;
    this.labels.setSize(r.width, r.height);
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  /** Average frame time in ms over the recent frames (for the perf readout and tests). */
  get frameTime(): number {
    return this.frameMs;
  }

  private frame(): void {
    this.raf = 0;
    if (!this.active) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.sync();
    let moving = false;
    if (this.walkOn) moving = this.stepWalk(dt);
    else moving = this.orbit.update();
    const t0 = performance.now();
    this.renderer.render(this.scene, this.camera);
    if (this.showLabels && !this.recording) this.labels.render(this.scene, this.camera);
    this.frameMs = this.frameMs * 0.9 + (performance.now() - t0) * 0.1;
    if (moving || this.walkOn || this.drag) this.raf = requestAnimationFrame(() => this.frame());
  }

  // ---- building ------------------------------------------------------------------------

  /** Bring the scene in line with the current plan. Cheap when nothing changed. */
  sync(): void {
    const plan = this.app.plan();
    const sk = JSON.stringify([
      plan.walls,
      plan.openings,
      plan.wallHeight,
      plan.floor,
      plan.wallColor,
      this.lowWalls,
      this.app.unit(),
    ]);
    if (sk !== this.structKey) {
      this.structKey = sk;
      this.buildStructure(plan);
    }
    const lk = `${plan.light}|${JSON.stringify(bounds(vertices(plan)))}`;
    if (lk !== this.lightKey) {
      this.lightKey = lk;
      this.applyLight(plan);
    }
    this.buildItems(plan);
    this.updateHelpers(plan);
  }

  private disposeGroup(g: THREE.Group): void {
    g.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== UNIT_BOX && o.userData.ownGeo) o.geometry.dispose();
      if (o instanceof CSS2DObject) o.element.remove();
    });
    g.clear();
  }

  private buildStructure(plan: Plan): void {
    this.disposeGroup(this.structure);
    this.disposeGroup(this.wallLabels);
    const H = this.lowWalls ? Math.min(1.15, plan.wallHeight) : plan.wallHeight;
    const wallMat = mat(plan.wallColor, 0.92);
    const capMat = mat(`#${new THREE.Color(plan.wallColor).multiplyScalar(0.62).getHexString()}`, 0.9);
    const frameMat = mat('#f4f2ee', 0.5);
    const glassMat = mat('#bfe3f2', 0.05, 0.1, { transparent: true, opacity: 0.28, depthWrite: false });
    const doorMat = mat('#b48a5f', 0.55);
    for (const w of plan.walls) {
      const L = wallLength(w);
      const ang = wallAngle(w);
      const dir = normalize(sub(w.b, w.a));
      const ops = plan.openings
        .filter((o) => o.wallId === w.id)
        .map((o) => ({ ...o, height: Math.min(o.height, H - o.sill) }));
      const at = (along: number, y: number) => W({ x: w.a.x + dir.x * along, y: w.a.y + dir.y * along }, y);
      const addBox = (
        m: THREE.Material,
        from: number,
        to: number,
        bottom: number,
        top: number,
        thick: number,
        shift = 0,
      ) => {
        if (to - from < 1e-4 || top - bottom < 1e-4) return null;
        const mesh = new THREE.Mesh(UNIT_BOX, m);
        mesh.scale.set(to - from, top - bottom, thick);
        mesh.position.copy(at((from + to) / 2, (bottom + top) / 2));
        if (shift) {
          mesh.position.x += -dir.y * shift;
          mesh.position.z += dir.x * shift;
        }
        mesh.rotation.y = -ang;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.structure.add(mesh);
        return mesh;
      };
      for (const p of wallPieces(L, H, ops, w.thickness / 2))
        addBox(wallMat, p.from, p.to, p.bottom, p.top, w.thickness);
      if (this.lowWalls)
        addBox(capMat, -w.thickness / 2, L + w.thickness / 2, H, H + 0.012, w.thickness + 0.002);
      for (const o of ops) {
        if (o.sill >= H) continue;
        const f = 0.05;
        const a = o.offset - o.width / 2;
        const b = o.offset + o.width / 2;
        const top = Math.min(o.sill + o.height, H);
        const t = w.thickness + 0.02;
        if (o.kind === 'window') {
          addBox(frameMat, a, b, o.sill, o.sill + f, t);
          if (top < H - 1e-3) addBox(frameMat, a, b, top - f, top, t);
          addBox(frameMat, a, a + f, o.sill, top, t);
          addBox(frameMat, b - f, b, o.sill, top, t);
          addBox(frameMat, o.offset - 0.02, o.offset + 0.02, o.sill, top, 0.05);
          const g = addBox(glassMat, a + f, b - f, o.sill + f, top - f, 0.012);
          if (g) g.castShadow = false;
        } else {
          addBox(frameMat, a - f, a, 0, top, t);
          addBox(frameMat, b, b + f, 0, top, t);
          if (top < H - 1e-3) addBox(frameMat, a - f, b + f, top - f, top, t);
          // a leaf standing ajar on its hinge at `a`, swung into the left-hand side
          const leafW = o.width - 0.02;
          const pivot = new THREE.Group();
          const hinge = at(a + 0.01, 0);
          pivot.position.set(hinge.x - dir.y * (w.thickness / 2), 0, hinge.z + dir.x * (w.thickness / 2));
          pivot.rotation.y = -ang - 0.55 * Math.PI * 0.5;
          const leaf = new THREE.Mesh(UNIT_BOX, doorMat);
          leaf.scale.set(leafW, Math.min(2.05, top - 0.02), 0.04);
          leaf.position.set(leafW / 2, leaf.scale.y / 2, -0.02);
          leaf.castShadow = true;
          pivot.add(leaf);
          const knob = new THREE.Mesh(UNIT_BOX, mat('#c9ccd1', 0.3, 0.9));
          knob.scale.set(0.12, 0.02, 0.06);
          knob.position.set(leafW - 0.09, 1.0, -0.02);
          pivot.add(knob);
          this.structure.add(pivot);
        }
      }
      // dimension label above the wall
      const tag = document.createElement('div');
      tag.className = 'tag3d';
      tag.textContent = formatLength(L, this.app.unit());
      const lbl = new CSS2DObject(tag);
      lbl.position.copy(at(L / 2, H + 0.18));
      this.wallLabels.add(lbl);
    }
    // floors per room; a slab under everything when nothing is closed yet
    const rooms = detectRooms(plan);
    const fm = floorMaterial(plan.floor);
    for (const r of rooms) {
      const shape = new THREE.Shape(r.polygon.map((p) => new THREE.Vector2(p.x, -p.y)));
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, fm);
      mesh.userData.ownGeo = true;
      mesh.receiveShadow = true;
      mesh.position.y = 0.001;
      this.structure.add(mesh);
      const tag = document.createElement('div');
      tag.className = 'tag3d room';
      tag.textContent = `${r.clearArea.toFixed(2)} m²`;
      const lbl = new CSS2DObject(tag);
      const c = centroid(r.polygon);
      lbl.position.set(c.x, 0.05, c.y);
      this.wallLabels.add(lbl);
    }
    this.wallLabels.visible = this.showLabels;
    this.request();
  }

  private buildItems(plan: Plan): void {
    const seen = new Set<string>();
    for (const it of plan.items) {
      seen.add(it.id);
      const key = JSON.stringify(it);
      const existing = this.furniture.getObjectByName(it.id);
      if (existing && this.itemKeys.get(it.id) === key) continue;
      const shapeKey = JSON.stringify([it.type, it.w, it.d, it.h, it.color, it.model]);
      if (existing && existing.userData.shapeKey === shapeKey) {
        this.place(existing, it);
      } else {
        if (existing) this.furniture.remove(existing);
        const g = this.makeItem(it);
        g.userData.shapeKey = shapeKey;
        this.place(g, it);
        this.furniture.add(g);
      }
      this.itemKeys.set(it.id, key);
    }
    for (const ch of [...this.furniture.children]) {
      if (!seen.has(ch.name)) {
        this.furniture.remove(ch);
        this.itemKeys.delete(ch.name);
      }
    }
  }

  private makeItem(it: Item): THREE.Group {
    if (it.model) {
      const src = this.app.models.get(it.model);
      const g = new THREE.Group();
      g.name = it.id;
      if (src) {
        const obj = src.clone(true);
        const box = new THREE.Box3().setFromObject(obj);
        const size = box.getSize(new THREE.Vector3());
        const k = Math.min(
          it.w / Math.max(size.x, 1e-6),
          it.d / Math.max(size.z, 1e-6),
          it.h / Math.max(size.y, 1e-6),
        );
        obj.scale.multiplyScalar(k);
        const b2 = new THREE.Box3().setFromObject(obj);
        const c = b2.getCenter(new THREE.Vector3());
        obj.position.sub(new THREE.Vector3(c.x, b2.min.y, c.z));
        obj.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        g.add(obj);
      } else {
        const ph = new THREE.Mesh(UNIT_BOX, mat('#8891a0', 0.8, 0, { transparent: true, opacity: 0.5 }));
        ph.scale.set(it.w, it.h, it.d);
        ph.position.y = it.h / 2;
        g.add(ph);
      }
      return g;
    }
    return buildFurniture(it);
  }

  private place(g: THREE.Object3D, it: Item): void {
    g.position.set(it.x, 0, it.y);
    g.rotation.y = -it.rot;
    g.userData.itemId = it.id;
  }

  private updateHelpers(plan: Plan): void {
    this.helpers.clear();
    const sel = this.app.selection();
    const bad = this.app.issues();
    for (const it of plan.items) {
      const isSel = sel?.kind === 'item' && sel.id === it.id;
      if (!isSel && !bad.has(it.id)) continue;
      const g = this.furniture.getObjectByName(it.id);
      if (!g) continue;
      const box = new THREE.Box3().setFromObject(g);
      box.expandByScalar(0.02);
      const helper = new THREE.Box3Helper(box, new THREE.Color(isSel ? '#ff7a2e' : '#ff3b4e'));
      this.helpers.add(helper);
      if (isSel) {
        const tag = document.createElement('div');
        tag.className = 'tag3d sel';
        const u = this.app.unit();
        tag.textContent = `${it.label ?? catalogEntry(it.type)?.name ?? 'Model'} · ${formatLength(it.w, u)} × ${formatLength(it.d, u)} × ${formatLength(it.h, u)}`;
        const lbl = new CSS2DObject(tag);
        lbl.position.set(it.x, box.max.y + 0.15, it.y);
        this.helpers.add(lbl);
      }
    }
    // CSS2D labels removed from the group must also leave the DOM
    for (const el of [...this.labels.domElement.querySelectorAll('.tag3d.sel')]) {
      if (!this.helpers.children.some((c) => c instanceof CSS2DObject && c.element === el)) el.remove();
    }
  }

  private applyLight(plan: Plan): void {
    const L = LIGHTS[plan.light];
    this.scene.background = new THREE.Color(L.bg);
    this.scene.fog = new THREE.Fog(L.bg, 40, 160);
    (this.ground.material as THREE.MeshStandardMaterial).color.set(L.ground);
    this.hemi.color.set(L.hemiSky);
    this.hemi.groundColor.set(L.hemiGround);
    this.hemi.intensity = L.hemi;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
    this.scene.environmentIntensity = L.env;
    this.renderer.toneMappingExposure = L.exposure;
    const b = bounds(vertices(plan));
    const c = new THREE.Vector3((b.min.x + b.max.x) / 2, 0, (b.min.y + b.max.y) / 2);
    const r = Math.max(4, Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y) / 2 + 1);
    const dir = new THREE.Vector3(...L.sunPos).normalize();
    this.sun.position.copy(c).addScaledVector(dir, r * 3);
    this.sun.target.position.copy(c);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r * 1.2;
    cam.right = cam.top = r * 1.2;
    cam.near = 0.5;
    cam.far = r * 7;
    cam.updateProjectionMatrix();
    for (const l of this.lamps) this.scene.remove(l);
    this.lamps = [];
    if (L.lamps > 0) {
      const sources = plan.items.filter((it) => it.type === 'floor-lamp' || it.type === 'nightstand');
      for (const it of sources.slice(0, 6)) {
        const h = it.type === 'floor-lamp' ? it.h - 0.25 : it.h + 0.3;
        const lamp = new THREE.PointLight('#ffc98a', L.lamps * (it.type === 'floor-lamp' ? 1 : 0.5), 7, 1.6);
        lamp.position.set(it.x, h, it.y);
        this.lamps.push(lamp);
        this.scene.add(lamp);
      }
      // a soft ceiling light per room so night is readable
      for (const room of detectRooms(plan)) {
        const cc = centroid(room.polygon);
        const lamp = new THREE.PointLight('#ffe2b8', L.lamps * 0.9, 9, 1.4);
        lamp.position.set(cc.x, plan.wallHeight - 0.2, cc.y);
        this.lamps.push(lamp);
        this.scene.add(lamp);
      }
    }
    this.request();
  }

  setLabels(on: boolean): void {
    this.showLabels = on;
    this.wallLabels.visible = on;
    this.labels.domElement.style.display = on ? '' : 'none';
    this.request();
  }

  setLowWalls(on: boolean): void {
    this.lowWalls = on;
    this.request();
  }

  /** Point the orbit camera at the whole plan from a pleasant three-quarter angle. */
  frameAll(): void {
    const plan = this.app.plan();
    const pts = vertices(plan);
    const b = bounds(
      pts.length
        ? pts
        : [
            { x: -3, y: -3 },
            { x: 3, y: 3 },
          ],
    );
    const c = new THREE.Vector3((b.min.x + b.max.x) / 2, 0.6, (b.min.y + b.max.y) / 2);
    const r = Math.max(3, Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y) / 2);
    const v = THREE.MathUtils.degToRad(this.camera.fov);
    const h = 2 * Math.atan(Math.tan(v / 2) * this.camera.aspect);
    const fit = (r / Math.sin(Math.min(v, h) / 2)) * 1.05;
    this.orbit.target.copy(c);
    this.camera.position.set(c.x + fit * 0.42, c.y + fit * 0.62, c.z + fit * 0.66);
    this.orbit.update();
    this.request();
  }

  // ---- scripted camera (demo recording and tests) --------------------------------------

  /** Put the orbit camera at `azimuth` radians around the target, keeping its distance and height. */
  orbitTo(azimuth: number): void {
    const off = this.camera.position.clone().sub(this.orbit.target);
    const rh = Math.hypot(off.x, off.z);
    this.camera.position.set(
      this.orbit.target.x + Math.sin(azimuth) * rh,
      this.camera.position.y,
      this.orbit.target.z + Math.cos(azimuth) * rh,
    );
    this.camera.lookAt(this.orbit.target);
  }

  /** Current orbit azimuth, radians. */
  get azimuth(): number {
    const off = this.camera.position.clone().sub(this.orbit.target);
    return Math.atan2(off.x, off.z);
  }

  /** Place the walking eye (walk mode must be on). */
  walkPose(x: number, z: number, yaw: number, pitch = -0.05): void {
    this.camera.position.set(x, 1.6, z);
    this.yaw = yaw;
    this.pitch = pitch;
    this.applyLook();
  }

  /** Synchronously bring the scene up to date and draw one frame. */
  renderNow(): void {
    this.sync();
    this.renderer.render(this.scene, this.camera);
    if (this.showLabels) this.labels.render(this.scene, this.camera);
  }

  // ---- picking and dragging -----------------------------------------------------------

  private ndc(e: PointerEvent): THREE.Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
  }

  private floorPoint(e: PointerEvent): THREE.Vector3 | null {
    this.ray.setFromCamera(this.ndc(e), this.camera);
    const hit = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit) ? hit : null;
  }

  private pick(e: PointerEvent): string | null {
    this.ray.setFromCamera(this.ndc(e), this.camera);
    const hits = this.ray.intersectObjects(this.furniture.children, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.itemId) o = o.parent;
      if (o) return o.userData.itemId as string;
    }
    return null;
  }

  private onDown(e: PointerEvent): void {
    if (this.walkOn) {
      if (
        e.pointerType === 'mouse' &&
        document.pointerLockElement !== this.renderer.domElement &&
        this.renderer.domElement.requestPointerLock
      ) {
        try {
          const p = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
          p?.catch?.(() => undefined);
        } catch {
          /* pointer lock may be refused; drag-to-look still works */
        }
      }
      this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const id = this.pick(e);
    if (!id) {
      this.app.select(null);
      this.request();
      return;
    }
    this.app.select({ kind: 'item', id });
    const it = this.app.plan().items.find((x) => x.id === id);
    const fp = this.floorPoint(e);
    if (it && fp) {
      this.drag = { id, grab: new THREE.Vector3(fp.x - it.x, 0, fp.z - it.y), moved: false };
      this.orbit.enabled = false;
      this.renderer.domElement.setPointerCapture(e.pointerId);
    }
    this.request();
  }

  private onMove(e: PointerEvent): void {
    if (this.walkOn) {
      if (document.pointerLockElement === this.renderer.domElement) this.turn(e.movementX, e.movementY);
      else if (this.look && this.look.id === e.pointerId) {
        this.turn(e.clientX - this.look.x, e.clientY - this.look.y);
        this.look.x = e.clientX;
        this.look.y = e.clientY;
      }
      return;
    }
    if (!this.drag) {
      if (e.pointerType === 'mouse') this.renderer.domElement.style.cursor = this.pick(e) ? 'grab' : '';
      return;
    }
    const fp = this.floorPoint(e);
    if (!fp) return;
    const x = Math.round((fp.x - this.drag.grab.x) * 100) / 100;
    const y = Math.round((fp.z - this.drag.grab.z) * 100) / 100;
    this.drag.moved = true;
    this.app.commit(updateItem(this.app.plan(), this.drag.id, { x, y }), `move3d:${this.drag.id}`);
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  private onUp(e: PointerEvent): void {
    if (this.look?.id === e.pointerId) this.look = null;
    if (this.drag) {
      this.drag = null;
      this.orbit.enabled = true;
      this.app.seal();
      this.renderer.domElement.style.cursor = '';
      this.request();
    }
  }

  // ---- walking ---------------------------------------------------------------------------

  get walking(): boolean {
    return this.walkOn;
  }

  setWalk(on: boolean): void {
    if (on === this.walkOn) return;
    this.walkOn = on;
    this.orbit.enabled = !on;
    this.stickEl.hidden = !on || !matchMedia('(pointer: coarse)').matches;
    if (on) {
      const plan = this.app.plan();
      const rooms = detectRooms(plan);
      const start = rooms.length
        ? centroid(rooms[0]!.polygon)
        : { x: this.orbit.target.x, y: this.orbit.target.z };
      // find a free spot near the room centre
      let p = start;
      for (let k = 0; k < 40 && walkStep(plan, p, p) !== p; k++)
        p = { x: start.x + Math.cos(k) * k * 0.1, y: start.y + Math.sin(k) * k * 0.1 };
      this.camera.position.set(p.x, 1.6, p.y);
      this.yaw = Math.atan2(
        -(this.orbit.target.x - this.camera.position.x),
        -(this.orbit.target.z - this.camera.position.z),
      );
      this.pitch = -0.05;
      this.applyLook();
    } else {
      if (document.pointerLockElement) document.exitPointerLock();
      this.frameAll();
    }
    this.app.onWalk(on);
    this.request();
  }

  private turn(dx: number, dy: number): void {
    this.yaw -= dx * 0.0032;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * 0.0028));
    this.applyLook();
    this.request();
  }

  private applyLook(): void {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  private stepWalk(dt: number): boolean {
    let f = 0;
    let s = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD')) s += 1;
    if (this.keys.has('KeyA')) s -= 1;
    if (this.keys.has('ArrowLeft')) this.turn(-220 * dt * 4, 0);
    if (this.keys.has('ArrowRight')) this.turn(220 * dt * 4, 0);
    if (this.stick) {
      f -= this.stick.dy;
      s += this.stick.dx;
    }
    if (!f && !s) return false;
    const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 2.6 : 1.4) * dt;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const to = {
      x: this.camera.position.x + (fx * f - fz * s) * speed,
      y: this.camera.position.z + (fz * f + fx * s) * speed,
    };
    const p = walkStep(this.app.plan(), { x: this.camera.position.x, y: this.camera.position.z }, to);
    this.camera.position.x = p.x;
    this.camera.position.z = p.y;
    return true;
  }

  private onStick(e: PointerEvent): void {
    const r = this.stickEl.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const knob = this.stickEl.firstElementChild as HTMLElement;
    if (e.type === 'pointerdown') {
      this.stickEl.setPointerCapture(e.pointerId);
      this.stick = { id: e.pointerId, x: cx, y: cy, dx: 0, dy: 0 };
    }
    if (!this.stick || this.stick.id !== e.pointerId) return;
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      this.stick = null;
      knob.style.transform = '';
      return;
    }
    const max = r.width / 2;
    let dx = (e.clientX - cx) / max;
    let dy = (e.clientY - cy) / max;
    const l = Math.hypot(dx, dy);
    if (l > 1) {
      dx /= l;
      dy /= l;
    }
    this.stick.dx = dx;
    this.stick.dy = dy;
    knob.style.transform = `translate(${dx * max * 0.6}px, ${dy * max * 0.6}px)`;
    this.request();
  }

  // ---- export --------------------------------------------------------------------------

  /** Render one clean frame (no labels) and return it as a PNG. */
  screenshot(): Promise<Blob> {
    this.sync();
    this.helpers.visible = false;
    this.renderer.render(this.scene, this.camera);
    return new Promise((resolve, reject) => {
      this.renderer.domElement.toBlob((b) => {
        this.helpers.visible = true;
        this.request();
        if (b) resolve(b);
        else reject(new Error('The browser could not encode the image'));
      }, 'image/png');
    });
  }

  static recorderType(): { mime: string; ext: string } | null {
    if (typeof MediaRecorder === 'undefined') return null;
    for (const [mime, ext] of [
      ['video/mp4;codecs=avc1.42E01E', 'mp4'],
      ['video/mp4', 'mp4'],
      ['video/webm;codecs=vp9', 'webm'],
      ['video/webm;codecs=vp8', 'webm'],
      ['video/webm', 'webm'],
    ] as const) {
      if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
    }
    return null;
  }

  /**
   * Fly the camera once around the plan and record it with MediaRecorder.
   * `onProgress` gets 0…1; resolves with the video blob and its extension.
   */
  async recordTurntable(
    seconds: number,
    onProgress: (p: number) => void,
    signal?: AbortSignal,
  ): Promise<{ blob: Blob; ext: string }> {
    const type = Scene3D.recorderType();
    if (!type) throw new Error('This browser cannot record video (MediaRecorder is missing)');
    if (this.walkOn) this.setWalk(false);
    this.frameAll();
    this.sync();
    this.recording = true;
    this.helpers.visible = false;
    this.labels.domElement.style.visibility = 'hidden';
    const canvas = this.renderer.domElement;
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise<void>((res) => (rec.onstop = () => res()));
    const target = this.orbit.target.clone();
    const off = this.camera.position.clone().sub(target);
    const radius = Math.hypot(off.x, off.z);
    const height = off.y;
    const a0 = Math.atan2(off.x, off.z);
    rec.start(250);
    const t0 = performance.now();
    await new Promise<void>((res) => {
      const tick = () => {
        const p = Math.min(1, (performance.now() - t0) / (seconds * 1000));
        const a = a0 + p * Math.PI * 2;
        this.camera.position.set(
          target.x + Math.sin(a) * radius,
          target.y + height,
          target.z + Math.cos(a) * radius,
        );
        this.camera.lookAt(target);
        this.renderer.render(this.scene, this.camera);
        onProgress(p);
        if (p >= 1 || signal?.aborted) res();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    rec.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
    this.recording = false;
    this.helpers.visible = true;
    this.labels.domElement.style.visibility = '';
    this.orbit.update();
    this.request();
    if (signal?.aborted) throw new DOMException('Recording cancelled', 'AbortError');
    return { blob: new Blob(chunks, { type: type.mime.split(';')[0] }), ext: type.ext };
  }

  /** Parse a .glb and report its native size in metres (glTF units are metres). */
  static async loadGLB(buf: ArrayBuffer): Promise<{ object: THREE.Object3D; size: THREE.Vector3 }> {
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buf, '');
    const object = gltf.scene;
    const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
    return { object, size };
  }
}
