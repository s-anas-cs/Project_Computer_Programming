// venue-viewer.js - the 3D engine of EVENTRA (Three.js).
// It creates the renderer, camera, OrbitControls and Raycaster, builds the venue environment,
// draws every backend seat with InstancedMesh and reports clicks/hovers back to the page.
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";
import { getSeatTransform, getSectionCenter, getSectionWidth } from "./seat-layout.js";
import { seatModelKey, createSeatGeometry } from "./seat-models.js";
import { labelSprite } from "./venue-common.js";
import { buildStadium } from "./venue-stadiums.js";
import { buildHall } from "./venue-halls.js";

// Seat colours (CSS hex strings are exported so the legend uses exactly the same colours)
export const SEAT_COLORS = {
  General: "#e5e5e5",
  Premium: "#5f86c9",
  VIP: "#c98a1b",
  Standing: "#aab4cc",
  selected: "#fca311",
  booked: "#262a33",
  held: "#8a8a8a",
};

const QUALITY_PRESETS = {
  high: { pixelRatio: 2, shadows: true, shadowSize: 2048 },
  medium: { pixelRatio: 1.5, shadows: true, shadowSize: 1024 },
  low: { pixelRatio: 1, shadows: false, shadowSize: 512 },
};

export function isWebGLAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch (error) {
    return false;
  }
}

