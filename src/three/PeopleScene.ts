/**
 * People as porcelain figures in a photo studio. They walk from one arrangement to the next:
 * a crowd, who is in today, the organisation, payday, a hiring pipeline, or real groups from the app.
 *
 * Plain Three.js, loaded only when a page shows it (see PeopleStage.tsx). It draws only while something
 * moves, stops when off screen, and jumps straight to the end for people who prefer less motion.
 */
import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DynamicDrawUsage, Fog, Group, HemisphereLight, InstancedMesh, LatheGeometry, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, PMREMGenerator, Quaternion,
  Raycaster, Scene, ShadowMaterial, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PAWN, PAWN_COLOURS } from '../lib/pawnColours';

export type Formation = 'crowd' | 'join' | 'today' | 'org' | 'pay' | 'hiring' | 'groups';
export interface PeopleGroup { label: string; count: number; colour?: string }
/** The part of the canvas the people should stand in, as fractions. Words sit in the rest. */
export interface Focus { x: number; y: number; w: number; h: number }
export interface PeopleOptions { formation: Formation; groups?: PeopleGroup[]; focus?: Focus; count?: number; still?: boolean }
export interface PeopleHandle { set(next: Partial<PeopleOptions>): void; dispose(): void }

/** Places in PAWN_COLOURS. */
const PLAIN = 0, LIT = 1, DARK = 2, GREY = 3;

interface Spot { x: number; z: number; c: number; s: number }
interface Plan { spots: Spot[]; labels: { text: string; x: number; z: number }[]; lines: [number, number, number, number][]; stacks: number[][]; tilt: number }

const TAU = Math.PI * 2;
/** The same "random" every time, so the crowd never reshuffles between visits. */
const noise = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

function block(n: number, cols: number, cx: number, cz: number, gap: number): { x: number; z: number }[] {
  const rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => ({ x: cx + ((i % cols) - (cols - 1) / 2) * gap, z: cz + (Math.floor(i / cols) - (rows - 1) / 2) * gap }));
}

const wantedRows = (n: number) => (n <= 40 ? 2 : n <= 90 ? 3 : 5);

/** Groups of people side by side, each a tidy block with its name in front. */
function sideBySide(groups: { label: string; count: number; colour: (i: number) => number }[], gap: number, rowsWanted: number, slot = 0): Plan {
  const shown = groups.filter((g) => g.count > 0);
  const cols = shown.map((g) => Math.max(1, Math.ceil(g.count / Math.min(rowsWanted, Math.max(1, Math.ceil(Math.sqrt(g.count * 1.4)))))));
  const between = gap * 1.9;
  // A slot keeps long names apart: every group gets at least the room its own name needs.
  const pad = cols.map((c, k) => Math.max(0, (slot ? shown[k].label.length * slot : 0) - (c - 1) * gap - between) / 2);
  let left = -(cols.reduce((sum, c, k) => sum + (c - 1) * gap + pad[k] * 2, 0) + between * (shown.length - 1)) / 2;
  const plan: Plan = { spots: [], labels: [], lines: [], stacks: [], tilt: 0.62 };
  const front = (rowsWanted / 2) * gap;
  shown.forEach((g, k) => {
    left += pad[k];
    const width = (cols[k] - 1) * gap;
    const rows = Math.ceil(g.count / cols[k]);
    block(g.count, cols[k], left + width / 2, front - (rows / 2) * gap, gap).forEach((p, i) => plan.spots.push({ ...p, c: g.colour(i), s: 1 }));
    plan.labels.push({ text: g.label, x: left + width / 2, z: front + gap * 0.75 });
    left += width + between + pad[k];
  });
  return plan;
}

