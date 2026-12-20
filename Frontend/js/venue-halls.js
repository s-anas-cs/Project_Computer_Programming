// venue-halls.js - builds the Cinema, Concert Venue, Seminar Auditorium and Festival Ground environments.
// Everything is generated with Three.js geometry, procedural PBR textures and real lights.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { carpetTexture, slatTexture, fabricTexture, woodTexture, plasterTexture, thatchTexture, stripeTexture, grassTexture, dirtTexture, concreteTexture, asphaltTexture, screenCanvas } from "./textures.js";
import { pbr, texturedMaterial, emissiveMaterial, addBox, addCylinder, addPlane, labelSprite, signMesh, addSky, instancedBoxes } from "./venue-common.js";

export function buildHall(context) {
  const builders = { cinema: buildCinema, concert: buildConcert, seminar: buildSeminar, festival: buildFestival };
  return builders[context.venue.type](context);
}

/* ===================================================================== shared helpers */

const STEEL = () => pbr({ color: 0xb9bec8, roughness: 0.35, metalness: 0.85 });
const BLACK_METAL = () => pbr({ color: 0x15171c, roughness: 0.45, metalness: 0.8 });

// Room with floor, four thick walls and a ceiling that is invisible from above (cut-away top view)
function addShell(parent, o) {
  const zCenter = o.z0 + o.depth / 2;
  if (o.floorMaterial) addPlane(parent, o.width, o.depth, o.floorMaterial, 0, 0, zCenter, [-Math.PI / 2, 0, 0]);
  addBox(parent, 0.5, o.height, o.depth, o.wallMaterial, -o.width / 2 - 0.25, o.height / 2, zCenter);
  addBox(parent, 0.5, o.height, o.depth, o.wallMaterial, o.width / 2 + 0.25, o.height / 2, zCenter);
  addBox(parent, o.width + 1, o.height, 0.5, o.wallMaterial, 0, o.height / 2, o.z0 - 0.25);
  addBox(parent, o.width + 1, o.height, 0.5, o.wallMaterial, 0, o.height / 2, o.z0 + o.depth + 0.25);
  const ceiling = addPlane(parent, o.width, o.depth, o.ceilingMaterial, 0, o.height, zCenter, [Math.PI / 2, 0, 0]);
  ceiling.receiveShadow = false;
}

// Stepped floor under rows that rise (cinema, seminar, concert tribune)
function addTieredFloor(parent, section, width, material) {
  for (let row = 1; row <= section.rows; row++) {
    const y = section.y + (row - 1) * section.rise;
    addBox(parent, width, y, section.rowSpacing, material, section.x, y / 2, section.z + (row - 1) * section.rowSpacing);
  }
}

// Wall panels (alternating wood slats and navy fabric) along a wall running in z
function addWallPanels(parent, x, faceDir, z0, z1, height, step, woodMat, fabricMat) {
  let index = 0;
  for (let z = z0 + step / 2; z < z1; z += step) {
    const material = index % 2 === 0 ? woodMat : fabricMat;
    addBox(parent, 0.25, height * 0.62, step * 0.9, material, x + faceDir * 0.12, height * 0.42, z);
    addBox(parent, 0.25, height * 0.18, step * 0.9, index % 2 === 0 ? fabricMat : woodMat, x + faceDir * 0.12, height * 0.84, z);
    index++;
  }
}

function addZoneMarking(parent, section, width, depth, color, opacity, labelText, labelSize) {
  const plane = addPlane(parent, width, depth, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), section.x, section.y + 0.02, section.z + depth / 2 - 1, [-Math.PI / 2, 0, 0]);
  plane.receiveShadow = false;
  const label = labelSprite(labelText, labelSize || 0.9);
  label.position.set(section.x, section.y + 0.6, section.z + depth - 1.8);
  parent.add(label);
}

function cylinderBetween(p, q, radius) {
  const geometry = new THREE.CylinderGeometry(radius, radius, p.distanceTo(q), 5, 1);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize());
  geometry.applyMatrix4(new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), quaternion, new THREE.Vector3(1, 1, 1)));
  return geometry;
}

