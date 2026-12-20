// venue-stadiums.js - builds the Cricket Stadium and the Football Stadium environments.
// Both are an oval bowl with two seating tiers (stepped concrete stands), roof, floodlights,
// scoreboard, gates and a detailed playing field. Seats themselves are added by venue-viewer.js.
import * as THREE from "three";
import { concreteTexture, asphaltTexture, dirtTexture, cricketOutfieldTexture, footballPitchTexture, adBoardTexture, netTexture, screenCanvas, grassTexture } from "./textures.js";
import { pbr, texturedMaterial, emissiveMaterial, addBox, addCylinder, ringFromProfile, ellipseTube, signMesh, addSky, instancedBoxes } from "./venue-common.js";

// Number of rows, top height and outer radius of one tier
function tierInfo(layout, tierIndex) {
  const tier = layout.tiers[tierIndex];
  const rows = Math.max(...layout.sections.filter((s) => s.tier === tierIndex).map((s) => s.rows));
  return { tier, rows, topY: tier.baseY + (rows - 1) * tier.rowRise, outerRadius: tier.innerRadius + rows * tier.rowDepth };
}

const ellipsePoint = (radius, ratio, angleDeg, y) => {
  const a = THREE.MathUtils.degToRad(angleDeg);
  return new THREE.Vector3(radius * Math.cos(a), y, radius * ratio * Math.sin(a));
};