export function planFor(formation: Formation, n: number, groups: PeopleGroup[] = []): Plan {
  const plan: Plan = { spots: [], labels: [], lines: [], stacks: [], tilt: 0.42 };
  const mixed = (v: number) => (v < 0.1 ? LIT : v < 0.18 ? DARK : v < 0.28 ? GREY : PLAIN);

  if (formation === 'crowd' || formation === 'join') {
    // One place is kept free for whoever joins next.
    const joining = formation === 'join';
    for (let i = 0; i < n; i++) {
      const r = 0.74 * Math.sqrt(i + (joining ? 4.5 : 0.6)); const a = i * 2.39996 + noise(i, 1) * 0.35;
      plan.spots.push({ x: Math.cos(a) * r * 1.18 + (noise(i, 2) - 0.5) * 0.28, z: Math.sin(a) * r + (noise(i, 3) - 0.5) * 0.28, c: joining ? PLAIN : mixed(noise(i, 4)), s: 0.92 + noise(i, 5) * 0.2 });
    }
    if (joining) plan.spots[n - 1] = { x: 0, z: 0, c: LIT, s: 1.35 };
    return plan;
  }
  if (formation === 'today') {
    const home = Math.round(n * 0.2); const away = Math.round(n * 0.1);
    return sideBySide([
      { label: 'In the office', count: n - home - away, colour: () => PLAIN },
      { label: 'At home', count: home, colour: () => DARK },
      { label: 'On leave', count: away, colour: () => LIT },
    ], 0.86, 10);
  }
  if (formation === 'hiring') {
    const parts = [0.52, 0.27, 0.14].map((p) => Math.round(n * p)); const joined = n - parts.reduce((a, b) => a + b, 0);
    return sideBySide([
      { label: 'Applied', count: parts[0], colour: () => GREY }, { label: 'Interview', count: parts[1], colour: () => PLAIN },
      { label: 'Offer', count: parts[2], colour: () => DARK }, { label: 'Joined', count: joined, colour: () => LIT },
    ], 0.86, 9);
  }
  if (formation === 'groups') {
    return sideBySide(groups.map((g) => ({ label: `${g.label} ${g.count}`, count: g.count, colour: () => (g.colour ? Math.max(0, PAWN_COLOURS.indexOf(g.colour)) : PLAIN) })), 0.86, wantedRows(n), 0.105);
  }
  if (formation === 'org') {
    // One line of people is lit from top to bottom: that is the way a request travels.
    plan.tilt = 0.72;
    const heads = 5; const teams = 3; const wide = 4.1;
    const rest = n - 1 - heads - heads * teams;
    plan.spots.push({ x: 0, z: -6.2, c: LIT, s: 1.9 });
    for (let h = 0; h < heads; h++) {
      const hx = (h - (heads - 1) / 2) * wide;
      plan.spots.push({ x: hx, z: -2.9, c: h === 3 ? LIT : DARK, s: 1.45 });
      plan.lines.push([0, -4.6, hx, -4.6], [hx, -4.6, hx, -2.9]);
    }
    plan.lines.push([0, -6.2, 0, -4.6]);
    for (let h = 0; h < heads; h++) for (let t = 0; t < teams; t++) {
      const hx = (h - (heads - 1) / 2) * wide; const tx = hx + (t - (teams - 1) / 2) * 1.2;
      plan.spots.push({ x: tx, z: 0.1, c: h === 3 && t === 1 ? LIT : PLAIN, s: 1.12 });
      plan.lines.push([hx, -1.4, tx, -1.4], [tx, -1.4, tx, 0.1]);
      if (t === 0) plan.lines.push([hx, -2.9, hx, -1.4]);
      const k = h * teams + t; const per = Math.floor(rest / (heads * teams)) + (k < rest % (heads * teams) ? 1 : 0);
      block(per, 2, tx, 0, 0.52).forEach((p, i) => plan.spots.push({ x: p.x, z: 1.15 + Math.floor(i / 2) * 0.62, c: h === 3 && t === 1 && i === 0 ? LIT : PLAIN, s: 0.82 }));
    }
    return plan;
  }
  // Payday: everyone in rows, each beside their own pay. The stack is take-home, then tax, then savings.
  plan.tilt = 0.55;
  const cols = 9;
  const shown = Math.min(n, 45);
  block(shown, cols, 0, 0, 1.75).forEach((p, i) => {
    plan.spots.push({ x: p.x - 0.36, z: p.z, c: PLAIN, s: 1.12 });
    const pay = 0.7 + noise(i, 7) * 1.5;
    plan.stacks.push([p.x + 0.42, p.z, pay * 0.76, pay * 0.14, pay * 0.1]);
  });
  // The rest wait their turn behind.
  for (let i = shown; i < n; i++) { const k = i - shown; plan.spots.push({ x: ((k % 24) - 11.5) * 0.72, z: -5.9 - Math.floor(k / 24) * 0.72, c: PLAIN, s: 0.9 }); }
  return plan;
}

