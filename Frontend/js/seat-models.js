// seat-models.js - builds the detailed seat shapes. Each seat is a few merged boxes/cylinders
// (cushion, back, arms, headrest ...). The merged shape is drawn thousands of times with one InstancedMesh.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

// Moves/rotates a geometry and returns it (positions are in "seat units", about 1 unit wide)
function part(geometry, x, y, z, rotationX) {
  const matrix = new THREE.Matrix4().makeRotationX(rotationX || 0);
  matrix.setPosition(x, y, z);
  geometry.applyMatrix4(matrix);
  return geometry;
}
const box = (w, h, d, x, y, z, rx) => part(new THREE.BoxGeometry(w, h, d), x, y, z, rx);
const cylinder = (rTop, rBottom, h, x, y, z, segments) => part(new THREE.CylinderGeometry(rTop, rBottom, h, segments || 10), x, y, z, 0);

// Which model is used for a venue style and ticket category
export function seatModelKey(style, category) {
  if (category === "Standing") return "figure";
  const isVip = category === "VIP";
  if (style === "recliner") return isVip ? "reclinerVip" : "recliner";
  if (style === "auditorium") return isVip ? "armchair" : "auditorium";
  if (style === "festival") return isVip ? "armchair" : "festival";
  return isVip ? "armchair" : "stadium";
}

export function createSeatGeometry(key) {
  let parts;
  if (key === "stadium") {
    // plastic stadium bucket seat: pedestal, cushion, curved back
    parts = [box(0.2, 0.42, 0.5, 0, 0.21, -0.05), box(0.8, 0.08, 0.7, 0, 0.45, 0.05), box(0.8, 0.6, 0.07, 0, 0.8, -0.3, -0.12)];
  } else if (key === "armchair") {
    // VIP armchair: thick cushion, high back, headrest, two armrests
    parts = [box(0.3, 0.45, 0.5, 0, 0.22, -0.05), box(0.95, 0.16, 0.8, 0, 0.52, 0.02), box(0.95, 0.85, 0.14, 0, 0.98, -0.36, -0.1),
      box(0.6, 0.22, 0.1, 0, 1.5, -0.4, -0.1), box(0.1, 0.3, 0.7, -0.52, 0.7, 0.02), box(0.1, 0.3, 0.7, 0.52, 0.7, 0.02)];
  } else if (key === "recliner" || key === "reclinerVip") {
    // cinema recliner: base, cushion, reclined back, headrest, armrests with cup holders (and a footrest for VIP)
    parts = [box(1, 0.3, 1, 0, 0.15, 0), box(0.76, 0.2, 0.7, 0, 0.42, 0.1), box(0.8, 0.8, 0.2, 0, 0.85, -0.38, -0.25), box(0.55, 0.26, 0.14, 0, 1.36, -0.5, -0.25),
      box(0.18, 0.42, 0.88, -0.47, 0.5, 0.02), box(0.18, 0.42, 0.88, 0.47, 0.5, 0.02), cylinder(0.07, 0.06, 0.1, -0.47, 0.72, 0.28), cylinder(0.07, 0.06, 0.1, 0.47, 0.72, 0.28)];
    if (key === "reclinerVip") parts.push(box(0.7, 0.08, 0.45, 0, 0.3, 0.78, 0.2), box(0.1, 0.25, 0.1, 0, 0.18, 0.62));
  } else if (key === "auditorium") {
    // lecture hall chair with a small writing tablet
    parts = [box(0.1, 0.42, 0.5, 0, 0.21, -0.05), box(0.8, 0.1, 0.65, 0, 0.45, 0.05), box(0.8, 0.65, 0.08, 0, 0.82, -0.3, -0.1),
      box(0.07, 0.3, 0.55, -0.42, 0.62, 0), box(0.07, 0.3, 0.55, 0.42, 0.62, 0), box(0.5, 0.04, 0.34, 0.5, 0.8, 0.1)];
  } else if (key === "festival") {
    // folding chair with four thin legs
    parts = [box(0.7, 0.06, 0.65, 0, 0.45, 0), box(0.7, 0.5, 0.05, 0, 0.73, -0.3), cylinder(0.03, 0.03, 0.45, -0.3, 0.22, -0.27, 6),
      cylinder(0.03, 0.03, 0.45, 0.3, 0.22, -0.27, 6), cylinder(0.03, 0.03, 0.45, -0.3, 0.22, 0.27, 6), cylinder(0.03, 0.03, 0.45, 0.3, 0.22, 0.27, 6)];
  } else {
    // standing spot: a simple person figure on a base disc
    parts = [cylinder(0.35, 0.35, 0.04, 0, 0.02, 0, 16), cylinder(0.2, 0.24, 0.85, 0, 0.47, 0, 10), part(new THREE.SphereGeometry(0.17, 12, 8), 0, 1.07, 0, 0)];
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((geometry) => geometry.dispose());
  return merged;
}
