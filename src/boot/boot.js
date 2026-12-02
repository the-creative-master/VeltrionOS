/**
 * Veltrion OS — boot sequence.
 *
 * A real WebGL title card: a particle tunnel collapses into a wireframe core,
 * the camera punches through it, and the wordmark resolves out of the blur.
 * If WebGL is unavailable (or the user prefers reduced motion) the same
 * timeline plays as a pure-CSS card, so nothing ever feels broken.
 */
import * as THREE from "three";
import { h, sleep } from "../core/dom.js";

const LOG_LINES = [
  ["veltrion kernel", "beta 0.1.5.2 · cold boot"],
  ["secure boot", "signature verified"],
  ["neon compositor", "online"],
  ["quantum vfs", "mounted /"],
  ["wisp transport", "epoxy tls ready"],
  ["app fabric", "registry loaded"],
  ["ui shell", "spawning session"],
];

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function readAccent() {
  const styles = getComputedStyle(document.documentElement);
  return {
    a: styles.getPropertyValue("--accent").trim() || "#a855f7",
    b: styles.getPropertyValue("--accent-2").trim() || "#22d3ee",
  };
}

/** Soft round sprite so particles read as glowing motes, not squares. */
function glowTexture() {
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.25, "rgba(255,255,255,0.72)");
  gradient.addColorStop(0.55, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildScene(canvas) {
  const { a, b } = readAccent();
  const accent = new THREE.Color(a);
  const accent2 = new THREE.Color(b);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x04040c, 0.045);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 200);
  camera.position.set(0, 0, 16);

  /* --- particle tunnel ------------------------------------------------ */
  const COUNT = 2400;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(COUNT * 3);
  const colors = new Float32Array(COUNT * 3);
  const speeds = new Float32Array(COUNT);
  const radii = new Float32Array(COUNT);
  const angles = new Float32Array(COUNT);

  for (let i = 0; i < COUNT; i++) {
    const radius = 1.1 + Math.pow(Math.random(), 0.65) * 7.5;
    const angle = Math.random() * Math.PI * 2;
    const z = -70 + Math.random() * 78;
    radii[i] = radius;
    angles[i] = angle;
    speeds[i] = 6 + Math.random() * 26;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = Math.sin(angle) * radius * 0.82;
    positions[i * 3 + 2] = z;
    const mix = Math.random();
    const c = accent.clone().lerp(accent2, mix);
    if (Math.random() > 0.82) c.lerp(new THREE.Color("#ffffff"), 0.75);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const starTexture = glowTexture();
  const stars = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.16,
      map: starTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  scene.add(stars);

  /* --- core ------------------------------------------------------------ */
  const core = new THREE.Group();
  core.position.set(0, 1.55, -3);

  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.35, 1),
    new THREE.MeshBasicMaterial({
      color: accent,
      wireframe: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  core.add(shell);

  const inner = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.25, 2),
    new THREE.MeshBasicMaterial({
      color: accent2,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: true,
    }),
  );
  core.add(inner);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.9, 32, 32),
    new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  core.add(halo);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: accent2,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.014, 8, 240), ringMaterial);
  ringA.rotation.x = Math.PI / 2.45;
  ringA.rotation.y = 0.18;
  const ringC = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.008, 8, 220), ringMaterial.clone());
  ringC.rotation.x = Math.PI / 3.1;
  ringC.rotation.y = -0.62;
  core.add(ringA, ringC);

  /* a soft bloom behind the wireframe so the core has a light source */
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: starTexture,
      color: accent.clone().lerp(accent2, 0.35),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glow.scale.setScalar(14);
  core.add(glow);

  scene.add(core);

  /* --- animation ------------------------------------------------------- */
  let raf = 0;
  let start = performance.now();
  let stopped = false;
  let last = start;

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const hgt = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt;
    camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener("resize", resize);

  function renderAt(t, dt) {

    /* tunnel motion */
    const pos = geo.attributes.position.array;
    const flyBoost = t > 2.1 ? 2.6 : 1;
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3 + 2] += speeds[i] * dt * flyBoost;
      if (pos[i * 3 + 2] > 6) {
        pos[i * 3 + 2] = -72;
        angles[i] += 0.7;
      }
      pos[i * 3] = Math.cos(angles[i] + t * 0.16) * radii[i];
      pos[i * 3 + 1] = Math.sin(angles[i] + t * 0.16) * radii[i] * 0.82;
    }
    geo.attributes.position.needsUpdate = true;

    /* core ignition */
    const ignite = Math.min(1, Math.max(0, (t - 0.55) / 1.5));
    const pulse = 1 + Math.sin(t * 4.2) * 0.035;
    core.scale.setScalar((0.55 + ignite * 0.45) * pulse);
    shell.rotation.y += dt * 0.35;
    shell.rotation.x = Math.sin(t * 0.4) * 0.25;
    inner.rotation.y -= dt * 0.8;
    inner.rotation.z += dt * 0.3;
    ringA.rotation.z += dt * 0.55;
    ringC.rotation.z += dt * 0.9;

    shell.material.opacity = ignite * 0.55;
    inner.material.opacity = ignite * 0.45;
    halo.material.opacity = ignite * (0.08 + Math.sin(t * 3) * 0.02);
    for (const ring of [ringA, ringC]) {
      ring.material.opacity = Math.min(0.42, ignite * 0.5);
    }
    glow.material.opacity = ignite * (0.5 + Math.sin(t * 2.4) * 0.06);
    glow.scale.setScalar(12 + ignite * 3 + Math.sin(t * 1.7) * 0.6);

    /* camera: drift in, then punch through the core */
    const drift = easeInOutCubic(Math.min(1, t / 3.5));
    const punch = t > 2.05 && t < 2.95 ? easeInOutCubic((t - 2.05) / 0.9) : t >= 2.95 ? 1 : 0;
    camera.position.z = 17 - drift * 8 - punch * 6.4;
    camera.position.x = Math.sin(t * 0.5) * 0.55 * (1 - punch);
    camera.position.y = Math.cos(t * 0.42) * 0.4 * (1 - punch);
    camera.rotation.z = Math.sin(t * 0.3) * 0.03 + punch * 0.12;
    camera.lookAt(0, 0, -3);

    stars.material.size = 0.16 + punch * 0.1;

    renderer.render(scene, camera);
  }

  function frame() {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    renderAt((now - start) / 1000, dt);
  }
  frame();

  return {
    /** Freeze the card on a single frame — used by the screenshot harness. */
    pose(t) {
      stopped = true;
      cancelAnimationFrame(raf);
      start = performance.now() - t * 1000;
      renderAt(t, 0.016);
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      renderer.dispose();
      geo.dispose();
    },
  };
}