/** A rounded body and, a hair above it, a round head. */
function figureGeometry() {
  const p: [number, number][] = [[0, 0], [0.17, 0], [0.196, 0.012], [0.208, 0.04], [0.212, 0.1], [0.206, 0.3]];
  const shoulder = 0.196; const top = 0.52;
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * (Math.PI / 2); p.push([Math.max(0, Math.cos(a) ** 0.82 * shoulder), top + Math.sin(a) * 0.185]); }
  return mergeGeometries([new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), 32), new SphereGeometry(0.15, 32, 24).translate(0, 0.885, 0)]);
}

/** The soft dark patch where something touches the floor. */
function contactTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; const r = g.createRadialGradient(32, 32, 6, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export function createPeople(host: HTMLElement, options: PeopleOptions): PeopleHandle {
  const still = options.still || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = host.clientWidth < 700;
  const total = options.formation === 'groups' ? 0 : options.count ?? (small ? 110 : 190);
  const state = { ...options };

  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);
  const tags = document.createElement('div'); tags.className = 'people-tags'; tags.setAttribute('aria-hidden', 'true'); host.appendChild(tags);

  const scene = new Scene();
  const camera = new PerspectiveCamera(options.formation === 'groups' ? 11 : 26, 1, 0.1, 200);
  const studio = new PMREMGenerator(renderer); const room = new RoomEnvironment();
  const surroundings = studio.fromScene(room, 0.05); room.dispose(); studio.dispose();
  scene.environment = surroundings.texture; scene.environmentIntensity = 0.42;
  // Far people melt into the backdrop, the way a studio sweep does.
  const fog = new Fog('#ECEDEF', 10, 60); scene.fog = fog;
  const readBackdrop = () => fog.color.set(getComputedStyle(host).getPropertyValue('--studio').trim() || '#ECEDEF');
  const sun = new DirectionalLight('#FFFAF2', 2.15);
  sun.position.set(-10, 9, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 42 });
  scene.add(sun, new HemisphereLight('#FFFFFF', '#C9CCD3', 0.3));

  const ground = new Mesh(new PlaneGeometry(120, 120), new ShadowMaterial({ color: '#16181D', opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const most = Math.max(total, 260);
  const palette = PAWN_COLOURS.map((c) => new Color(c));
  const pawns = new InstancedMesh(figureGeometry(), new MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35 }), most);
  pawns.castShadow = pawns.receiveShadow = true; pawns.frustumCulled = false; pawns.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < most; i++) pawns.setColorAt(i, palette[0]);
  scene.add(pawns);

  const patch = contactTexture();
  const contacts = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#16181D', map: patch, transparent: true, opacity: 0.34, depthWrite: false }), most + 45);
  contacts.frustumCulled = false; contacts.renderOrder = -1; scene.add(contacts);

  const coins = new InstancedMesh(new CylinderGeometry(0.3, 0.3, 1, 28).translate(0, 0.5, 0), new MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 }), 45 * 3);
  coins.castShadow = coins.receiveShadow = true; coins.frustumCulled = false;
  const coinColours = [PAWN.yellow, PAWN.graphite, PAWN.stone].map((c) => new Color(c));
  for (let i = 0; i < 45 * 3; i++) coins.setColorAt(i, coinColours[i % 3]);
  scene.add(coins);

  const lines = new Group(); scene.add(lines);
  const lineMaterial = new MeshStandardMaterial({ color: '#B9BDC4', roughness: 1 });
  const lineBox = new BoxGeometry(1, 1, 1);

  // x, z, colour (r,g,b), size, for every pawn: where it is and where it is going.
  const now = new Float32Array(most * 6); const goal = new Float32Array(most * 6); const speed = new Float32Array(most);
  const pace = Float32Array.from({ length: most }, (_, i) => 1.9 + noise(i, 9) * 2.3);
  let count = 0; let coinUp = 0; let coinGoal = 0; let lineUp = 0; let lineGoal = 0;
  let stacks: number[][] = [];
  let labels: { el: HTMLElement; at: Vector3 }[] = [];
  const view = { w: 9, d: 9, cx: 0, cz: 0, tilt: 0.6 }; const viewGoal = { ...view };
  const pointer = { x: 1e3, z: 1e3, nx: 0, ny: 0, inside: false }; const lean = { x: 0, y: 0 };

  const arrange = (first = false) => {
    const wanted = state.formation === 'groups' ? Math.min(most, (state.groups ?? []).reduce((s, g) => s + g.count, 0)) : total;
    const plan = planFor(state.formation, wanted, state.groups);
    const before = count; count = plan.spots.length;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    plan.spots.forEach((s, i) => {
      const c = palette[s.c] ?? palette[0]; goal.set([s.x, s.z, c.r, c.g, c.b, s.s], i * 6);
      if (first || i >= before) {
        now.set([s.x, s.z, c.r, c.g, c.b, s.s], i * 6);
        // On the first look they walk in from the edges, unless this visitor asked for less motion.
        if (!still) { const a = noise(i, 12) * TAU; now[i * 6] = s.x * 1.5 + Math.cos(a) * 2.5; now[i * 6 + 1] = s.z * 1.5 + Math.sin(a) * 2.5; now[i * 6 + 5] = 0.001; }
      }
      if (!(state.formation === 'pay' && s.z < -5)) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
    });
    // Someone new comes in from the front.
    if (state.formation === 'join' && !still) { now[(count - 1) * 6] = 2; now[(count - 1) * 6 + 1] = 12; }
    if (!plan.spots.length) { x0 = z0 = -1; x1 = z1 = 1; }
    Object.assign(viewGoal, { w: (x1 - x0) / 2 + 0.6, d: (z1 - z0) / 2 + 0.6, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 + (plan.labels.length ? 0.35 : 0), tilt: plan.tilt });
    if (first || still) Object.assign(view, viewGoal);

    if (plan.stacks.length) stacks = plan.stacks;
    coinGoal = plan.stacks.length ? 1 : 0;
    lineGoal = plan.lines.length ? 1 : 0;
    if (plan.lines.length) {
      lines.clear();
      for (const [ax, az, bx, bz] of plan.lines) {
        const m = new Mesh(lineBox, lineMaterial); m.position.set((ax + bx) / 2, 0.012, (az + bz) / 2); m.scale.set(Math.abs(bx - ax) + 0.07, 0.024, Math.abs(bz - az) + 0.07); m.receiveShadow = true; lines.add(m);
      }
    }
    tags.replaceChildren(); tags.dataset.ready = '';
    labels = plan.labels.map((l) => { const el = document.createElement('span'); el.textContent = l.text; tags.appendChild(el); return { el, at: new Vector3(l.x, 0, l.z) }; });
    if (still) { now.set(goal); coinUp = coinGoal; lineUp = lineGoal; }
    wake();
  };

  const place = () => {
    const W = host.clientWidth || 1, H = host.clientHeight || 1;
    const f = state.focus ?? { x: 0, y: 0, w: 1, h: 1 };
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const tall = view.d * Math.sin(view.tilt) + 0.75 * Math.cos(view.tilt);
    const dist = Math.max(tall / (half * f.h), view.w / (half * (W / H) * f.w)) * 1.06 + view.d * Math.cos(view.tilt) * 0.5;
    const yaw = lean.x * 0.09; const tilt = view.tilt + lean.y * 0.04;
    fog.near = dist + view.d * 0.15; fog.far = dist + view.d * 2.1 + 2;
    camera.aspect = W / H;
    camera.position.set(view.cx + Math.sin(yaw) * Math.cos(tilt) * dist, Math.sin(tilt) * dist + 0.4, view.cz + Math.cos(yaw) * Math.cos(tilt) * dist);
    camera.lookAt(view.cx, 0.4, view.cz);
    camera.setViewOffset(W, H, (0.5 - (f.x + f.w / 2)) * W, (0.5 - (f.y + f.h / 2)) * H, W, H);
  };

  const m = new Matrix4(), q = new Quaternion(), pos = new Vector3(), scl = new Vector3(), tint = new Color(), v = new Vector3(), axis = new Vector3();
  const draw = (dt: number): boolean => {
    let busy = false;
    const ease = (from: number, to: number, k: number) => { const next = from + (to - from) * (1 - Math.exp(-k * dt)); if (Math.abs(to - next) > 0.002) { busy = true; return next; } return to; };
    for (const k of ['w', 'd', 'cx', 'cz', 'tilt'] as const) view[k] = ease(view[k], viewGoal[k], 2.4);
    lean.x = ease(lean.x, pointer.inside ? pointer.nx : 0, 3); lean.y = ease(lean.y, pointer.inside ? pointer.ny : 0, 3);
    coinUp = ease(coinUp, coinGoal, coinGoal ? 2.2 : 6); lineUp = ease(lineUp, lineGoal, lineGoal ? 2.5 : 8);

    for (let i = 0; i < count; i++) {
      const o = i * 6; const px = now[o], pz = now[o + 1];
      // People near the pointer step aside.
      let tx = goal[o], tz = goal[o + 1];
      const dx = tx - pointer.x, dz = tz - pointer.z; const near = Math.hypot(dx, dz);
      if (near < 1.5) { const push = (1.5 - near) * 0.55; tx += (dx / (near || 1)) * push; tz += (dz / (near || 1)) * push; }
      now[o] = ease(px, tx, pace[i]); now[o + 1] = ease(pz, tz, pace[i]);
      for (let k = 2; k < 6; k++) now[o + k] = ease(now[o + k], goal[o + k], 3.2);
      const mx = now[o] - px, mz = now[o + 1] - pz; const step = Math.hypot(mx, mz);
      speed[i] += (Math.min(1, step / Math.max(dt, 0.004) / 3.5) - speed[i]) * 0.25;
      const far = Math.hypot(goal[o] - now[o], goal[o + 1] - now[o + 1]);
      const hop = Math.abs(Math.sin(far * 3.4 + i)) * 0.3 * speed[i];
      pos.set(now[o], hop, now[o + 1]);
      if (step > 1e-5) { axis.set(mz, 0, -mx).normalize(); q.setFromAxisAngle(axis, speed[i] * 0.2); } else q.identity();
      const s = now[o + 5]; scl.set(s, s, s);
      pawns.setMatrixAt(i, m.compose(pos, q, scl));
      pawns.setColorAt(i, tint.setRGB(now[o + 2], now[o + 3], now[o + 4]));
      // The patch shrinks as the feet leave the floor.
      const w = s * 0.86 * (1 - hop * 1.2); pos.set(now[o], 0.004, now[o + 1]); scl.set(w, 1, w); q.identity();
      contacts.setMatrixAt(i, m.compose(pos, q, scl));
    }
    contacts.count = count;
    pawns.count = count; pawns.instanceMatrix.needsUpdate = true; if (pawns.instanceColor) pawns.instanceColor.needsUpdate = true;

    coins.visible = coinUp > 0.01 && stacks.length > 0;
    if (coins.visible) {
      q.identity(); coins.count = stacks.length * 3;
      stacks.forEach(([x, z, ...parts], i) => {
        const up = Math.min(1, Math.max(0, coinUp * 1.7 - (i / stacks.length) * 0.7)); let y = 0;
        parts.forEach((h, k) => { const tall = Math.max(0.0001, h * up); pos.set(x, y, z); scl.set(up || 0.0001, tall, up || 0.0001); coins.setMatrixAt(i * 3 + k, m.compose(pos, q, scl)); y += tall; });
        pos.set(x, 0.004, z); scl.set(up * 0.95 || 0.0001, 1, up * 0.95 || 0.0001); contacts.setMatrixAt(count + i, m.compose(pos, q, scl));
      });
      contacts.count = count + stacks.length;
      coins.instanceMatrix.needsUpdate = true;
    }
    contacts.instanceMatrix.needsUpdate = true;
    lines.visible = lineUp > 0.01; lines.scale.set(lineUp, 1, 1);

    place(); camera.updateMatrixWorld(); renderer.render(scene, camera);
    const W = host.clientWidth, H = host.clientHeight; const settled = 1 - Math.min(1, Math.abs(viewGoal.w - view.w) + Math.abs(viewGoal.cx - view.cx));
    for (const l of labels) { v.copy(l.at).project(camera); l.el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translateX(-50%)`; l.el.style.opacity = String(settled); }
    return busy;
  };

  let raf = 0; let last = 0; let onScreen = true; let gone = false;
  const tick = (t: number) => {
    raf = 0; if (gone || !onScreen) return;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t;
    if (draw(dt)) raf = requestAnimationFrame(tick); else last = 0;
  };
  function wake() { if (!raf && onScreen && !gone) raf = requestAnimationFrame(tick); }

  const resize = () => { renderer.setSize(host.clientWidth || 1, host.clientHeight || 1, false); wake(); };
  const watchSize = new ResizeObserver(resize); watchSize.observe(host);
  const watchTheme = new MutationObserver(() => { readBackdrop(); wake(); }); watchTheme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const watchView = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) wake(); }); watchView.observe(host);

  const ray = new Raycaster(); const floor = new Plane(new Vector3(0, 1, 0), 0); const hit = new Vector3(); const mouse = new Vector2();
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const r = host.getBoundingClientRect(); pointer.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!onScreen) return;
    if (pointer.inside) {
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); pointer.nx = mouse.x; pointer.ny = mouse.y;
      ray.setFromCamera(mouse, camera); if (ray.ray.intersectPlane(floor, hit)) { pointer.x = hit.x; pointer.z = hit.z; }
    } else pointer.x = pointer.z = 1e3;
    wake();
  };
  if (!still) window.addEventListener('pointermove', move, { passive: true });

  readBackdrop(); resize(); arrange(true);
  return {
    set(next) { const again = (next.formation && next.formation !== state.formation) || (next.groups && next.groups !== state.groups); Object.assign(state, next); if (again) arrange(); else wake(); },
    dispose() {
      gone = true; cancelAnimationFrame(raf); watchSize.disconnect(); watchView.disconnect(); watchTheme.disconnect(); window.removeEventListener('pointermove', move);
      for (const mesh of [pawns, coins, contacts, ground]) { mesh.geometry.dispose(); (mesh.material as MeshStandardMaterial).dispose(); }
      patch.dispose(); surroundings.dispose(); lineBox.dispose(); lineMaterial.dispose(); pawns.dispose(); coins.dispose(); contacts.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); tags.remove();
    },
  };
}
