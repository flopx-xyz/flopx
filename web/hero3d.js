// FLOPX hero: a GPU die in 3D. Cores flicker, data pulses run along PCB traces into the chip,
// dust drifts, the camera follows the mouse. Falls back to the 2D matrix when WebGL is missing.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";

const host = document.getElementById("hero3d");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const LIME = new THREE.Color("#ffffff");

function supported() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

if (host && supported()) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  document.getElementById("motif")?.remove(); // 3D replaces the 2D matrix

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x050506, 14, 34);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(6, 10, 4); scene.add(key);
  const rim = new THREE.PointLight(0xffffff, 40, 30); rim.position.set(-4, 3, -3); scene.add(rim);

  const root = new THREE.Group(); scene.add(root);

  // PCB board
  const board = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9, metalness: 0.2 }));
  board.rotation.x = -Math.PI / 2; root.add(board);
  const grid = new THREE.GridHelper(40, 80, 0x1d1d1d, 0x131313); grid.position.y = 0.002; root.add(grid);

  // Package + heat spreader
  const pkg = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 5.2), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.4 }));
  pkg.position.y = 0.09; root.add(pkg);
  const die = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 3.6), new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.25, metalness: 0.9 }));
  die.position.y = 0.26; root.add(die);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(die.geometry), new THREE.LineBasicMaterial({ color: LIME, transparent: true, opacity: 0.55 }));
  edge.position.copy(die.position); root.add(edge);

  // Cores: instanced tiles on the die that flicker
  const N = 12, cell = 3.2 / N;
  const cores = new THREE.InstancedMesh(new THREE.BoxGeometry(cell * 0.78, 0.04, cell * 0.78), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }), N * N);
  const m = new THREE.Matrix4(), col = new THREE.Color(), level = new Float32Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    m.makeTranslation(-1.6 + cell / 2 + i * cell, 0.36, -1.6 + cell / 2 + j * cell); cores.setMatrixAt(i * N + j, m);
    level[i * N + j] = Math.random();
  }
  root.add(cores);

  // Pins/caps around the package
  const capGeo = new THREE.BoxGeometry(0.12, 0.08, 0.22), capMat = new THREE.MeshStandardMaterial({ color: 0x6b6b6b, metalness: 0.8, roughness: 0.3 });
  for (let k = 0; k < 4; k++) for (let i = 0; i < 10; i++) {
    const c = new THREE.Mesh(capGeo, capMat), t = -2.25 + i * 0.5;
    c.position.set(k < 2 ? t : (k === 2 ? -2.9 : 2.9), 0.04, k < 2 ? (k === 0 ? -2.9 : 2.9) : t);
    if (k >= 2) c.rotation.y = Math.PI / 2; root.add(c);
  }

  // Manhattan traces from the board edge into the package, with pulses
  const traces = [];
  const lineMat = new THREE.LineBasicMaterial({ color: 0x2e2e2e, transparent: true, opacity: 0.7 });
  for (let t = 0; t < 46; t++) {
    const side = t % 4, off = (Math.random() - 0.5) * 4.4;
    const start = [[off, -2.6], [off, 2.6], [-2.6, off], [2.6, off]][side];
    const pts = [new THREE.Vector3(start[0], 0.01, start[1])];
    let [x, z] = start, len = 4 + Math.random() * 12, horiz = side >= 2;
    const dir = [[0, -1], [0, 1], [-1, 0], [1, 0]][side];
    while (len > 0) {
      const s = 1 + Math.random() * 3; len -= s;
      if (horiz) x += dir[0] * s || (Math.random() - 0.5) * s; else z += dir[1] * s || (Math.random() - 0.5) * s;
      if (Math.random() < 0.5) { if (horiz) z += (Math.random() - 0.5) * 2; else x += (Math.random() - 0.5) * 2; }
      pts.push(new THREE.Vector3(x, 0.01, z));
    }
    pts.reverse();
    const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.02);
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(64)), lineMat));
    traces.push({ curve, t: Math.random(), speed: 0.08 + Math.random() * 0.18 });
  }
  const pulseGeo = new THREE.SphereGeometry(0.06, 8, 8);
  const pulses = new THREE.InstancedMesh(pulseGeo, new THREE.MeshBasicMaterial({ color: LIME }), traces.length); root.add(pulses);
  const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const glows = traces.map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.8 })); s.scale.set(0.42, 0.42, 1); root.add(s); return s; });
  const dieGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.18 }));
  dieGlow.scale.set(6.5, 6.5, 1); dieGlow.position.y = 0.6; root.add(dieGlow);

  // Dust
  const dustN = 600, dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) { dustPos[i * 3] = (Math.random() - 0.5) * 30; dustPos[i * 3 + 1] = Math.random() * 8; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 30; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: LIME, size: 0.035, transparent: true, opacity: 0.5, depthWrite: false })); scene.add(dust);

  // Layout: chip sits right of the headline on wide screens
  const target = new THREE.Vector3(), mouse = { x: 0, y: 0 };
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    if (w > 900) camera.setViewOffset(w, h, -w * 0.2, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize); resize();
  addEventListener("pointermove", (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; });

  const clock = new THREE.Clock(); let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(host);
  const p = new THREE.Vector3();
  function frame() {
    requestAnimationFrame(frame);
    if (!visible) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    const a = (reduce ? 0.6 : t * 0.06) + mouse.x * 0.6;
    camera.position.set(Math.sin(a) * 11 + root.position.x, 7.5 - mouse.y * 2.5, Math.cos(a) * 11);
    target.set(root.position.x, 0.2, 0); camera.lookAt(target);
    for (let i = 0; i < N * N; i++) {
      if (Math.random() < 0.04) level[i] = Math.random();
      const wave = 0.5 + 0.5 * Math.sin(t * 2 + (i % N) * 0.5 - Math.floor(i / N) * 0.3);
      const v = Math.max(level[i] * 0.6, wave * 0.5);
      const gy = 0.1 + v * 0.9; col.setRGB(gy, gy, gy); cores.setColorAt(i, col);
    }
    cores.instanceColor.needsUpdate = true;
    traces.forEach((tr, i) => {
      if (!reduce) tr.t = (tr.t + tr.speed * dt) % 1;
      tr.curve.getPointAt(tr.t, p); p.y = 0.06;
      m.makeTranslation(p.x, p.y, p.z); pulses.setMatrixAt(i, m);
      glows[i].position.set(p.x, 0.1, p.z); glows[i].material.opacity = 0.25 + 0.45 * Math.sin(tr.t * Math.PI);
    });
    pulses.instanceMatrix.needsUpdate = true;
    dieGlow.material.opacity = 0.06 + 0.03 * Math.sin(t * 1.5);
    edge.material.opacity = 0.45 + 0.25 * Math.sin(t * 2.2);
    dust.rotation.y = t * 0.01;
    renderer.render(scene, camera);
  }
  frame();
  host.classList.add("on");
}
