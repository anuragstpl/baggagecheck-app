// The checkpoint in 3D: the officer's desk seen from behind it, the traveller across the desk,
// the queue, the belt and the X-ray machine, and the X-ray monitor (drawn into the lower part of
// the same canvas). People are Bob models in flat colour with an ink line.
import * as THREE from "three";
import { OutlineEffect } from "three/examples/jsm/effects/OutlineEffect.js";
import { INK, Person, loadModel, randomLook, toon, type Look, type Mood } from "./cast";

const BASE = import.meta.env.BASE_URL || "/";
const M = (f: string) => `${BASE}models/${f}`;

export interface BagItem { kind: string; x: number; y: number; rot: number; under: boolean; banned: boolean }

/** Kind ids whose model group has another name (the scene camera is called "camera"). */
const NODE: Record<string, string> = { camera: "camera_kit" };
/** The bag's inside, in metres, for laying items out. */
const BAG_W = 0.56, BAG_H = 0.38;
/** How big each kind lies in the bag (bag units, from the core) to fit the model to. */
export const SIZE: Record<string, [number, number]> = {
  shirt: [0.34, 0.26], jeans: [0.38, 0.24], shoes: [0.26, 0.2], book: [0.2, 0.26], laptop: [0.42, 0.3], phone: [0.08, 0.15],
  headphones: [0.18, 0.18], camera: [0.16, 0.12], toothbrush: [0.04, 0.2], small_bottle: [0.06, 0.12], keys: [0.1, 0.1],
  teddy: [0.2, 0.24], umbrella: [0.06, 0.4], sandwich: [0.14, 0.12], sunglasses: [0.14, 0.06], charger: [0.1, 0.1],
  power_bank: [0.08, 0.14], hairdryer: [0.2, 0.16], toy_car: [0.12, 0.07], banana: [0.16, 0.08], wallet: [0.1, 0.08],
  spoon: [0.04, 0.14], knife: [0.05, 0.16], scissors: [0.07, 0.16], big_bottle: [0.08, 0.26], perfume: [0.08, 0.12],
  lighter: [0.04, 0.07], aerosol: [0.06, 0.18], fireworks: [0.14, 0.12], hammer: [0.08, 0.24], wrench: [0.06, 0.22],
  crab: [0.16, 0.12], snow_globe: [0.1, 0.1], durian: [0.16, 0.16],
};

const XC: Record<string, string> = { m: "#1d3a8f", o: "#ea8a2a", p: "#47a84f" };
const xmats = new Map<string, THREE.ShaderMaterial>();
function xrayMat(cls: string, outline = false): THREE.ShaderMaterial {
  const key = cls + (outline ? "!" : "");
  let m = xmats.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(XC[cls] ?? XC.p) }, k: { value: cls === "m" ? 0.95 : cls === "o" ? 0.6 : cls === "b" ? 0.16 : 0.45 }, edge: { value: outline ? 1 : 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 tint; uniform float k; uniform float edge; varying vec3 vN; varying vec3 vV;
        void main(){ float e = 1.0-abs(dot(normalize(vN), normalize(vV))); float a = k*(0.55+0.45*e);
          vec3 c = mix(vec3(1.0), tint, a); if (edge > 0.5 && e > 0.72) c = mix(c, vec3(0.05,0.08,0.3), 0.8); gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    });
    xmats.set(key, m);
  }
  return m;
}

/** A simple walk: from a to b over `secs`, facing the way it goes, then facing `face`. */
interface Walk { p: Person; from: THREE.Vector3; to: THREE.Vector3; t: number; secs: number; face: number; then?: () => void; clip?: string }