// Lattice (box) truss between two points: 4 chords + zig-zag diagonals, merged into one geometry
function addTruss(parent, a, b, material) {
  const direction = b.clone().sub(a);
  const length = direction.length();
  direction.normalize();
  const up = Math.abs(direction.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(direction, up).normalize().multiplyScalar(0.25);
  const lift = new THREE.Vector3().crossVectors(side, direction).normalize().multiplyScalar(0.25);
  const corners = [side.clone().add(lift), side.clone().negate().add(lift), side.clone().negate().sub(lift), side.clone().sub(lift)];
  const parts = corners.map((c) => cylinderBetween(a.clone().add(c), b.clone().add(c), 0.05));
  const steps = Math.max(1, Math.round(length / 0.8));
  for (let i = 0; i < steps; i++) {
    const p0 = a.clone().addScaledVector(direction, (length * i) / steps);
    const p1 = a.clone().addScaledVector(direction, (length * (i + 1)) / steps);
    for (let k = 0; k < 4; k++) {
      const c0 = corners[k];
      const c1 = corners[(k + 1) % 4];
      parts.push(i % 2 === 0 ? cylinderBetween(p0.clone().add(c0), p1.clone().add(c1), 0.03) : cylinderBetween(p0.clone().add(c1), p1.clone().add(c0), 0.03));
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts, false), material);
  mesh.castShadow = true;
  parent.add(mesh);
  parts.forEach((g) => g.dispose());
  return mesh;
}

// A screen whose picture is a canvas (can be animated through update())
function makeScreenMaterial(drawFunction, width, height) {
  const screen = screenCanvas(width, height, drawFunction);
  const material = new THREE.MeshStandardMaterial({ map: screen.texture, emissiveMap: screen.texture, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.4 });
  return { material, screen };
}

function hallLights(scene, intensity) {
  scene.background = new THREE.Color(0x05070c);
  scene.add(new THREE.HemisphereLight(0x9fb0d8, 0x1a1410, intensity));
  const key = new THREE.DirectionalLight(0xfff1d6, 0.75);
  key.position.set(6, 30, 14);
  key.shadow.camera.left = -34;
  key.shadow.camera.right = 34;
  key.shadow.camera.top = 40;
  key.shadow.camera.bottom = -40;
  key.shadow.camera.near = 5;
  key.shadow.camera.far = 90;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.04;
  scene.add(key);
  return key;
}

function addExitSign(parent, x, y, z, rotationY) {
  const sign = signMesh("EXIT", 2.2, 0.7, "#000000", "#fca311");
  sign.position.set(x, y, z);
  sign.rotation.y = rotationY || 0;
  parent.add(sign);
}

/* ===================================================================== cinema */

function buildCinema({ scene, venue }) {
  const root = new THREE.Group();
  scene.add(root);
  const key = hallLights(scene, 0.6);
  const W = 24, D = 28, H = 11, Z0 = -12;
  const carpet = texturedMaterial(carpetTexture("#1b2744", 8, 8), 0.95, 0, 0.6);
  const wallBase = texturedMaterial(plasterTexture("#0d1220", 6, 2), 0.9, 0, 0.5);
  const woodPanel = texturedMaterial(slatTexture("#8a5a2b", 1, 1), 0.7, 0.05, 0.5);
  const fabricPanel = texturedMaterial(fabricTexture("#14213d", 1, 1), 1, 0, 0.8);
  const ceilingMaterial = texturedMaterial(plasterTexture("#0a0d16", 6, 6), 0.95, 0, 0.3);

  addShell(root, { width: W, depth: D, height: H, z0: Z0, wallMaterial: wallBase, floorMaterial: carpet, ceilingMaterial });
  venue.layout.sections.forEach((section) => addTieredFloor(root, section, W - 1, carpet));
  addWallPanels(root, -W / 2, 1, Z0 + 2, Z0 + D - 2, H, 3.2, woodPanel, fabricPanel);
  addWallPanels(root, W / 2, -1, Z0 + 2, Z0 + D - 2, H, 3.2, woodPanel, fabricPanel);

  // large curved screen: part of a cylinder, picture mirrored in x so it reads correctly from inside
  const picture = makeScreenMaterial((c, w, h) => {
    const gradient = c.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, "#14213d");
    gradient.addColorStop(0.55, "#fca311");
    gradient.addColorStop(1, "#000000");
    c.fillStyle = gradient;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "rgba(255,255,255,0.9)";
    c.font = "700 120px 'Google Sans', system-ui, sans-serif";
    c.textAlign = "center";
    c.fillText("NOW SHOWING", w / 2, h * 0.5);
    c.font = "500 54px 'Google Sans', system-ui, sans-serif";
    c.fillText(venue.name, w / 2, h * 0.68);
  }, 1536, 640);
  picture.material.map.wrapS = THREE.RepeatWrapping;
  picture.material.map.repeat.x = -1;
  picture.material.map.offset.x = 1;
  picture.material.emissiveMap = picture.material.map;
  picture.material.side = THREE.DoubleSide;
  const radius = 22;
  const angle = 19 / radius;
  const screenMesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 8.2, 64, 1, true, Math.PI - angle / 2, angle), picture.material);
  screenMesh.position.set(0, 5.6, Z0 + 1.2 + radius);
  root.add(screenMesh);
  addBox(root, 20, 0.4, 0.5, BLACK_METAL(), 0, 9.9, Z0 + 0.8); // top frame
  addBox(root, 20.5, 1.6, 1.6, wallBase, 0, 0.8, Z0 + 1.2); // front stage lip
  const curtainMaterial = texturedMaterial(fabricTexture("#14213d", 2, 4), 1, 0, 1);
  [-1, 1].forEach((side) => {
    addBox(root, 3.4, 10, 0.7, curtainMaterial, side * 11.2, 5.3, Z0 + 0.8);
    addBox(root, 1.2, 10, 0.9, curtainMaterial, side * 9.3, 5.3, Z0 + 1.0);
  });

  // tiered-floor LED steps, wall sconces, ceiling lights and cove lighting
  const stepLight = emissiveMaterial(0xfca311, 2.5);
  venue.layout.sections.forEach((section) => {
    for (let row = 1; row <= section.rows; row++) {
      const y = section.y + (row - 1) * section.rise;
      const z = section.z + (row - 1) * section.rowSpacing - section.rowSpacing / 2 + 0.05;
      [-0.9, 0.9, -W / 2 + 0.7, W / 2 - 0.7].forEach((x) => addBox(root, 0.12, 0.05, 0.1, stepLight, x, y + 0.03, z, { cast: false }));
    }
  });
  const sconces = [];
  for (let z = Z0 + 3; z < Z0 + D - 2; z += 3.2) [-1, 1].forEach((side) => sconces.push({ x: side * (W / 2 - 0.3), y: 3.4, z }));
  instancedBoxes(root, [0.2, 0.7, 0.3], emissiveMaterial(0xfca311, 1.6), sconces, false);
  const downlights = [];
  for (let x = -9; x <= 9; x += 3) for (let z = Z0 + 4; z < Z0 + D - 1; z += 3.5) downlights.push({ x, y: H - 0.05, z, sx: 1, sy: 0.1, sz: 1 });
  instancedBoxes(root, [0.5, 0.1, 0.5], emissiveMaterial(0xfff1d6, 1.8), downlights, false);
  [-7, 7].forEach((x) => addBox(root, 0.3, 0.15, D - 2, emissiveMaterial(0xfca311, 1.2), x, H - 0.25, Z0 + D / 2, { cast: false }));
  [Z0 + 8, Z0 + 15, Z0 + 22].forEach((z) => {
    const light = new THREE.PointLight(0xffd9a0, 90, 0, 2);
    light.position.set(0, H - 2, z);
    root.add(light);
  });

  // back wall: projection booth windows and exit doors
  const doorMaterial = pbr({ color: 0x1a1d24, roughness: 0.5, metalness: 0.5 });
  [-8, 0, 8].forEach((x) => addBox(root, 1.6, 0.9, 0.2, emissiveMaterial(0xffffff, 1.4), x, 8.6, Z0 + D - 0.1, { cast: false }));
  [-10, 10].forEach((x) => {
    addBox(root, 2.2, 3.4, 0.3, doorMaterial, x, 1.7, Z0 + D - 0.15);
    addExitSign(root, x, 4.1, Z0 + D - 0.35, Math.PI);
  });

  const views = [
    { id: "screen", label: "Front-screen perspective", position: [0, 6.4, Z0 + D - 2.4], target: [0, 5.4, Z0 + 2] },
    { id: "overview", label: "Hall overview", position: [-10.5, 9.2, Z0 + D - 2.5], target: [0, 1.5, -2] },
    { id: "top", label: "Top view", position: [0, 32, 1.8], target: [0, 0, 1.6] },
  ];
  return { focus: new THREE.Vector3(0, 5.4, Z0 + 1.5), views, shadowLights: [key], maxDistance: 60 };
}

/* ===================================================================== concert */