function buildOverlay(root) {
  const letters = [..."VELTRION OS"].map((ch, i) => {
    if (ch === " ") return h("span", { class: "ltr gap", style: { animationDelay: `${900 + i * 55}ms` } }, "\u00a0");
    return h(
      "span",
      { class: "ltr", style: { animationDelay: `${900 + i * 55}ms` } },
      ch,
    );
  });

  const log = h("div", { class: "boot-log" });
  const bar = h("i");
  const skip = h("button", { class: "boot-skip", type: "button" }, "Skip intro");

  root.append(
    h("canvas", { class: "boot-canvas", "aria-hidden": "true" }),
    h(
      "div",
      { class: "boot-brand" },
      h("span", { innerHTML: brandGlyph() }),
      h("span", {}, "Veltrion Systems"),
    ),
    h(
      "div",
      { class: "boot-wordmark" },
      h("div", { class: "boot-title", "aria-label": "VELTRION OS" }, ...letters),
      h("div", { class: "boot-sweep" }),
      h("div", { class: "boot-sub" }, "Beta 0.1.5.2 · Neon kernel"),
      h("div", { class: "boot-tag" }, "Bootstrapping your desktop"),
    ),
    log,
    h("div", { class: "boot-progress" }, h("span", {}, "loading"), h("div", { class: "boot-bar" }, bar)),
    skip,
  );

  return { log, bar, skip };
}

function brandGlyph() {
  return `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 5l8 15 8-15" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

/**
 * Play the boot animation. Resolves once the title card has faded out.
 * @param {HTMLElement} host
 * @param {{ quick?: boolean }} [options]
 */
export async function playBoot(host, options = {}) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const quick = options.quick || reduced;

  const root = h("div", { class: "boot", role: "status", "aria-label": "Veltrion OS is starting" });
  host.append(root);
  const ui = buildOverlay(root);

  let scene = null;
  try {
    scene = buildScene(root.querySelector("canvas"));
  } catch (error) {
    console.warn("Veltrion: WebGL unavailable, using the CSS title card.", error);
    root.classList.add("nogl");
  }

  if (typeof options.pose === "number") {
    scene?.pose(options.pose);
    return 0;
  }

  let finished = false;
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  let cancelled = false;
  const finish = async () => {
    if (finished) return;
    finished = true;
    cancelled = true;
    scene?.stop();
    root.classList.add("leaving");
    await sleep(reduced ? 60 : 850);
    root.remove();
    resolveDone();
  };

  ui.skip.addEventListener("click", () => {
    ui.bar.style.width = "100%";
    finish();
  });

  /* staggered kernel log */
  const started = performance.now();
  (async () => {
    for (let i = 0; i < LOG_LINES.length; i++) {
      if (cancelled) return;
      const [key, value] = LOG_LINES[i];
      await sleep(quick ? 90 : 300 + i * 40);
      if (cancelled) return;
      ui.log.append(
        h(
          "div",
          {},
          h("span", { class: "ok" }, " ● "),
          `${key} `,
          h("b", {}, value),
        ),
      );
      ui.bar.style.width = `${8 + ((i + 1) / LOG_LINES.length) * 84}%`;
      if (ui.log.childElementCount > 5) ui.log.firstElementChild.remove();
    }
  })();

  const total = quick ? 1600 : 4600;
  await sleep(total);
  if (!cancelled) ui.bar.style.width = "100%";
  await sleep(quick ? 100 : 420);
  scene?.stop();
  root.classList.add("leaving");
  await sleep(reduced ? 60 : 850);
  root.remove();
  finished = true;
  resolveDone();

  // makes the elapsed boot time available for the "fast boot" badge
  return done.then(() => performance.now() - started);
}