export function buildStadium(context) {
  const { scene, venue } = context;
  const layout = venue.layout;
  const isCricket = venue.type === "cricket";
  const ratio = layout.ratio;
  const root = new THREE.Group();
  scene.add(root);

  const lower = tierInfo(layout, 0);
  const upper = tierInfo(layout, 1);
  const steel = pbr({ color: 0xb9bec8, roughness: 0.35, metalness: 0.85 });
  const white = pbr({ color: 0xf2f2f2, roughness: 0.65, metalness: 0.1, side: THREE.DoubleSide });
  const concrete = texturedMaterial(concreteTexture(1, 1), 0.92, 0, 1.6);
  concrete.side = THREE.DoubleSide;

  scene.fog = new THREE.FogExp2(0x0b1220, 0.0012);
  addSky(scene);
  const lightInfo = addLighting(scene, layout, upper, ratio);
  addGroundAndStands();
  if (isCricket) addCricketField();
  else addFootballField();
  addAdBoards();
  addRoof();
  addFloodlightTowers();
  addScoreboards();
  addGates();
  addEnclosures();
  addHandrails();

  // ---- ground outside the stadium and the stepped stands ----
  function addGroundAndStands() {
    const groundMap = asphaltTexture(160, 160);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(700, 48), texturedMaterial(groundMap, 0.95, 0, 0.8));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.06;
    ground.receiveShadow = true;
    root.add(ground);

    // Build the side view (profile) of both tiers + the concourse between them, then revolve it around the oval
    const profile = [[layout.fieldRadius + 3, 0]];
    let lastY = 0;
    [lower, upper].forEach((info, index) => {
      const t = info.tier;
      profile.push([t.innerRadius, index === 0 ? 0 : lastY]);
      for (let k = 1; k <= info.rows; k++) {
        const y = t.baseY + (k - 1) * t.rowRise;
        profile.push([t.innerRadius + (k - 1) * t.rowDepth, y]);
        profile.push([t.innerRadius + k * t.rowDepth, y]);
        lastY = y;
      }
    });
    profile.push([upper.outerRadius, upper.topY + 1.2]);
    profile.push([upper.outerRadius, 0]);
    root.add(ringFromProfile(profile, ratio, concrete, { segments: 200 }));
  }

  // ---- cricket field: outfield, pitch, creases, stumps, boundary rope, sight screens ----
  function addCricketField() {
    const rx = layout.fieldRadius;
    const rz = rx * ratio;
    const outfield = new THREE.Mesh(new THREE.CircleGeometry(1, 96), texturedMaterial(cricketOutfieldTexture(), 0.95, 0, 0.5));
    outfield.rotation.x = -Math.PI / 2;
    outfield.scale.set(rx + 3, rz + 3, 1);
    outfield.position.y = 0.01;
    outfield.receiveShadow = true;
    root.add(outfield);

    const ring = new THREE.Mesh(new THREE.RingGeometry(26.7, 27, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    root.add(ring);
    root.add(Object.assign(ellipseTube(rx * 0.965, ratio, 0.1, 0.12, pbr({ color: 0xffffff, roughness: 0.6 })), { receiveShadow: true }));

    addBox(root, 22.9, 0.05, 3.2, texturedMaterial(dirtTexture("#c8b27a", 4, 1), 0.95, 0, 0.8), 0, 0.05, 0, { cast: false });
    const lineMaterial = pbr({ color: 0xffffff, roughness: 0.7 });
    [-1, 1].forEach((side) => {
      addBox(root, 0.07, 0.02, 3.4, lineMaterial, side * 8.84, 0.09, 0, { cast: false }); // popping crease
      addBox(root, 0.07, 0.02, 2.6, lineMaterial, side * 10.06, 0.09, 0, { cast: false }); // bowling crease
      addBox(root, 1.2, 0.02, 0.07, lineMaterial, side * 9.4, 0.09, 1.52, { cast: false });
      addBox(root, 1.2, 0.02, 0.07, lineMaterial, side * 9.4, 0.09, -1.52, { cast: false });
      addStumps(side * 10.06);
    });

    // sight screens in front of the two ends
    [-1, 1].forEach((side) => {
      const x = side * (rx * 0.9);
      addBox(root, 0.5, 11, 15, pbr({ color: 0xffffff, roughness: 0.6 }), x, 6.3, 0);
      addBox(root, 0.7, 0.5, 16, steel, x, 12, 0);
      addBox(root, 0.7, 0.9, 16, steel, x, 0.45, 0);
      [-7.8, 7.8].forEach((z) => addBox(root, 0.6, 12, 0.6, steel, x, 6, z));
    });
  }

  function addStumps(x) {
    const wood = pbr({ color: 0xe4d6a8, roughness: 0.55 });
    [-0.11, 0, 0.11].forEach((z) => addCylinder(root, 0.025, 0.025, 0.9, wood, x, 0.5, z, 8));
    addCylinder(root, 0.012, 0.012, 0.11, wood, x, 0.96, -0.055, 6).rotation.x = Math.PI / 2;
    addCylinder(root, 0.012, 0.012, 0.11, wood, x, 0.96, 0.055, 6).rotation.x = Math.PI / 2;
  }

  // ---- football pitch with markings, goals, nets and corner flags ----
  function addFootballField() {
    const rx = layout.fieldRadius;
    const rz = rx * ratio;
    const run = new THREE.Mesh(new THREE.CircleGeometry(1, 96), texturedMaterial(grassTexture(10, 1, 1), 0.95, 0, 0.4));
    run.rotation.x = -Math.PI / 2;
    run.scale.set(rx + 3, rz + 3, 1);
    run.position.y = 0.01;
    run.receiveShadow = true;
    root.add(run);

    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(105, 68), texturedMaterial(footballPitchTexture(), 0.95, 0, 0.4));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0.04;
    pitch.receiveShadow = true;
    root.add(pitch);

    [-1, 1].forEach((side) => addGoal(side));
    [[-52.5, -34], [-52.5, 34], [52.5, -34], [52.5, 34]].forEach(([x, z]) => {
      addCylinder(root, 0.025, 0.025, 1.6, pbr({ color: 0xffffff }), x, 0.8, z, 6);
      addBox(root, 0.5, 0.3, 0.02, pbr({ color: 0xfca311 }), x + 0.25 * Math.sign(-x), 1.45, z);
    });
  }

  function addGoal(side) {
    const x = side * 52.5;
    const post = pbr({ color: 0xffffff, roughness: 0.35, metalness: 0.3 });
    const net = new THREE.MeshStandardMaterial({ map: netTexture(61, 21), transparent: true, side: THREE.DoubleSide, alphaTest: 0.2, roughness: 1 });
    [-3.66, 3.66].forEach((z) => addCylinder(root, 0.06, 0.06, 2.44, post, x, 1.22, z, 8));
    addCylinder(root, 0.06, 0.06, 7.44, post, x, 2.44, 0, 8).rotation.x = Math.PI / 2;
    const depth = 2.2;
    [-3.66, 3.66].forEach((z) => addCylinder(root, 0.04, 0.04, 2.1, post, x + side * depth, 1.05, z, 6));
    addCylinder(root, 0.04, 0.04, 7.44, post, x + side * depth, 2.1, 0, 6).rotation.x = Math.PI / 2;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(7.32, 2.2), net);
    back.position.set(x + side * depth, 1.1, 0);
    back.rotation.y = Math.PI / 2;
    root.add(back);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(depth, 7.32), net);
    top.rotation.x = -Math.PI / 2;
    top.position.set(x + (side * depth) / 2, 2.3, 0);
    root.add(top);
    [-3.66, 3.66].forEach((z) => {
      const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(depth, 2.3), net);
      sideNet.position.set(x + (side * depth) / 2, 1.15, z);
      root.add(sideNet);
    });
  }

  // ---- advertising boards around the field ----
  function addAdBoards() {
    const radius = layout.fieldRadius + 1.6;
    const material = new THREE.MeshStandardMaterial({ map: adBoardTexture(), emissiveMap: adBoardTexture(), emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.5, side: THREE.DoubleSide });
    root.add(ringFromProfile([[radius, 0], [radius, 1.1]], ratio, material, { segments: 200, uvScale: 2 * Math.PI * radius, uvScaleV: 1.1, cast: false }));
  }

  // ---- roof over the upper tier (cricket: pavilion side only, football: full ring with two gaps) ----
  function addRoof() {
    const rIn = upper.tier.innerRadius - 3;
    const rOut = upper.outerRadius + 7;
    const yLow = upper.topY + 5.2;
    const yHigh = upper.topY + 9.5;
    const ranges = isCricket ? [[12, 168]] : [[14, 166], [194, 346]];
    ranges.forEach(([from, to]) => {
      root.add(ringFromProfile([[rIn, yLow], [rOut, yHigh]], ratio, white, { from, to, segments: 90 }));
      root.add(ringFromProfile([[rIn, yLow], [rIn, yLow - 0.8], [rOut, yHigh - 0.8], [rOut, yHigh]], ratio, steel, { from, to, segments: 90 }));
      root.add(ellipseTube(rIn, ratio, yLow, 0.4, steel, from, to));
      root.add(ellipseTube(rOut, ratio, yHigh, 0.4, steel, from, to));
      // support columns behind the stand
      const columnRadius = upper.outerRadius + 5;
      for (let angle = from; angle <= to; angle += 12) {
        const position = ellipsePoint(columnRadius, ratio, angle, 0);
        addCylinder(root, 0.5, 0.7, yHigh - 2, steel, position.x, (yHigh - 2) / 2, position.z, 10);
      }
      // lights under the roof
      const lamps = [];
      for (let angle = from + 3; angle < to; angle += 6) {
        const p = ellipsePoint((rIn + rOut) / 2, ratio, angle, (yLow + yHigh) / 2 - 1.3);
        lamps.push({ x: p.x, y: p.y, z: p.z, ry: Math.atan2(-p.x, -p.z) });
      }
      instancedBoxes(root, [2.6, 0.25, 0.7], emissiveMaterial(0xfff1d6, 2.5), lamps, false);
    });
  }

  // ---- four floodlight towers with lamp panels ----
  function addFloodlightTowers() {
    const radius = Math.max(upper.outerRadius, lower.outerRadius) + 12;
    const lampMaterial = emissiveMaterial(0xffffff, 5);
    lightInfo.towerAngles.forEach((angle) => {
      const base = ellipsePoint(radius, ratio, angle, 0);
      addCylinder(root, 0.6, 1.1, 46, steel, base.x, 23, base.z, 12);
      const head = new THREE.Group();
      head.position.set(base.x, 46, base.z);
      head.lookAt(0, 20, 0);
      root.add(head);
      addBox(head, 11, 7.6, 0.8, pbr({ color: 0x20242c, roughness: 0.5, metalness: 0.8 }), 0, 0, 0);
      const lamps = [];
      for (let row = 0; row < 5; row++) for (let col = 0; col < 7; col++) lamps.push({ x: -4.5 + col * 1.5, y: -3 + row * 1.5, z: 0.5 });
      instancedBoxes(head, [1.1, 1.0, 0.3], lampMaterial, lamps, false);
    });
  }

  // ---- scoreboards (screens with a canvas texture) ----
  function addScoreboards() {
    const angles = isCricket ? [0] : [0, 180];
    const board = screenCanvas(1024, 420, (c, w, h) => {
      c.fillStyle = "#14213d";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#fca311";
      c.fillRect(0, 0, w, 90);
      c.fillStyle = "#000000";
      c.font = "700 52px 'Google Sans', system-ui, sans-serif";
      c.textBaseline = "middle";
      c.fillText(venue.name.toUpperCase(), 30, 48, w - 60);
      c.fillStyle = "#ffffff";
      c.font = "700 74px 'Google Sans', system-ui, sans-serif";
      c.fillText(isCricket ? "HOME  000/0  (0.0)" : "HOME  0  -  0  AWAY", 30, 190, w - 60);
      c.fillStyle = "#e5e5e5";
      c.font = "500 44px 'Google Sans', system-ui, sans-serif";
      c.fillText(isCricket ? "AWAY  000/0  (0.0)" : "MATCH DAY - EVENTRA", 30, 280, w - 60);
      c.fillStyle = "#fca311";
      c.fillText("BOOK YOUR SEAT IN 3D", 30, 360, w - 60);
    });
    const screenMaterial = new THREE.MeshStandardMaterial({ map: board.texture, emissiveMap: board.texture, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4 });
    angles.forEach((angle) => {
      const position = ellipsePoint(upper.outerRadius - 1.5, ratio, angle, upper.topY + 7);
      const group = new THREE.Group();
      group.position.copy(position);
      group.lookAt(0, position.y, 0);
      root.add(group);
      addBox(group, 23, 9.5, 0.9, pbr({ color: 0x0b0d12, roughness: 0.5, metalness: 0.6 }), 0, 0, 0);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(22, 8.6), screenMaterial);
      screen.position.z = 0.5;
      group.add(screen);
      [-9, 9].forEach((x) => addBox(group, 0.8, 12, 0.8, steel, x, -6, -0.2));
    });
  }

  // ---- entrance and exit buildings behind the stands ----
  function addGates() {
    const radius = Math.max(upper.outerRadius, lower.outerRadius) + 4;
    [[28, "GATE A - ENTRY"], [152, "GATE B - EXIT"], [208, "GATE C - ENTRY"], [332, "GATE D - EXIT"]].forEach(([angle, name]) => {
      const position = ellipsePoint(radius, ratio, angle, 0);
      const gate = new THREE.Group();
      gate.position.copy(position);
      gate.rotation.y = Math.atan2(position.x, position.z); // face outwards
      root.add(gate);
      addBox(gate, 14, 8, 6, concrete, 0, 4, 0);
      addBox(gate, 6, 5.2, 0.4, pbr({ color: 0x050608, roughness: 0.3 }), 0, 2.6, 3.05); // dark doorway
      addBox(gate, 15, 0.6, 7, steel, 0, 8.3, 0);
      const sign = signMesh(name, 12, 1.8);
      sign.position.set(0, 6.9, 3.1);
      gate.add(sign);
    });
  }

  // ---- VIP / premium enclosures on the lower tier: roofs and a glass front ----
  function addEnclosures() {
    const glass = new THREE.MeshStandardMaterial({ color: 0xcfe3ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false });
    const roofMaterial = pbr({ color: 0x14213d, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
    layout.sections.filter((s) => s.tier === 0 && (s.category === "VIP" || s.category === "Premium")).forEach((section) => {
      const t = lower.tier;
      const rIn = t.innerRadius - 0.8;
      const rOut = t.innerRadius + section.rows * t.rowDepth + 0.8;
      const roofY = t.baseY + section.rows * t.rowRise + 3.4;
      const from = section.angleFrom - 0.6;
      const to = section.angleTo + 0.6;
      root.add(ringFromProfile([[rIn, roofY - 0.3], [rOut, roofY + 0.7]], ratio, roofMaterial, { from, to, segments: 24 }));
      if (section.category === "VIP") root.add(ringFromProfile([[rIn, t.baseY], [rIn, roofY - 0.3]], ratio, glass, { from, to, segments: 24, cast: false }));
      [from, to].forEach((angle) => {
        const p = ellipsePoint(rIn, ratio, angle, 0);
        addCylinder(root, 0.25, 0.25, roofY, steel, p.x, roofY / 2, p.z, 8);
      });
    });
  }

  // ---- railings along the front of both tiers ----
  function addHandrails() {
    [lower, upper].forEach((info) => root.add(ellipseTube(info.tier.innerRadius - 0.3, ratio, info.tier.baseY + 1.05, 0.07, steel)));
  }

  // ---- camera views ----
  const far = isCricket ? 1 : 1.25;
  const views = [
    { id: "overview", label: "Stadium overview", position: [0, 82 * far, -138 * far], target: [0, 0, 0] },
    { id: "top", label: "Top view", position: [0, 235 * far, 1], target: [0, 0, 0] },
    { id: "ground", label: "Ground level", position: [-layout.fieldRadius * 0.62, 2.1, isCricket ? 0.5 : 0.5], target: [layout.fieldRadius * 0.5, 4.2, 0] },
  ];

  return { focus: new THREE.Vector3(0, 1, 0), views, shadowLights: lightInfo.shadowLights, maxDistance: 420 };
}

// Moonlight (directional, casts shadows), sky light and four floodlight spots
function addLighting(scene, layout, upper, ratio) {
  scene.add(new THREE.HemisphereLight(0xaec3ff, 0x1b2a1b, 0.8));
  const sun = new THREE.DirectionalLight(0xfff3dc, 1.1);
  sun.position.set(70, 150, 90);
  sun.shadow.camera.left = -130;
  sun.shadow.camera.right = 130;
  sun.shadow.camera.top = 130;
  sun.shadow.camera.bottom = -130;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);

  const towerAngles = [45, 135, 225, 315];
  const radius = upper.outerRadius + 12;
  towerAngles.forEach((angle) => {
    const spot = new THREE.SpotLight(0xfff1d6, 9000, 0, 0.7, 0.6, 2);
    spot.position.copy(ellipsePoint(radius, ratio, angle, 44));
    spot.target.position.set(0, 0, 0);
    scene.add(spot, spot.target);
  });
  return { shadowLights: [sun], towerAngles };
}