function buildConcert({ scene, venue }) {
  const root = new THREE.Group();
  scene.add(root);
  const key = hallLights(scene, 0.5);
  const W = 48, D = 66, H = 24, Z0 = -39;
  const rubber = texturedMaterial(asphaltTexture(14, 14), 0.9, 0.05, 0.8);
  const wallMaterial = texturedMaterial(slatTexture("#2a2f3a", 24, 3), 0.8, 0.2, 0.5);
  const ceilingMaterial = pbr({ color: 0x05070c, roughness: 1 });
  const steel = STEEL();
  const black = BLACK_METAL();
  addShell(root, { width: W, depth: D, height: H, z0: Z0, wallMaterial, floorMaterial: rubber, ceilingMaterial });

  // main stage: wooden deck, front edge LED strip, ramps on both sides and a catwalk into the crowd
  const deck = texturedMaterial(woodTexture("#1c1612", 6, 2), 0.55, 0.1, 0.6);
  addBox(root, 36, 2.2, 14, deck, 0, 1.1, -30);
  addBox(root, 36, 0.12, 0.2, emissiveMaterial(0xfca311, 3), 0, 2.1, -22.95, { cast: false });
  [-1, 1].forEach((side) => {
    addBox(root, 6.4, 0.25, 3.4, deck, side * 21.2, 1.05, -27, { rotationZ: -side * 0.35 });
    addBox(root, 0.2, 1.1, 6.4, black, side * 22.6, 1.6, -27, { rotationZ: -side * 0.35 });
  });
  const catwalkMaterial = texturedMaterial(woodTexture("#241b14", 2, 6), 0.5, 0.1, 0.6);
  addBox(root, 3.2, 1.6, 17, catwalkMaterial, 0, 0.8, -14.5);
  addBox(root, 10, 1.6, 4, catwalkMaterial, 0, 0.8, -5);
  [-1.6, 1.6].forEach((x) => addBox(root, 0.1, 0.1, 17, emissiveMaterial(0xfca311, 3), x, 1.62, -14.5, { cast: false }));
  addBox(root, 10, 0.1, 0.1, emissiveMaterial(0xfca311, 3), 0, 1.62, -3.05, { cast: false });
  addBox(root, 3.2, 0.6, 0.3, deck, 0, 1.9, -22.7);

  // backstage boundary: black drape, restricted sign, container offices and barrier tape
  addBox(root, W, 14, 0.4, pbr({ color: 0x050505, roughness: 1 }), 0, 7, -38.3);
  const backstageSign = signMesh("BACKSTAGE - RESTRICTED", 9, 1.1, "#000000", "#fca311");
  backstageSign.position.set(0, 3.6, -37.9);
  root.add(backstageSign);
  [-1, 1].forEach((side) => {
    addBox(root, 5, 3.2, 9, pbr({ color: 0x14213d, roughness: 0.6, metalness: 0.4 }), side * 21, 1.6, -33.5);
    addBox(root, 0.05, 0.4, 14, new THREE.MeshStandardMaterial({ map: stripeTexture("#fca311", "#000000", 14, 1) }), side * 18.4, 3.6, -30, { cast: false });
  });

  // LED screens: one huge back wall and two angled side screens, picture changes with time
  const ledDraw = (c, w, h, time) => {
    const gradient = c.createLinearGradient(0, 0, w, 0);
    gradient.addColorStop(0, "#14213d");
    gradient.addColorStop(0.5 + Math.sin(time) * 0.3, "#fca311");
    gradient.addColorStop(1, "#000000");
    c.fillStyle = gradient;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 24; i++) {
      const barHeight = (0.25 + 0.6 * Math.abs(Math.sin(time * 1.7 + i * 0.6))) * h;
      c.fillRect(i * (w / 24) + 8, h - barHeight, w / 24 - 16, barHeight);
    }
    c.fillStyle = "#ffffff";
    c.font = "700 " + Math.round(h * 0.16) + "px 'Google Sans', system-ui, sans-serif";
    c.textAlign = "center";
    c.fillText("LIVE", w / 2, h * 0.3);
  };
  const mainLed = makeScreenMaterial(ledDraw, 768, 320);
  const sideLed = makeScreenMaterial(ledDraw, 256, 400);
  addBox(root, 31, 12.6, 0.5, black, 0, 10.5, -37.4);
  const mainPlane = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), mainLed.material);
  mainPlane.position.set(0, 10.5, -37.1);
  root.add(mainPlane);
  [-1, 1].forEach((side) => {
    const group = new THREE.Group();
    group.position.set(side * 21, 9, -33);
    group.rotation.y = -side * 0.45;
    root.add(group);
    addBox(group, 7.6, 11.6, 0.5, black, 0, 0, -0.05);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(7, 11), sideLed.material);
    plane.position.z = 0.25;
    group.add(plane);
  });

  // truss structure over the stage + vertical towers
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  addTruss(root, V(-19, 15, -24), V(19, 15, -24), steel);
  addTruss(root, V(-19, 15, -36), V(19, 15, -36), steel);
  addTruss(root, V(-19, 15, -24), V(-19, 15, -36), steel);
  addTruss(root, V(19, 15, -24), V(19, 15, -36), steel);
  addTruss(root, V(0, 15, -24), V(0, 15, -36), steel);
  [[-19, -24], [19, -24], [-19, -36], [19, -36]].forEach(([x, z]) => addTruss(root, V(x, 2.2, z), V(x, 15, z), steel));
  addTruss(root, V(-14, 11, -23), V(14, 11, -23), steel); // front lighting truss

  // line-array speakers hanging left and right, subwoofers on the stage edge
  const speakerMaterial = pbr({ color: 0x0c0d10, roughness: 0.5, metalness: 0.7 });
  [-1, 1].forEach((side) => {
    for (let i = 0; i < 9; i++) addBox(root, 1.2, 0.55, 0.9, speakerMaterial, side * 21, 14.2 - i * 0.58, -23.5, { rotationX: i * 0.018 });
    addBox(root, 0.1, 5.5, 0.1, steel, side * 21 - 0.4, 14.8, -23.5);
    for (let i = 0; i < 3; i++) addBox(root, 1.6, 1.4, 1.2, speakerMaterial, side * 14 + i * side * 1.7, 2.9, -22.2);
  });

  // moving spotlights: real SpotLights plus visible light beams, animated in update()
  const movers = [];
  for (let i = 0; i < 8; i++) {
    const x = -15 + i * (30 / 7);
    const pivot = new THREE.Group();
    pivot.position.set(x, i % 2 === 0 ? 14.4 : 10.4, i % 2 === 0 ? -24 : -23);
    root.add(pivot);
    addCylinder(pivot, 0.35, 0.3, 0.8, black, 0, -0.1, 0, 10);
    const color = i % 3 === 0 ? 0xfca311 : 0xffffff;
    const beamGeometry = new THREE.ConeGeometry(2.6, 26, 24, 1, true);
    beamGeometry.translate(0, -13, 0);
    pivot.add(new THREE.Mesh(beamGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    if (i % 2 === 0) {
      const spot = new THREE.SpotLight(color, 260, 40, 0.22, 0.5, 2);
      spot.position.set(0, -0.3, 0);
      spot.target.position.set(0, -10, 0);
      pivot.add(spot, spot.target);
    }
    movers.push({ pivot, phase: i * 0.9, speed: 0.5 + (i % 3) * 0.17 });
  }

  // audience: tiered premium tribune, VIP lounges with glass rails, standing pit fences
  const premium = venue.layout.sections.find((s) => s.code === "PS");
  addTieredFloor(root, premium, 36, rubber);
  venue.layout.sections.filter((s) => s.category === "VIP").forEach((section) => {
    addBox(root, 10, 0.75, 9, texturedMaterial(woodTexture("#2d231a", 3, 3), 0.5, 0.1, 0.6), section.x, 0.38, section.z + 2.6);
    addBox(root, 0.08, 1.1, 9, new THREE.MeshStandardMaterial({ color: 0xcfe3ff, transparent: true, opacity: 0.25, roughness: 0.05 }), section.x + (section.x < 0 ? 5 : -5), 1.3, section.z + 2.6);
  });
  const barrierMaterial = pbr({ color: 0xc9ced8, roughness: 0.4, metalness: 0.85 });
  const addFence = (x1, z1, x2, z2) => {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const mesh = addBox(root, length, 0.07, 0.07, barrierMaterial, (x1 + x2) / 2, 1.1, (z1 + z2) / 2, { rotationY: -Math.atan2(z2 - z1, x2 - x1) });
    mesh.castShadow = false;
    addBox(root, length, 0.07, 0.07, barrierMaterial, (x1 + x2) / 2, 0.55, (z1 + z2) / 2, { rotationY: -Math.atan2(z2 - z1, x2 - x1), cast: false });
  };
  addFence(-14.5, -12.6, -2.6, -12.6); addFence(2.6, -12.6, 14.5, -12.6);
  addFence(-2.6, -20.5, -2.6, -12.6); addFence(2.6, -20.5, 2.6, -12.6);
  addFence(-14.5, -4.1, 14.5, -4.1);

  // zone markings and labels
  const byCode = (code) => venue.layout.sections.find((s) => s.code === code);
  addZoneMarking(root, byCode("SL"), 11.5, 7.5, 0xfca311, 0.22, "FRONT PIT L", 0.8);
  addZoneMarking(root, byCode("SR"), 11.5, 7.5, 0xfca311, 0.22, "FRONT PIT R", 0.8);
  addZoneMarking(root, byCode("SB"), 31, 7.5, 0xffffff, 0.12, "STANDING B", 0.8);
  const foh = new THREE.Group();
  foh.position.set(0, 0, -2.6);
  root.add(foh);
  addBox(foh, 5, 1.6, 1.6, black, 0, 0.8, 0);
  addBox(foh, 5.4, 0.12, 2.2, pbr({ color: 0x14213d, metalness: 0.5, roughness: 0.4 }), 0, 3.4, 0);
  [-2.5, 2.5].forEach((x) => addCylinder(foh, 0.05, 0.05, 3.4, steel, x, 1.7, 0.8, 6));
  const fohLabel = labelSprite("FOH MIX", 0.7);
  fohLabel.position.set(0, 4.4, 0);
  foh.add(fohLabel);

  // arena wall lights and ceiling rig lights
  const rig = [];
  for (let x = -20; x <= 20; x += 4) for (let z = -18; z <= 24; z += 6) rig.push({ x, y: H - 0.4, z });
  instancedBoxes(root, [0.6, 0.3, 0.6], emissiveMaterial(0xfca311, 1.5), rig, false);
  addExitSign(root, -23.4, 3, 20, Math.PI / 2);
  addExitSign(root, 23.4, 3, 20, -Math.PI / 2);

  const views = [
    { id: "overview", label: "Full venue", position: [0, 16, 25.5], target: [0, 1.5, -18] },
    { id: "stage", label: "Stage", position: [0, 7.4, -5], target: [0, 6.5, -34] },
    { id: "seating", label: "Seating", position: [0, 6.2, -8.5], target: [0, 1.8, 6] },
    { id: "standing", label: "Standing zones", position: [0, 9.5, -1.5], target: [0, 0.4, -15] },
    { id: "top", label: "Top view", position: [0, 62, -6], target: [0, 0, -7] },
  ];
  return {
    focus: new THREE.Vector3(0, 4, -30),
    views,
    shadowLights: [key],
    maxDistance: 90,
    update(time) {
      mainLed.screen.redraw(time);
      sideLed.screen.redraw(time * 1.2);
      movers.forEach((m) => {
        m.pivot.rotation.z = Math.sin(time * m.speed + m.phase) * 0.55;
        m.pivot.rotation.x = 0.35 + Math.cos(time * m.speed * 0.8 + m.phase) * 0.35;
      });
    },
  };
}

/* ===================================================================== seminar */

function buildSeminar({ scene, venue }) {
  const root = new THREE.Group();
  scene.add(root);
  const key = hallLights(scene, 0.65);
  const W = 22, D = 28, H = 9, Z0 = -15;
  const carpet = texturedMaterial(carpetTexture("#1d2a47", 8, 8), 0.95, 0, 0.6);
  const wallBase = texturedMaterial(plasterTexture("#10172a", 6, 2), 0.9, 0, 0.4);
  const woodPanel = texturedMaterial(slatTexture("#9a6a38", 1, 1), 0.65, 0.05, 0.5);
  const fabricPanel = texturedMaterial(fabricTexture("#1c2c52", 1, 1), 1, 0, 0.8);
  const ceilingMaterial = texturedMaterial(plasterTexture("#0d111c", 6, 6), 0.95, 0, 0.3);
  const steel = STEEL();
  addShell(root, { width: W, depth: D, height: H, z0: Z0, wallMaterial: wallBase, floorMaterial: carpet, ceilingMaterial });
  venue.layout.sections.forEach((section) => addTieredFloor(root, section, W - 1, carpet));
  addWallPanels(root, -W / 2, 1, Z0 + 1, Z0 + D - 1, H, 2.8, woodPanel, fabricPanel);
  addWallPanels(root, W / 2, -1, Z0 + 1, Z0 + D - 1, H, 2.8, woodPanel, fabricPanel);

  // presentation stage with podium, presenter table and chairs
  const wood = texturedMaterial(woodTexture("#6b4a2b", 4, 2), 0.5, 0.05, 0.6);
  addBox(root, 17, 0.9, 6.6, wood, 0, 0.45, -11.7);
  addBox(root, 17.4, 0.12, 0.5, emissiveMaterial(0xfca311, 2), 0, 0.82, -8.4, { cast: false });
  addBox(root, 1.3, 1.15, 0.9, wood, -5, 1.48, -11);
  addBox(root, 1.5, 0.08, 1.1, steel, -5, 2.1, -11.05, { rotationX: 0.15 });
  const logoSign = signMesh("EVENTRA", 0.9, 0.4, "#14213d", "#fca311");
  logoSign.position.set(-5, 1.5, -10.54);
  root.add(logoSign);
  addBox(root, 5.2, 0.1, 1.2, wood, 4.2, 1.75, -11.4);
  [[-2.4, -0.4], [2.4, -0.4], [-2.4, 0.4], [2.4, 0.4]].forEach(([dx, dz]) => addBox(root, 0.1, 0.8, 0.1, steel, 4.2 + dx, 1.3, -11.4 + dz));
  [2.6, 4.2, 5.8].forEach((x) => {
    addBox(root, 0.6, 0.08, 0.6, BLACK_METAL(), x, 1.3, -10.5);
    addBox(root, 0.6, 0.7, 0.08, BLACK_METAL(), x, 1.7, -10.2);
  });

  // projector screen with frame, hanging projector, slide content
  const slide = makeScreenMaterial((c, w, h) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#14213d";
    c.fillRect(0, 0, w, h * 0.22);
    c.fillStyle = "#fca311";
    c.font = "700 70px 'Google Sans', system-ui, sans-serif";
    c.fillText("WELCOME", 50, h * 0.15);
    c.fillStyle = "#14213d";
    c.font = "700 90px 'Google Sans', system-ui, sans-serif";
    c.fillText(venue.name, 50, h * 0.5, w - 100);
    c.fillStyle = "#555";
    c.font = "500 48px 'Google Sans', system-ui, sans-serif";
    c.fillText("Presented with EVENTRA", 50, h * 0.68);
  }, 1280, 720);
  addBox(root, 12.6, 7.3, 0.2, BLACK_METAL(), 0, 5.4, Z0 + 0.3);
  const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(12, 6.75), slide.material);
  screenPlane.position.set(0, 5.4, Z0 + 0.43);
  root.add(screenPlane);
  addBox(root, 0.5, 0.35, 0.7, BLACK_METAL(), 0, H - 1.5, 2);
  addCylinder(root, 0.04, 0.04, 1.5, steel, 0, H - 0.75, 2, 6);
  const curtain = texturedMaterial(fabricTexture("#14213d", 2, 3), 1, 0, 1);
  [-1, 1].forEach((side) => addBox(root, 2, 8, 0.6, curtain, side * 9.8, 4.2, Z0 + 0.6));

  // desks in front of the first row (long tables with legs) and stage spotlights
  [-6.2, 6.2].forEach((x) => {
    addBox(root, 5.6, 0.07, 0.9, wood, x, 1.0, -7.2);
    [-2.6, 2.6].forEach((dx) => addBox(root, 0.07, 1.0, 0.8, steel, x + dx, 0.5, -7.2));
  });
  [-6, 0, 6].forEach((x) => {
    addCylinder(root, 0.25, 0.3, 0.6, BLACK_METAL(), x, H - 1.2, -8.5, 10);
    const spot = new THREE.SpotLight(0xfff1d6, 220, 30, 0.45, 0.6, 2);
    spot.position.set(x, H - 1.2, -8.5);
    spot.target.position.set(x * 0.4, 1, -12);
    root.add(spot, spot.target);
  });

  // ceiling light panels, wall lamps and doors
  const panels = [];
  for (let x = -8; x <= 8; x += 4) for (let z = -12; z <= 12; z += 4) panels.push({ x, y: H - 0.05, z });
  instancedBoxes(root, [2.2, 0.08, 1.4], emissiveMaterial(0xfff1d6, 2), panels, false);
  const lamps = [];
  for (let z = -10; z < 12; z += 2.8) [-1, 1].forEach((side) => lamps.push({ x: side * (W / 2 - 0.3), y: 3.2, z }));
  instancedBoxes(root, [0.2, 0.6, 0.3], emissiveMaterial(0xfca311, 1.4), lamps, false);
  const doorMaterial = pbr({ color: 0x3a2a1a, roughness: 0.5 });
  [-4, 4].forEach((x) => {
    addBox(root, 2.6, 3.6, 0.3, doorMaterial, x, 1.8, Z0 + D - 0.15);
    addBox(root, 0.06, 3.6, 0.32, steel, x, 1.8, Z0 + D - 0.18);
    addExitSign(root, x, 4.3, Z0 + D - 0.35, Math.PI);
  });
  addBox(root, 0.3, 3.4, 2.4, doorMaterial, -W / 2 + 0.15, 1.7, -9);
  addExitSign(root, -W / 2 + 0.4, 4.1, -9, Math.PI / 2);

  const views = [
    { id: "overview", label: "Hall overview", position: [-9.5, 7.6, Z0 + D - 2], target: [0, 1.5, -4] },
    { id: "stage", label: "Stage view", position: [0, 3.6, 4], target: [0, 3, -13.5] },
    { id: "top", label: "Top view", position: [0, 36, -1], target: [0, 0, -1.2] },
  ];
  return { focus: new THREE.Vector3(0, 3, -12.5), views, shadowLights: [key], maxDistance: 60 };
}