// options: { container, venue, seats, interactive, onSeatClick(seat), onSeatHover(seat, x, y), onQualityChange(name) }
export function createVenueViewer(options) {
  if (!isWebGLAvailable()) throw new Error("WebGL is not available in this browser, so the 3D venue cannot be shown.");

  const container = options.container;
  const venue = options.venue;
  const isStadium = venue.layout.kind === "ellipse";

  // ---------- renderer, scene, camera ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // reflections for PBR materials
  scene.environment = environmentTexture;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1;
  controls.maxPolarAngle = Math.PI * 0.495;

  // ---------- environment (stadium or hall) ----------
  const environment = isStadium ? buildStadium({ scene, venue }) : buildHall({ scene, venue });
  controls.maxDistance = environment.maxDistance || 400;

  // ---------- seats ----------
  const seatStates = new Map(); // seatId -> state object
  const seatMeshes = [];
  const sectionByCode = {};
  venue.layout.sections.forEach((section) => (sectionByCode[section.code] = section));
  const tempMatrix = new THREE.Matrix4();
  const tempQuaternion = new THREE.Quaternion();
  const tempColor = new THREE.Color();
  const upAxis = new THREE.Vector3(0, 1, 0);
  buildSeatMeshes();

  function buildSeatMeshes() {
    const groups = new Map();
    options.seats.forEach((seat) => {
      const section = sectionByCode[seat.section];
      const transform = getSeatTransform(venue, section, seat.row, seat.number);
      const key = seatModelKey(venue.seatStyle, seat.category);
      const state = { data: seat, position: transform.position, rotationY: transform.rotationY, scale: transform.scale, selected: false, hover: false };
      seatStates.set(seat.id, state);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(state);
    });

    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.08 });
    groups.forEach((states, key) => {
      const mesh = new THREE.InstancedMesh(createSeatGeometry(key), material, states.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = states.length < 1500;
      mesh.receiveShadow = true;
      mesh.userData.states = states;
      states.forEach((state, index) => {
        state.mesh = mesh;
        state.index = index;
        applySeatLook(state);
      });
      mesh.computeBoundingSphere();
      scene.add(mesh);
      seatMeshes.push(mesh);
    });
  }

  // Sets colour + size of one seat instance from its status (available / selected / booked ...)
  function applySeatLook(state) {
    const status = state.data.status;
    let colorHex = SEAT_COLORS[state.data.category] || SEAT_COLORS.General;
    if (status === "booked" || status === "blocked") colorHex = SEAT_COLORS.booked;
    else if (status === "reserved") colorHex = SEAT_COLORS.held;
    if (state.selected) colorHex = SEAT_COLORS.selected;
    tempColor.set(colorHex);
    if (state.hover) tempColor.lerp(new THREE.Color(SEAT_COLORS.selected), 0.55);
    state.mesh.setColorAt(state.index, tempColor);

    const lift = state.selected ? 0.18 : state.hover ? 0.1 : 0;
    const scale = state.scale * (state.selected ? 1.12 : 1);
    tempQuaternion.setFromAxisAngle(upAxis, state.rotationY);
    tempMatrix.compose(new THREE.Vector3(state.position.x, state.position.y + lift, state.position.z), tempQuaternion, new THREE.Vector3(scale, scale, scale));
    state.mesh.setMatrixAt(state.index, tempMatrix);
  }

  function refreshMesh(mesh) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  // ---------- section labels ----------
  const labelGroup = new THREE.Group();
  venue.layout.sections.forEach((section) => {
    const center = getSectionCenter(venue, section);
    const label = labelSprite(section.code, isStadium ? 3.2 : 0.5);
    label.position.set(center.x, center.y + (isStadium ? 4 : 2.6), center.z);
    labelGroup.add(label);
  });
  scene.add(labelGroup);

  // ---------- selection beacons (orange light columns above selected seats) ----------
  const beaconMaterial = new THREE.MeshBasicMaterial({ color: SEAT_COLORS.selected, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
  const beaconGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true);
  const beacons = new Map();

  function updateBeacon(state) {
    const existing = beacons.get(state.data.id);
    if (state.selected && !existing) {
      const beacon = new THREE.Mesh(beaconGeometry, beaconMaterial);
      const height = isStadium ? 7 : 3;
      beacon.scale.set(state.scale * (isStadium ? 1.6 : 1), height, state.scale * (isStadium ? 1.6 : 1));
      beacon.position.set(state.position.x, state.position.y + height / 2, state.position.z);
      scene.add(beacon);
      beacons.set(state.data.id, beacon);
    } else if (!state.selected && existing) {
      scene.remove(existing);
      beacons.delete(state.data.id);
    }
  }

  // ---------- public seat functions ----------
  function setSelected(selectedIds) {
    const wanted = new Set(selectedIds);
    const touched = new Set();
    seatStates.forEach((state) => {
      const shouldSelect = wanted.has(state.data.id);
      if (state.selected !== shouldSelect) {
        state.selected = shouldSelect;
        applySeatLook(state);
        updateBeacon(state);
        touched.add(state.mesh);
      }
    });
    touched.forEach(refreshMesh);
  }

  // New statuses from the backend (polling). Returns the ids whose status changed.
  function updateSeatStatuses(newSeats) {
    const changed = [];
    const touched = new Set();
    newSeats.forEach((seat) => {
      const state = seatStates.get(seat.id);
      if (state && state.data.status !== seat.status) {
        state.data.status = seat.status;
        changed.push(seat.id);
        applySeatLook(state);
        touched.add(state.mesh);
      }
    });
    touched.forEach(refreshMesh);
    return changed;
  }

  // ---------- camera transitions and views ----------
  let transition = null;

  function flyTo(position, target, duration) {
    transition = {
      startTime: performance.now(),
      duration: duration || 1000,
      fromPosition: camera.position.clone(),
      toPosition: new THREE.Vector3(...position),
      fromTarget: controls.target.clone(),
      toTarget: new THREE.Vector3(...target),
    };
  }

  function updateTransition() {
    if (!transition) return;
    const progress = Math.min((performance.now() - transition.startTime) / transition.duration, 1);
    const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    camera.position.lerpVectors(transition.fromPosition, transition.toPosition, eased);
    controls.target.lerpVectors(transition.fromTarget, transition.toTarget, eased);
    if (progress >= 1) transition = null;
  }

  function goToView(viewId) {
    const view = environment.views.find((item) => item.id === viewId);
    if (view) flyTo(view.position, view.target, 1100);
  }

  // Camera in front of a section, looking at it
  function focusSection(sectionCode) {
    const section = sectionByCode[sectionCode];
    if (!section) return;
    const center = getSectionCenter(venue, section);
    const toFocus = environment.focus.clone().sub(center);
    toFocus.y = 0;
    if (toFocus.length() < 0.1) toFocus.set(0, 0, 1);
    toFocus.normalize();
    const distance = THREE.MathUtils.clamp(getSectionWidth(venue, section) * 0.85, isStadium ? 18 : 7, 45);
    const position = center.clone().addScaledVector(toFocus, distance);
    position.y = center.y + (isStadium ? 6 + distance * 0.25 : 3 + distance * 0.15);
    flyTo([position.x, position.y, position.z], [center.x, center.y + 0.5, center.z], 1000);
  }

  // Camera at the eyes of a person sitting in the seat
  function viewFromSeat(seatId) {
    const state = seatStates.get(seatId);
    if (!state) return;
    const eye = state.position.clone();
    eye.y += 1.15 * state.scale + 0.1;
    const ahead = environment.focus.clone().sub(eye);
    const lookTarget = eye.clone().add(ahead.normalize().multiplyScalar(4));
    flyTo([eye.x, eye.y, eye.z], [lookTarget.x, lookTarget.y - 0.1, lookTarget.z], 1100);
  }

  // ---------- quality and shadows ----------
  let qualityName = (navigator.hardwareConcurrency || 4) <= 4 ? "medium" : "high";
  function applyQuality(name) {
    qualityName = name;
    const preset = QUALITY_PRESETS[name];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
    renderer.shadowMap.enabled = preset.shadows;
    (environment.shadowLights || []).forEach((light) => {
      light.castShadow = preset.shadows;
      if (light.shadow.mapSize.x !== preset.shadowSize) {
        light.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
        if (light.shadow.map) {
          light.shadow.map.dispose();
          light.shadow.map = null;
        }
      }
    });
    scene.traverse((object) => {
      if (object.material) [].concat(object.material).forEach((m) => (m.needsUpdate = true));
    });
    resize();
    if (options.onQualityChange) options.onQualityChange(name);
  }

  function resize() {
    const width = container.clientWidth || 300;
    const height = container.clientHeight || 300;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  // ---------- mouse / touch picking with the Raycaster ----------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hoveredState = null;
  let pointerInside = false;
  let pointerClient = { x: 0, y: 0 };
  let downInfo = null;

  function pickSeat(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(seatMeshes, false);
    if (hits.length === 0) return null;
    return hits[0].object.userData.states[hits[0].instanceId] || null;
  }

  function setHover(state) {
    if (hoveredState === state) return;
    if (hoveredState) {
      hoveredState.hover = false;
      applySeatLook(hoveredState);
      refreshMesh(hoveredState.mesh);
    }
    hoveredState = state;
    if (state) {
      state.hover = true;
      applySeatLook(state);
      refreshMesh(state.mesh);
    }
    renderer.domElement.style.cursor = state ? "pointer" : "grab";
    if (options.onSeatHover) options.onSeatHover(state ? state.data : null, pointerClient.x, pointerClient.y);
  }

  const dom = renderer.domElement;
  dom.style.cursor = "grab";
  dom.addEventListener("pointermove", (event) => {
    pointerClient = { x: event.clientX, y: event.clientY };
    pointerInside = true;
    pointerDirty = true;
  });
  dom.addEventListener("pointerleave", () => {
    pointerInside = false;
    setHover(null);
  });
  dom.addEventListener("pointerdown", (event) => {
    downInfo = { x: event.clientX, y: event.clientY, time: performance.now() };
  });
  dom.addEventListener("pointerup", (event) => {
    if (!downInfo || !options.interactive) return;
    const moved = Math.hypot(event.clientX - downInfo.x, event.clientY - downInfo.y);
    const quick = performance.now() - downInfo.time < 600;
    downInfo = null;
    if (moved > 6 || !quick) return; // it was a drag (rotate), not a click
    const state = pickSeat(event.clientX, event.clientY);
    if (state && options.onSeatClick) options.onSeatClick(state.data);
  });
  dom.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    if (options.onError) options.onError(new Error("The 3D graphics context was lost. Please reload the page."));
  });
  let pointerDirty = false;

  // ---------- render loop with visibility check and adaptive quality ----------
  let running = true;
  let visible = true;
  let frameId = 0;
  let frameCount = 0;
  let measureStart = performance.now();
  const clock = new THREE.Clock();

  const visibilityObserver = new IntersectionObserver((entries) => (visible = entries[0].isIntersecting));
  visibilityObserver.observe(container);

  function animate() {
    if (!running) return;
    frameId = requestAnimationFrame(animate);
    if (!visible || document.hidden) return;

    updateTransition();
    controls.update();
    if (pointerDirty && pointerInside && !downInfo) {
      pointerDirty = false;
      setHover(pickSeat(pointerClient.x, pointerClient.y));
    }
    const elapsed = clock.getElapsedTime();
    if (environment.update) environment.update(elapsed);
    beaconMaterial.opacity = 0.28 + Math.sin(elapsed * 3) * 0.1;
    renderer.render(scene, camera);

    // if the computer is slow, lower the quality automatically
    frameCount++;
    if (frameCount >= 90) {
      const fps = (frameCount * 1000) / (performance.now() - measureStart);
      if (fps < 24 && qualityName !== "low") applyQuality(qualityName === "high" ? "medium" : "low");
      frameCount = 0;
      measureStart = performance.now();
    }
  }

  applyQuality(qualityName);
  const defaultView = environment.views[0];
  camera.position.set(...defaultView.position);
  controls.target.set(...defaultView.target);
  controls.update();
  animate();

  function dispose() {
    running = false;
    cancelAnimationFrame(frameId);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    controls.dispose();
    scene.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) [].concat(object.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    environmentTexture.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    views: environment.views,
    sections: venue.layout.sections,
    goToView,
    focusSection,
    viewFromSeat,
    setSelected,
    updateSeatStatuses,
    setQuality: applyQuality,
    getQuality: () => qualityName,
    setLabelsVisible: (visibleLabels) => (labelGroup.visible = visibleLabels),
    getSeatState: (seatId) => seatStates.get(seatId),
    dispose,
  };
}