export class Checkpoint {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
  effect: OutlineEffect;
  xscene = new THREE.Scene();
  xcam = new THREE.OrthographicCamera(-0.33, 0.33, 0.24, -0.24, 0.01, 5);
  /** Where the X-ray monitor is on the page (CSS px), or null when it isn't shown. */
  xrect: DOMRect | null = null;
  xbag = new THREE.Group();
  xitems: THREE.Object3D[] = [];
  scanner = 0;
  base!: { scene: THREE.Object3D; clips: THREE.AnimationClip[] };
  items!: THREE.Object3D;
  people: Person[] = [];
  walks: Walk[] = [];
  current: Person | null = null;
  queue: Person[] = [];
  belt: THREE.Object3D[] = [];
  popups: Array<{ o: THREE.Object3D; t: number }> = [];
  deskProps: Record<string, THREE.Object3D> = {};
  idle = false;
  private w = 1;
  private h = 1;
  private t = 0;
  private photoRT = new THREE.WebGLRenderTarget(240, 300);
  private photoScene = new THREE.Scene();
  private photoCam = new THREE.PerspectiveCamera(30, 240 / 300, 0.1, 10);

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;
    this.effect = new OutlineEffect(this.renderer, { defaultThickness: 0.004, defaultColor: INK.toArray() as [number, number, number] });
    this.scene.background = new THREE.Color("#dfe6ec");
    this.scene.fog = new THREE.Fog("#dfe6ec", 9, 18);
    this.xscene.background = new THREE.Color("#f7f9fb");
    this.xcam.position.set(0, 2, 0);
    this.xcam.lookAt(0, 0, 0);
    this.xscene.add(this.xbag);
    this.photoScene.background = new THREE.Color("#cfe0ec");
    this.photoScene.add(new THREE.HemisphereLight("#ffffff", "#b8b0a0", 2.2));
    const pl = new THREE.DirectionalLight("#ffffff", 1.2);
    pl.position.set(0.5, 1.5, 2);
    this.photoScene.add(pl);
    this.photoCam.position.set(0, 1.1, 1.75);
    this.photoCam.lookAt(0, 1.06, 0);
  }

  async load(): Promise<void> {
    const [person, items, set] = await Promise.all([loadModel(M("person.glb")), loadModel(M("items.glb")), loadModel(M("checkpoint.glb"))]);
    this.base = person;
    this.items = items.scene;
    this.buildRoom(set.scene);
  }

  private buildRoom(set: THREE.Object3D): void {
    const s = this.scene;
    s.add(new THREE.HemisphereLight("#ffffff", "#c8c2b6", 1.7));
    const sun = new THREE.DirectionalLight("#fff6e8", 1.9);
    sun.position.set(2.5, 6, -2);
    sun.target.position.set(0, 0, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 5, bottom: -3, near: 1, far: 16 });
    sun.shadow.bias = -0.0006;
    s.add(sun, sun.target);
    // floor of big pale tiles, the back wall with windows and the sky
    const tile = document.createElement("canvas");
    tile.width = tile.height = 128;
    const g = tile.getContext("2d")!;
    g.fillStyle = "#e7e2d8";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "#cfc8ba";
    g.lineWidth = 3;
    g.strokeRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(tile);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(12, 12);
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshLambertMaterial({ map: tex }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 3;
    floor.receiveShadow = true;
    s.add(floor);
    const sky = document.createElement("canvas");
    sky.width = 4;
    sky.height = 256;
    const sg = sky.getContext("2d")!;
    const grad = sg.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#7fb6e0");
    grad.addColorStop(0.7, "#cfe6f5");
    grad.addColorStop(1, "#eaf2ee");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 4, 256);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 2.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sky), fog: false }));
    win.position.set(0, 1.7, 7.0);
    win.rotation.y = Math.PI;
    s.add(win);
    const plane = this.planeTail();
    plane.position.set(-1.6, 1.2, 7.4);
    s.add(plane);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), toon("#eef0f2"));
    wall.position.set(0, 3, 7.05);
    wall.rotation.y = Math.PI;
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(14, 0.4), toon("#e4e7ea"));
    hole.position.set(0, 0.2, 7.04);
    hole.rotation.y = Math.PI;
    s.add(hole);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.2), toon("#eef0f2"));
    top.position.set(0, 4.1, 7.04);
    top.rotation.y = Math.PI;
    s.add(top);
    void wall;
    // the set pieces from Bob, in toon colour
    set.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      m.material = toon(mat.color ?? "#cccccc", { shine: mat.name === "lamp" });
      m.castShadow = true;
      m.receiveShadow = true;
    });
    // the desk sits a little lower so the traveller shows from the hips up
    for (const n of ["desk_body", "desk_top", "desk_stripe", "monitor", "stamp", "ink_pad", "mug", "coffee", "plant_pot", "plant_leaves", "radio"]) {
      const o = set.getObjectByName(n);
      if (!o) continue;
      this.deskProps[n] = o;
    }
    const desk = new THREE.Group();
    Object.values(this.deskProps).forEach((o) => desk.add(o));
    desk.scale.set(1, 0.84, 1);
    s.add(desk, set);
    if (this.deskProps.monitor) this.deskProps.monitor.visible = false;
    for (const n of ["belt_frame", "belt_top", "xray_box", "xray_band", "xray_light", "curtain"]) {
      const o = set.getObjectByName(n);
      if (o) o.position.set(o.position.x + 0.3, o.position.y, o.position.z + 0.9);
    }
    const board = set.getObjectByName("board");
    if (board) this.departures(board);
    this.setDesk(0);
  }

  /** The plane parked outside: a tail fin and a fuselage, seen through the window. */
  private planeTail(): THREE.Object3D {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 5, 6, 16), toon("#f4f6f8"));
    body.rotation.z = Math.PI / 2;
    body.position.y = 0.7;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 1.2), toon("#2f6f8f"));
    fin.position.set(2.4, 1.6, 0);
    fin.rotation.z = -0.35;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 1.12), toon("#e88a3a"));
    stripe.position.set(0, 0.6, 0);
    g.add(body, fin, stripe);
    g.traverse((o) => ((o as THREE.Mesh).material && ((o as THREE.Mesh).material as THREE.Material & { fog?: boolean }).fog !== undefined) && (((o as THREE.Mesh).material as THREE.MeshToonMaterial).fog = false));
    return g;
  }

  /** The departures board: a canvas of flights on the board's face. */
  private departures(board: THREE.Object3D): void {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1d2228";
    g.fillRect(0, 0, 512, 200);
    g.font = "bold 26px 'Barlow Condensed', sans-serif";
    g.fillStyle = "#f2c14e";
    g.fillText("DEPARTURES", 18, 34);
    const rows = [["BC 214", "LISBON", "ON TIME"], ["BC 380", "TOKYO", "BOARDING"], ["BC 117", "NAIROBI", "ON TIME"], ["BC 902", "TORONTO", "GATE 4"]];
    g.font = "22px 'Barlow Condensed', sans-serif";
    rows.forEach((r, i) => {
      g.fillStyle = "#e8eef2";
      g.fillText(r[0], 18, 72 + i * 32);
      g.fillText(r[1], 140, 72 + i * 32);
      g.fillStyle = i === 1 ? "#7fd18b" : "#e8eef2";
      g.fillText(r[2], 360, 72 + i * 32);
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.82), new THREE.MeshBasicMaterial({ map: tex }));
    board.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(board);
    face.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z - 0.01);
    face.rotation.y = Math.PI;
    this.scene.add(face);
  }

  /** Desk upgrades: 1 a plant, 2 a mug of coffee, 3 a radio. */
  setDesk(level: number): void {
    const show: Record<string, boolean> = { plant_pot: level >= 1, plant_leaves: level >= 1, mug: level >= 2, coffee: level >= 2, radio: level >= 3 };
    for (const [n, on] of Object.entries(show)) if (this.deskProps[n]) this.deskProps[n].visible = on;
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    // the officer's eyes, looking across the desk at the traveller; the scene is framed in the
    // top part of the screen, above the documents
    const tall = w / h < 0.6;
    this.cam.fov = tall ? 52 : 42;
    this.cam.position.set(0.15, 2.12, -1.85);
    this.cam.lookAt(-0.05, 0.98, 1.3);
    this.cam.setViewOffset(w, h, 0, h * (this.idle ? 0.12 : tall ? 0.22 : 0.18), w, h);
    this.cam.updateProjectionMatrix();
  }

  // ---- people --------------------------------------------------------------------------------

  person(look: Look): Person {
    const p = new Person(this.base, look);
    p.root.scale.setScalar(1.55);
    this.scene.add(p.root);
    this.people.push(p);
    return p;
  }

  removePerson(p: Person): void {
    p.root.removeFromParent();
    this.people = this.people.filter((x) => x !== p);
    this.walks = this.walks.filter((w) => w.p !== p);
  }

  walk(p: Person, to: THREE.Vector3, face: number, speed = 1.1, then?: () => void): void {
    this.walks = this.walks.filter((w) => w.p !== p);
    const from = p.root.position.clone();
    const secs = Math.max(0.2, from.distanceTo(to) / speed);
    this.walks.push({ p, from, to, t: 0, secs, face, then });
    p.play("walk", 0.2);
  }

  /** Queue spots: the desk, then a line back towards the tape. */
  spot(i: number): THREE.Vector3 {
    if (i === 0) return new THREE.Vector3(-0.05, 0, 0.92);
    return new THREE.Vector3(0.35 + (i % 2) * 0.25, 0, 2.3 + i * 0.75);
  }

  /** Fills the queue with the next travellers' looks (the first is at the desk). */
  setQueue(looks: Look[], first = false): void {
    // people already in the line keep their place, new ones come in at the back
    while (this.queue.length > looks.length) this.removePerson(this.queue.pop()!);
    looks.forEach((L, i) => {
      let p = this.queue[i];
      if (!p || p.look !== L) {
        if (p) this.removePerson(p);
        p = this.person(L);
        const s = this.spot(i);
        p.root.position.copy(first ? s : s.clone().add(new THREE.Vector3(0.6, 0, 2.2)));
        p.root.rotation.y = Math.PI;
        this.queue[i] = p;
        if (!first) this.walk(p, s, Math.PI, 1.0, () => p.play("idle"));
        p.play("idle");
      }
    });
  }

  /** The person at the front walks up to the desk. */
  callNext(onArrive: () => void): Person | null {
    const p = this.queue.shift() ?? null;
    this.current = p;
    if (!p) return null;
    this.walk(p, this.spot(0), Math.PI, 1.0, () => {
      p.play("idle");
      onArrive();
    });
    this.queue.forEach((q, i) => this.walk(q, this.spot(i + 1), Math.PI, 0.9, () => q.play("idle")));
    return p;
  }

  /** The traveller leaves: through to the gates (past the desk) or back the way they came. */
  dismiss(through: boolean, who?: Person | null): void {
    const p = who ?? this.current;
    if (!p || p.userData?.leaving) return;
    p.userData = { ...(p.userData ?? {}), leaving: true };
    if (this.current === p) this.current = null;
    // through to the gates: off to the side behind the desk; refused: back past the queue
    const to = through ? new THREE.Vector3(2.6, 0, 0.75) : new THREE.Vector3(1.9, 0, 4.2);
    this.walk(p, to, through ? Math.PI / 2 : 0, 1.15, () => this.removePerson(p));
  }

  /** The head of a person, on the page (CSS px), for speech bubbles. */
  headOnPage(p: Person): { x: number; y: number } | null {
    const head = p.bone("Head") ?? p.root;
    const v = new THREE.Vector3();
    head.getWorldPosition(v);
    v.y += 0.66;
    v.project(this.cam);
    if (v.z > 1) return null;
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** A passport photo of a look: head and shoulders, neutral face, as a data URL. */
  photo(look: Look): string {
    const p = new Person(this.base, look);
    p.setMood("neutral");
    p.play("idle");
    p.mixer.update(0.01);
    p.root.rotation.y = 0;
    p.root.scale.setScalar(1.55);
    this.photoScene.add(p.root);
    const r = this.renderer;
    const old = r.getRenderTarget();
    r.setRenderTarget(this.photoRT);
    r.setViewport(0, 0, 240, 300);
    r.setScissorTest(false);
    r.clear();
    this.effect.render(this.photoScene, this.photoCam);
    const px = new Uint8Array(240 * 300 * 4);
    r.readRenderTargetPixels(this.photoRT, 0, 0, 240, 300, px);
    r.setRenderTarget(old);
    this.photoScene.remove(p.root);
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 300;
    const g = c.getContext("2d")!;
    const img = g.createImageData(240, 300);
    for (let y = 0; y < 300; y++) img.data.set(px.subarray((299 - y) * 960, (300 - y) * 960), y * 960);
    g.putImageData(img, 0, 0);
    return c.toDataURL("image/jpeg", 0.85);
  }

  // ---- bags ----------------------------------------------------------------------------------

  private itemModel(kind: string): THREE.Object3D | null {
    const src = this.items.getObjectByName(NODE[kind] ?? kind);
    return src ? src.clone(true) : null;
  }

  /** Fits a model to its spot in the bag: centred, scaled to the size the core gave. */
  private fit(o: THREE.Object3D, it: BagItem): void {
    const box = new THREE.Box3().setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const [w, h] = SIZE[it.kind] ?? [0.15, 0.15];
    const s = Math.min((w * BAG_W) / Math.max(size.x, 1e-3), (h * BAG_H) / Math.max(size.z, 1e-3)) * 1.3;
    o.position.sub(c);
    const inner = new THREE.Group();
    inner.add(o);
    inner.scale.setScalar(s);
    const outer = new THREE.Group();
    outer.add(inner);
    outer.rotation.y = (-it.rot * Math.PI) / 180;
    outer.position.set((it.x - 0.5) * BAG_W, it.under ? 0.02 : 0.05, (it.y - 0.5) * BAG_H);
    outer.userData = { item: it, size: [size.x * s, size.z * s] };
    this.xbag.add(outer);
    this.xitems.push(outer);
  }

  /** Shows a bag on the X-ray monitor. */
  showBag(bag: BagItem[], style: number): void {
    this.clearBag();
    const shell = this.itemModel("bag");
    if (shell) {
      const box = new THREE.Box3().setFromObject(shell);
      const c = box.getCenter(new THREE.Vector3());
      shell.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
      shell.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = xrayMat((((o as THREE.Mesh).material as THREE.Material).name || "p")[0] === "m" ? "m" : "b"); });
      const g = new THREE.Group();
      g.add(shell);
      g.rotation.y = style % 2 ? Math.PI : 0;
      this.xbag.add(g);
    }
    for (const it of bag) {
      const o = this.itemModel(it.kind);
      if (!o) continue;
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh) return;
        const n = (mesh.material as THREE.Material).name || "p";
        mesh.material = xrayMat(n[0], this.scanner >= 2 && n[0] === "m");
      });
      this.fit(o, it);
    }
    this.xbag.position.set(0, 0, 0);
  }

  clearBag(): void {
    this.xbag.clear();
    this.xitems = [];
  }

  /** The item under a point on the page, or -1. */
  pick(clientX: number, clientY: number): number {
    const r = this.xrect;
    if (!r) return -1;
    const nx = ((clientX - r.left) / r.width) * 2 - 1;
    const ny = -(((clientY - r.top) / r.height) * 2 - 1);
    const world = new THREE.Vector3(nx, ny, 0).unproject(this.xcam);
    // the top-most item whose footprint holds the point (small things first: they lie on top)
    let best = -1;
    let bestArea = Infinity;
    this.xitems.forEach((s, i) => {
      const [w, h] = s.userData.size as [number, number];
      const local = world.clone().sub(s.position);
      local.applyAxisAngle(new THREE.Vector3(0, 1, 0), -s.rotation.y);
      const pad = 0.012;
      if (Math.abs(local.x) <= w / 2 + pad && Math.abs(local.z) <= h / 2 + pad) {
        const area = w * h * (s.userData.item.under ? 4 : 1);
        if (area < bestArea) {
          best = i;
          bestArea = area;
        }
      }
    });
    return best;
  }

  /** Where item i is on the page (CSS px), for the flag rings. */
  itemOnPage(i: number): { x: number; y: number; r: number } | null {
    const s = this.xitems[i];
    const r = this.xrect;
    if (!s || !r) return null;
    const v = s.position.clone().project(this.xcam);
    const [w, h] = s.userData.size as [number, number];
    const span = this.xcam.right - this.xcam.left;
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, r: (Math.max(w, h) / span) * r.width * 0.62 };
  }

  /** A bag on the belt (in colour) that rolls into the machine. */
  beltBag(style: number): THREE.Object3D | null {
    const b = this.itemModel("bag");
    if (!b) return null;
    const cols = ["#2f6f8f", "#c0392b", "#3f8f6b", "#6b4b33", "#5b5fc7", "#e88a3a"];
    b.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const n = (m.material as THREE.Material).name;
      m.material = toon(n === "p_bag" ? cols[style % cols.length] : (m.material as THREE.MeshStandardMaterial).color);
      m.castShadow = true;
    });
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 0.42), toon(cols[style % cols.length]));
    lid.position.y = 0.11;
    b.add(lid);
    b.scale.setScalar(0.9);
    b.position.set(-1.05, 0.72, 2.5);
    this.scene.add(b);
    this.belt.push(b);
    return b;
  }

  /** Something taken out of a bag: pops up over the desk in colour and spins. */
  confiscate(kind: string, n: number): void {
    const o = this.itemModel(kind);
    if (!o) return;
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh) mesh.material = toon((mesh.material as THREE.MeshStandardMaterial).color);
    });
    const box = new THREE.Box3().setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    const s = 0.32 / Math.max(size.x, size.z, 0.05);
    const g = new THREE.Group();
    o.position.sub(box.getCenter(new THREE.Vector3()));
    g.add(o);
    g.scale.setScalar(s);
    g.position.set(-0.3 + n * 0.3, 1.05, 0.15);
    g.rotation.x = -0.9;
    this.scene.add(g);
    this.popups.push({ o: g, t: 0 });
  }

  // ---- the frame -----------------------------------------------------------------------------

  step(dt: number): void {
    this.t += dt;
    for (const w of [...this.walks]) {
      w.t += dt;
      const k = Math.min(1, w.t / w.secs);
      w.p.root.position.lerpVectors(w.from, w.to, k);
      const dir = new THREE.Vector3().subVectors(w.to, w.from);
      const want = k < 1 && dir.lengthSq() > 1e-4 ? Math.atan2(dir.x, dir.z) : w.face;
      let d = want - w.p.root.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      w.p.root.rotation.y += d * Math.min(1, dt * 8);
      if (k >= 1) {
        this.walks = this.walks.filter((x) => x !== w);
        w.p.root.rotation.y = w.face;
        w.then?.();
      }
    }
    for (const p of this.people) p.update(dt);
    // bags on the belt roll towards the machine
    for (const b of this.belt) {
      if (b.position.z > 1.15) b.position.z = Math.max(1.15, b.position.z - dt * 0.9);
      else if (b.userData.go) b.position.z -= dt * 0.9;
    }
    this.belt = this.belt.filter((b) => {
      if (b.position.z < -0.7) {
        b.removeFromParent();
        return false;
      }
      return true;
    });
    for (const p of this.popups) {
      p.t += dt;
      p.o.rotation.z += dt * 1.4;
      p.o.position.y = 1.05 + Math.min(0.25, p.t * 0.6);
    }
    this.popups = this.popups.filter((p) => {
      if (p.t > 2.6) {
        p.o.removeFromParent();
        return false;
      }
      return true;
    });
    this.render();
  }

  render(): void {
    const r = this.renderer;
    r.setScissorTest(false);
    r.setViewport(0, 0, this.w, this.h);
    r.clear();
    this.effect.render(this.scene, this.cam);
    const xr = this.xrect;
    if (xr && this.xbag.children.length) {
      const c = this.canvas.getBoundingClientRect();
      const x = xr.left - c.left, y = c.bottom - xr.bottom, w = xr.width, h = xr.height;
      // keep the bag's proportions: fit the camera to the monitor's shape
      const aspect = w / h;
      const halfH = 0.25, halfW = Math.max(0.34, halfH * aspect);
      const hh = halfW / aspect;
      this.xcam.left = -halfW;
      this.xcam.right = halfW;
      this.xcam.top = Math.max(halfH, hh);
      this.xcam.bottom = -Math.max(halfH, hh);
      this.xcam.updateProjectionMatrix();
      r.setScissorTest(true);
      r.setScissor(x, y, w, h);
      r.setViewport(x, y, w, h);
      r.clear();
      r.render(this.xscene, this.xcam);
      r.setScissorTest(false);
    }
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.photoRT.dispose();
  }
}

export { randomLook };
export type { Look, Mood };