/* ===================================================================== festival */

const STALL_SPECS = [
  { name: "Chai Wala", color: 0x14213d, roof: "gable", accent: 0xfca311, width: 5, furniture: "stools" },
  { name: "BBQ Tikka", color: 0x2a2f3a, roof: "awning", accent: 0xfca311, width: 6, furniture: "tables" },
  { name: "Karahi Corner", color: 0xe5e5e5, roof: "flat", accent: 0x14213d, width: 5.5, furniture: "tables" },
  { name: "Lassi House", color: 0xfca311, roof: "dome", accent: 0xffffff, width: 4.6, furniture: "stools" },
  { name: "Gol Gappay", color: 0xffffff, roof: "awning", accent: 0x14213d, width: 4.2, furniture: "none" },
  { name: "Biryani Point", color: 0x3a2a1a, roof: "gable", accent: 0xe5e5e5, width: 6.2, furniture: "tables" },
  { name: "Kebab Roll", color: 0x1c2c52, roof: "flat", accent: 0xfca311, width: 4.8, furniture: "stools" },
  { name: "Jalebi Stop", color: 0xfca311, roof: "gable", accent: 0x000000, width: 4.4, furniture: "none" },
  { name: "Naan Chana", color: 0x6b4a2b, roof: "awning", accent: 0xe5e5e5, width: 5.6, furniture: "tables" },
  { name: "Falooda Hub", color: 0xe5e5e5, roof: "dome", accent: 0x14213d, width: 4.8, furniture: "stools" },
  { name: "Sugarcane Juice", color: 0x2f6a2b, roof: "awning", accent: 0xffffff, width: 4.2, furniture: "none" },
  { name: "Pakora Stall", color: 0x14213d, roof: "flat", accent: 0xfca311, width: 5.2, furniture: "tables" },
  { name: "Halwa Puri", color: 0xb23b1c, roof: "gable", accent: 0xe5e5e5, width: 5.8, furniture: "tables" },
  { name: "Chaat Corner", color: 0x000000, roof: "dome", accent: 0xfca311, width: 5, furniture: "stools" },
];

function buildStall(spec) {
  const group = new THREE.Group();
  const w = spec.width, d = 3.6, h = 2.7;
  const wallMaterial = pbr({ color: spec.color, roughness: 0.75 });
  const accentMaterial = pbr({ color: spec.accent, roughness: 0.6 });
  const wood = texturedMaterial(woodTexture("#7a5230", 2, 1), 0.6, 0, 0.6);
  addBox(group, w + 0.6, 0.2, d + 0.6, texturedMaterial(concreteTexture(2, 2), 0.9, 0, 1), 0, 0.1, 0);
  addBox(group, w, h, 0.2, wallMaterial, 0, 0.2 + h / 2, -d / 2); // back wall
  [-1, 1].forEach((side) => addBox(group, 0.2, h, d, wallMaterial, side * w / 2, 0.2 + h / 2, 0)); // side walls
  addBox(group, w, 1.0, 0.7, accentMaterial, 0, 0.7, d / 2 - 0.35); // counter body
  addBox(group, w + 0.3, 0.1, 1.0, wood, 0, 1.25, d / 2 - 0.3); // counter top
  // shelves with jars and trays
  addBox(group, w - 0.4, 0.08, 0.5, wood, 0, 1.9, -d / 2 + 0.35);
  for (let i = 0; i < 5; i++) addCylinder(group, 0.15, 0.15, 0.35, pbr({ color: i % 2 ? 0xfca311 : 0xe5e5e5, roughness: 0.4 }), -w / 2 + 0.7 + i * ((w - 1.4) / 4), 2.15, -d / 2 + 0.35, 10);
  // windows in the side walls
  [-1, 1].forEach((side) => {
    addBox(group, 0.28, 0.9, 1.1, pbr({ color: 0x20242c, metalness: 0.6, roughness: 0.4 }), side * w / 2, 1.8, 0.2, { cast: false });
    addBox(group, 0.3, 0.7, 0.9, emissiveMaterial(0xfff1d6, 0.8), side * w / 2, 1.8, 0.2, { cast: false });
  });
  // roof
  if (spec.roof === "gable") {
    const roofMaterial = new THREE.MeshStandardMaterial({ map: stripeTexture("#" + new THREE.Color(spec.accent).getHexString(), "#" + new THREE.Color(spec.color).getHexString(), 6, 1), roughness: 0.8 });
    [-1, 1].forEach((side) => addBox(group, w + 1.2, 0.12, d / 2 + 0.9, roofMaterial, 0, 0.2 + h + 0.55, side * (d / 4 + 0.1), { rotationX: side * -0.35 }));
  } else if (spec.roof === "awning") {
    const awning = new THREE.MeshStandardMaterial({ map: stripeTexture("#ffffff", "#" + new THREE.Color(spec.accent === 0xffffff ? 0x14213d : spec.accent).getHexString(), 8, 1), roughness: 0.9 });
    addBox(group, w + 0.8, 0.1, d + 1.8, awning, 0, 0.2 + h + 0.1, 0.6, { rotationX: 0.22 });
    for (let i = 0; i < 8; i++) addBox(group, (w + 0.8) / 8 - 0.05, 0.4, 0.06, i % 2 ? accentMaterial : pbr({ color: 0xffffff }), -w / 2 - 0.4 + (i + 0.5) * ((w + 0.8) / 8), 0.2 + h - 0.2, d / 2 + 1.35);
  } else if (spec.roof === "dome") {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(w / 2 + 0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), accentMaterial);
    dome.scale.set(1, 0.7, d / w + 0.3);
    dome.position.set(0, 0.2 + h, 0);
    dome.castShadow = true;
    group.add(dome);
  } else {
    addBox(group, w + 0.8, 0.25, d + 0.8, wallMaterial, 0, 0.2 + h + 0.12, 0);
    [-1, 1].forEach((side) => {
      addCylinder(group, 0.03, 0.03, 1.2, pbr({ color: 0xffffff }), side * (w / 2 - 0.2), 0.2 + h + 0.85, 0, 6);
      addBox(group, 0.5, 0.3, 0.02, accentMaterial, side * (w / 2 - 0.2) + 0.28, 0.2 + h + 1.25, 0);
    });
  }
  // signboard
  const sign = signMesh(spec.name.toUpperCase(), Math.min(w, 4.4), 0.8, "#" + new THREE.Color(spec.color === 0xffffff || spec.color === 0xe5e5e5 ? 0x14213d : spec.color).getHexString(), "#fca311");
  sign.position.set(0, 0.2 + h - 0.35, d / 2 + 0.12);
  group.add(sign);
  // hanging bulbs
  const bulbs = [];
  for (let i = 0; i < 5; i++) bulbs.push({ x: -w / 2 + 0.5 + i * ((w - 1) / 4), y: 0.2 + h - 0.8, z: d / 2 - 0.2 });
  instancedBoxes(group, [0.14, 0.14, 0.14], emissiveMaterial(0xffd9a0, 3), bulbs, false);
  // furniture in front of the stall
  if (spec.furniture !== "none") {
    for (let i = 0; i < 2; i++) {
      const x = -w / 4 + i * (w / 2);
      if (spec.furniture === "tables") {
        addCylinder(group, 0.55, 0.55, 0.06, wood, x, 0.85, d / 2 + 1.9, 16);
        addCylinder(group, 0.06, 0.06, 0.8, wood, x, 0.4, d / 2 + 1.9, 8);
        [-0.9, 0.9].forEach((dx) => addCylinder(group, 0.22, 0.22, 0.05, accentMaterial, x + dx, 0.5, d / 2 + 1.9, 12));
      } else {
        [-0.5, 0.5].forEach((dx) => {
          addCylinder(group, 0.2, 0.2, 0.05, accentMaterial, x + dx, 0.75, d / 2 + 1.4, 12);
          addCylinder(group, 0.04, 0.04, 0.7, STEEL(), x + dx, 0.37, d / 2 + 1.4, 6);
        });
      }
    }
  }
  return group;
}

function buildHut(index) {
  const group = new THREE.Group();
  const roundHut = index % 2 === 0;
  const wallColors = [0xe5e5e5, 0xc9a66b, 0x14213d, 0xb7855a, 0xffffff, 0x8a6a4a];
  const wall = texturedMaterial(plasterTexture("#" + wallColors[index % wallColors.length].toString(16).padStart(6, "0"), 2, 1), 0.9, 0, 0.8);
  const thatch = texturedMaterial(thatchTexture(3, 2), 1, 0, 2);
  const doorMaterial = pbr({ color: [0xfca311, 0x3a2a1a, 0x14213d][index % 3], roughness: 0.6 });
  const r = 2.4 + (index % 3) * 0.35;
  if (roundHut) {
    addCylinder(group, r, r, 2.6, wall, 0, 1.3, 0, 20);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r + 0.7, 2.4 + (index % 2), 20), thatch);
    roof.position.y = 2.6 + 1.2;
    roof.castShadow = true;
    group.add(roof);
  } else {
    addBox(group, r * 2, 2.6, r * 1.7, wall, 0, 1.3, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r * 1.55, 2.2, 4), thatch);
    roof.position.y = 2.6 + 1.1;
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.85;
    roof.castShadow = true;
    group.add(roof);
    addBox(group, 0.6, 1.2, 0.6, wall, r * 0.6, 4.1, 0.3); // chimney
    addBox(group, r * 2.2, 0.15, 1.4, pbr({ color: 0x7a5230 }), 0, 0.5, r * 0.85 + 0.6); // porch
    [-1, 1].forEach((s) => addCylinder(group, 0.07, 0.07, 2.2, pbr({ color: 0x7a5230 }), s * r * 0.9, 1.1, r * 0.85 + 1.2, 6));
  }
  const frontZ = roundHut ? r : r * 0.85;
  addBox(group, 1.0, 1.9, 0.12, doorMaterial, 0, 0.95, frontZ + 0.03);
  [-1, 1].forEach((s) => {
    addBox(group, 0.8, 0.8, 0.1, pbr({ color: 0x20242c }), s * (roundHut ? r * 0.6 : r * 0.62), 1.6, frontZ - (roundHut ? 0.6 : 0.02));
    addBox(group, 0.6, 0.6, 0.12, emissiveMaterial(0xffd9a0, 1), s * (roundHut ? r * 0.6 : r * 0.62), 1.6, frontZ - (roundHut ? 0.6 : 0.0));
  });
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), emissiveMaterial(0xffd9a0, 3));
  lantern.position.set(1, 2.1, frontZ + 0.3);
  group.add(lantern);
  return group;
}

function buildFestival({ scene, venue }) {
  const root = new THREE.Group();
  scene.add(root);
  scene.fog = new THREE.FogExp2(0x101626, 0.006);
  addSky(scene, "#05070f", "#6a3f10");
  scene.add(new THREE.HemisphereLight(0xaec3ff, 0x2a3a1c, 0.85));
  const moon = new THREE.DirectionalLight(0xfff0d8, 1.0);
  moon.position.set(-60, 90, 50);
  moon.shadow.camera.left = -90;
  moon.shadow.camera.right = 90;
  moon.shadow.camera.top = 90;
  moon.shadow.camera.bottom = -90;
  moon.shadow.camera.near = 10;
  moon.shadow.camera.far = 260;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.05;
  scene.add(moon);
  const steel = STEEL();
  const black = BLACK_METAL();

  // terrain: flat in the middle, gentle hills outside
  const terrainGeometry = new THREE.PlaneGeometry(420, 420, 120, 120);
  terrainGeometry.rotateX(-Math.PI / 2);
  const position = terrainGeometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const distance = Math.hypot(x * 0.8, z);
    const blend = THREE.MathUtils.smoothstep(distance, 85, 140);
    position.setY(i, blend * (5 + Math.sin(x * 0.045) * Math.cos(z * 0.04) * 4.5 + Math.sin(x * 0.12 + z * 0.09) * 1.2));
  }
  terrainGeometry.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeometry, texturedMaterial(grassTexture(1, 60, 60), 0.97, 0, 0.8));
  terrain.receiveShadow = true;
  root.add(terrain);

  // walking paths: flat ribbons following curves
  const pathMaterial = texturedMaterial(dirtTexture("#a8916a", 1, 12), 1, 0, 1.2);
  const addPath = (points, width) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0.05, z)));
    const samples = curve.getSpacedPoints(60);
    const vertices = [], uvs = [], indices = [];
    samples.forEach((p, i) => {
      const tangent = curve.getTangent(Math.min(i / 60, 1));
      const nx = -tangent.z * width / 2, nz = tangent.x * width / 2;
      vertices.push(p.x - nx, 0.05, p.z - nz, p.x + nx, 0.05, p.z + nz);
      uvs.push(0, i / 4, 1, i / 4);
      if (i < 60) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: pathMaterial.map, bumpMap: pathMaterial.bumpMap, roughness: 1, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  addPath([[0, 78], [0, 50], [0, 28], [0, 18]], 7);
  addPath([[-52, 21], [-26, 21], [26, 21], [52, 21]], 5);
  addPath([[-25, 30], [-26, 8], [-25, -14], [-22, -30]], 4.5);
  addPath([[25, 30], [26, 8], [25, -14], [22, -30]], 4.5);
  addPath([[-26, -30], [-12, -44], [12, -44], [26, -30]], 4);

  // main stage with roof truss, LED wall and speakers
  const stageDeck = texturedMaterial(woodTexture("#241b14", 5, 2), 0.5, 0.1, 0.5);
  addBox(root, 30, 1.6, 11, stageDeck, 0, 0.8, -37);
  const led = makeScreenMaterial((c, w, h, time) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#14213d");
    g.addColorStop(0.5 + Math.sin(time * 0.7) * 0.25, "#fca311");
    g.addColorStop(1, "#000000");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffffff";
    c.font = "700 " + Math.round(h * 0.18) + "px 'Google Sans', system-ui, sans-serif";
    c.textAlign = "center";
    c.fillText(venue.name.toUpperCase(), w / 2, h * 0.55, w - 40);
  }, 768, 256);
  const ledPlane = new THREE.Mesh(new THREE.PlaneGeometry(20, 6.6), led.material);
  ledPlane.position.set(0, 7, -41.8);
  addBox(root, 20.6, 7.2, 0.3, black, 0, 7, -42.1);
  root.add(ledPlane);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  [[-14, -42], [14, -42], [-14, -32], [14, -32]].forEach(([x, z]) => addTruss(root, V(x, 1.6, z), V(x, 11.5, z), steel));
  addTruss(root, V(-14, 11.5, -32), V(14, 11.5, -32), steel);
  addTruss(root, V(-14, 11.5, -42), V(14, 11.5, -42), steel);
  [-14, 14].forEach((x) => addTruss(root, V(x, 11.5, -32), V(x, 11.5, -42), steel));
  addBox(root, 31, 0.3, 11.5, pbr({ color: 0x14213d, roughness: 0.5, metalness: 0.5 }), 0, 12.0, -37, { rotationX: 0.06 });
  [-1, 1].forEach((side) => { for (let i = 0; i < 4; i++) addBox(root, 1.3, 0.8, 1, black, side * 17, 3 + i * 0.85, -34); });
  const stageLamps = [];
  for (let i = 0; i < 9; i++) stageLamps.push({ x: -12 + i * 3, y: 11, z: -32.4 });
  instancedBoxes(root, [0.6, 0.5, 0.6], emissiveMaterial(0xfca311, 3), stageLamps, false);

  // audience zones: markings, deck, labels, fences
  const sectionOf = (code) => venue.layout.sections.find((s) => s.code === code);
  const zone = sectionOf("SZ");
  addZoneMarking(root, zone, 23, 11, 0xfca311, 0.2, "STANDING ZONE", 1.1);
  const vip = sectionOf("VD");
  addBox(root, 16, 0.85, 7.5, texturedMaterial(woodTexture("#3a2a1a", 3, 2), 0.5, 0.1, 0.6), 0, 0.42, vip.z + 2.2);
  const vipLabel = labelSprite("VIP DECK", 1.1);
  vipLabel.position.set(0, 3.6, vip.z + 4.8);
  root.add(vipLabel);
  addZoneMarking(root, sectionOf("PL"), 26, 8.5, 0x14213d, 0.5, "PREMIUM SEATING", 1.1);
  addZoneMarking(root, sectionOf("GS"), 29, 8, 0xe5e5e5, 0.12, "GENERAL BENCHES", 1.1);
  const fenceMaterial = pbr({ color: 0xc9ced8, roughness: 0.4, metalness: 0.85 });
  [[-12.5, -23.4, 12.5, -23.4], [-12.5, -23.4, -12.5, -13], [12.5, -23.4, 12.5, -13], [-12.5, -13, 12.5, -13]].forEach(([x1, z1, x2, z2]) =>
    addBox(root, Math.hypot(x2 - x1, z2 - z1), 0.08, 0.08, fenceMaterial, (x1 + x2) / 2, 1.1, (z1 + z2) / 2, { rotationY: -Math.atan2(z2 - z1, x2 - x1), cast: false }));

  // 14 food stalls (each with its own colours, roof, counter, furniture) along the two side paths and the front path
  const stallPlaces = [];
  [-22, -12, -2, 8, 18].forEach((z) => stallPlaces.push([-31.5, z, Math.PI / 2], [31.5, z, -Math.PI / 2]));
  [-24, -13, 13, 24].forEach((x) => stallPlaces.push([x, 27.5, Math.PI]));
  stallPlaces.forEach((place, index) => {
    const stall = buildStall(STALL_SPECS[index % STALL_SPECS.length]);
    stall.position.set(place[0], 0, place[1]);
    stall.rotation.y = place[2];
    root.add(stall);
  });

  // 6 huts, each different (round / rectangular, colours, roofs, porch, chimney)
  [[-48, -8], [-50, 8], [-47, 30], [48, -8], [50, 8], [47, 30]].forEach(([x, z], index) => {
    const hut = buildHut(index);
    hut.position.set(x, 0, z);
    hut.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    root.add(hut);
  });

  // trees (instanced)
  const treePositions = [];
  for (let i = 0; i < 70; i++) {
    const angle = (i / 70) * Math.PI * 2 * 3.7;
    const radius = 70 + ((i * 37) % 45);
    const x = Math.cos(angle) * radius * 1.1, z = Math.sin(angle) * radius * 0.9;
    if (Math.hypot(x, z - 40) < 18) continue;
    treePositions.push({ x, z, s: 0.8 + ((i * 13) % 10) / 12 });
  }
  const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 4, 6), pbr({ color: 0x4a3420, roughness: 1 }), treePositions.length);
  const crownMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3, 1), pbr({ color: 0x1f4d24, roughness: 1 }), treePositions.length);
  const m = new THREE.Matrix4();
  treePositions.forEach((t, i) => {
    const groundY = THREE.MathUtils.smoothstep(Math.hypot(t.x * 0.8, t.z), 85, 140) * 5;
    m.compose(new THREE.Vector3(t.x, groundY + 2 * t.s, t.z), new THREE.Quaternion(), new THREE.Vector3(t.s, t.s, t.s));
    trunkMesh.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(t.x, groundY + 6 * t.s, t.z), new THREE.Quaternion(), new THREE.Vector3(t.s * 1.2, t.s * 1.1, t.s * 1.2));
    crownMesh.setMatrixAt(i, m);
  });
  trunkMesh.castShadow = crownMesh.castShadow = true;
  root.add(trunkMesh, crownMesh);

  // decorative string lights (hanging curves with warm bulbs) over the paths
  const bulbTransforms = [];
  const stringMaterial = new THREE.LineBasicMaterial({ color: 0x40444c });
  const addStringLight = (from, to, sag) => {
    const points = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      points.push(new THREE.Vector3(THREE.MathUtils.lerp(from[0], to[0], t), THREE.MathUtils.lerp(from[1], to[1], t) - Math.sin(t * Math.PI) * sag, THREE.MathUtils.lerp(from[2], to[2], t)));
      if (i % 2 === 0) bulbTransforms.push({ x: points[i].x, y: points[i].y - 0.15, z: points[i].z });
    }
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), stringMaterial));
    [from, to].forEach((p) => addCylinder(root, 0.08, 0.1, p[1], pbr({ color: 0x3a2a1a, roughness: 0.9 }), p[0], p[1] / 2, p[2], 6));
  };
  addStringLight([-26, 6, 21], [0, 6, 21], 1.2);
  addStringLight([0, 6, 21], [26, 6, 21], 1.2);
  for (let z = 40; z > 28; z -= 12) addStringLight([-4, 6, z], [4, 6, z], 0.9);
  [[-26, 6, 28, -26, 6, -20], [26, 6, 28, 26, 6, -20]].forEach(([x1, y1, z1, x2, y2, z2]) => addStringLight([x1, y1, z1], [x2, y2, z2], 1.6));
  addStringLight([-26, 6, -20], [26, 6, -20], 2);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), emissiveMaterial(0xffd9a0, 3.5), bulbTransforms.length);
  bulbTransforms.forEach((b, i) => bulbs.setMatrixAt(i, m.makeTranslation(b.x, b.y, b.z)));
  root.add(bulbs);
  [[-28, 3, 2], [28, 3, 2], [0, 4, 24], [-28, 3, -22], [28, 3, -22], [-46, 3, 10], [46, 3, 10]].forEach(([x, y, z]) => {
    const light = new THREE.PointLight(0xffc27a, 80, 26, 2);
    light.position.set(x, y + 2, z);
    root.add(light);
  });

  // entry and exit arches
  [[-6, "ENTRY"], [6, "EXIT"]].forEach(([x, name]) => {
    const arch = new THREE.Group();
    arch.position.set(x, 0, 66);
    root.add(arch);
    [-2.8, 2.8].forEach((dx) => addBox(arch, 0.8, 6.5, 0.8, pbr({ color: 0x14213d, roughness: 0.5, metalness: 0.4 }), dx, 3.25, 0));
    addBox(arch, 7, 1.4, 0.9, pbr({ color: 0x14213d, roughness: 0.5, metalness: 0.4 }), 0, 6.6, 0);
    const sign = signMesh(name, 5.2, 1.0);
    sign.position.set(0, 6.6, 0.47);
    arch.add(sign);
    const back = sign.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.47;
    arch.add(back);
  });
  addBox(root, 12, 1.2, 0.2, pbr({ color: 0x14213d, roughness: 0.6 }), -13.5, 0.6, 66);
  addBox(root, 12, 1.2, 0.2, pbr({ color: 0x14213d, roughness: 0.6 }), 13.5, 0.6, 66);

  // activity area: ferris wheel (rotates slowly)
  const wheel = new THREE.Group();
  wheel.position.set(-62, 11.5, -36);
  root.add(wheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(10, 0.25, 8, 48), steel);
  wheel.add(rim);
  const cabins = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    wheel.add(Object.assign(new THREE.Mesh(cylinderBetween(new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * 10, Math.sin(a) * 10, 0), 0.08), steel)));
    const cabin = new THREE.Group();
    cabin.position.set(Math.cos(a) * 10, Math.sin(a) * 10, 0);
    addBox(cabin, 1.6, 1.3, 1.6, pbr({ color: i % 2 ? 0xfca311 : 0xe5e5e5, roughness: 0.4, metalness: 0.2 }), 0, -0.9, 0);
    addBox(cabin, 1.7, 0.12, 1.7, black, 0, -0.2, 0);
    wheel.add(cabin);
    cabins.push(cabin);
  }
  [-1, 1].forEach((s) => addTruss(root, V(-62, 11.5, -36 + s * 1.4), V(-62 + s * 5, 0, -36 + s * 3), steel));
  const wheelLabel = labelSprite("FERRIS WHEEL", 1.6);
  wheelLabel.position.set(-62, 24, -36);
  root.add(wheelLabel);

  const views = [
    { id: "overview", label: "Festival overview", position: [0, 62, 98], target: [0, 0, -4] },
    { id: "stage", label: "Main stage", position: [0, 6.5, 14], target: [0, 5, -38] },
    { id: "stalls", label: "Food stalls", position: [-8, 9, 44], target: [-30, 2, 4] },
    { id: "ground", label: "Walk the avenue", position: [0, 1.9, 62], target: [0, 3, -10] },
    { id: "top", label: "Top view", position: [0, 190, 6], target: [0, 0, 0] },
  ];
  return {
    focus: new THREE.Vector3(0, 5, -37),
    views,
    shadowLights: [moon],
    maxDistance: 260,
    update(time) {
      led.screen.redraw(time);
      wheel.rotation.z = time * 0.08;
      cabins.forEach((cabin) => (cabin.rotation.z = -time * 0.08)); // cabins stay upright
    },
  };
}

