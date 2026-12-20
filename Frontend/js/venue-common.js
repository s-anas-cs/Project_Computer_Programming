// venue-common.js - small building blocks shared by all six venue builders.
import * as THREE from "three";
import { bumpTexture } from "./textures.js";

export const PALETTE = { black: 0x000000, navy: 0x14213d, orange: 0xfca311, gray: 0xe5e5e5, white: 0xffffff };

// Shortcut for a PBR material (MeshStandardMaterial) with optional texture maps
export function pbr(options) {
  const settings = Object.assign({ roughness: 0.8, metalness: 0.0, side: THREE.FrontSide }, options);
  return new THREE.MeshStandardMaterial(settings);
}

// Material with a colour map and a matching noise bump map
export function texturedMaterial(map, roughness, metalness, bumpScale) {
  const bump = bumpTexture(map.repeat.x, map.repeat.y);
  return pbr({ map, bumpMap: bump, bumpScale: bumpScale === undefined ? 1.2 : bumpScale, roughness, metalness });
}

export function emissiveMaterial(color, intensity) {
  return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity === undefined ? 2 : intensity });
}

// Adds a box mesh to a parent object and returns it
export function addBox(parent, width, height, depth, material, x, y, z, options) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  const settings = options || {};
  mesh.castShadow = settings.cast !== false;
  mesh.receiveShadow = settings.receive !== false;
  if (settings.rotationY) mesh.rotation.y = settings.rotationY;
  if (settings.rotationX) mesh.rotation.x = settings.rotationX;
  if (settings.rotationZ) mesh.rotation.z = settings.rotationZ;
  parent.add(mesh);
  return mesh;
}

export function addCylinder(parent, radiusTop, radiusBottom, height, material, x, y, z, segments, options) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments || 16), material);
  mesh.position.set(x, y, z);
  const settings = options || {};
  mesh.castShadow = settings.cast !== false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function addPlane(parent, width, height, material, x, y, z, rotation) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.position.set(x, y, z);
  if (rotation) mesh.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Surface of revolution on an ellipse. "profile" is a list of [radius, height] points.
// It is used for the stepped stands, roofs, walls and boards of the stadiums.
export function ringFromProfile(profile, ratio, material, options) {
  const settings = options || {};
  const segments = settings.segments || 160;
  const from = THREE.MathUtils.degToRad(settings.from === undefined ? 0 : settings.from);
  const to = THREE.MathUtils.degToRad(settings.to === undefined ? 360 : settings.to);
  const uvScale = settings.uvScale || 6;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let p = 0; p < profile.length - 1; p++) {
    const [r0, y0] = profile[p];
    const [r1, y1] = profile[p + 1];
    const length = Math.hypot(r1 - r0, y1 - y0);
    if (length < 0.0001) continue;
    const start = positions.length / 3;
    for (let i = 0; i <= segments; i++) {
      const angle = from + ((to - from) * i) / segments;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      positions.push(r0 * c, y0, r0 * ratio * s, r1 * c, y1, r1 * ratio * s);
      const u = (angle * (r0 + r1)) / 2 / uvScale;
      uvs.push(u, 0, u, length / (settings.uvScaleV || uvScale));
    }
    for (let i = 0; i < segments; i++) {
      const k = start + i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = settings.cast !== false;
  return mesh;
}

// A tube that follows an ellipse (roof beams, boundary rope, rails)
export function ellipseTube(radius, ratio, y, tubeRadius, material, from, to) {
  const points = [];
  const start = THREE.MathUtils.degToRad(from === undefined ? 0 : from);
  const end = THREE.MathUtils.degToRad(to === undefined ? 360 : to);
  const closed = to === undefined;
  const steps = 96;
  for (let i = 0; i < (closed ? steps : steps + 1); i++) {
    const angle = start + ((end - start) * i) / steps;
    points.push(new THREE.Vector3(radius * Math.cos(angle), y, radius * ratio * Math.sin(angle)));
  }
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, steps * 2, tubeRadius, 6, closed), material);
  mesh.castShadow = true;
  return mesh;
}

// Text label that always faces the camera
export function labelSprite(text, size, options) {
  const settings = options || {};
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  context.fillStyle = settings.background || "rgba(20,33,61,0.88)";
  context.beginPath();
  context.roundRect(6, 6, 500, 116, 28);
  context.fill();
  context.strokeStyle = settings.border || "#fca311";
  context.lineWidth = 6;
  context.stroke();
  context.fillStyle = settings.color || "#ffffff";
  context.font = "700 56px 'Google Sans', system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, 256, 68, 470);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(size * 4, size, 1);
  return sprite;
}

// Large flat sign with text (venue signs, gate names). Returns a mesh facing +z.
export function signMesh(text, width, height, background, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = Math.round((1024 * height) / width);
  const context = canvas.getContext("2d");
  context.fillStyle = background || "#14213d";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = color || "#fca311";
  context.font = "700 " + Math.round(canvas.height * 0.5) + "px 'Google Sans', system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 4, canvas.width * 0.92);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.6 }));
  return mesh;
}

// Night sky dome with a navy to orange horizon gradient
export function addSky(scene, topColor, horizonColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, topColor || "#04060c");
  gradient.addColorStop(0.55, "#14213d");
  gradient.addColorStop(1, horizonColor || "#5a3a12");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 8, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.name = "sky";
  scene.add(dome);
  return dome;
}

// Several small boxes of one kind drawn with a single InstancedMesh (lights, posts, bulbs ...)
export function instancedBoxes(parent, size, material, transforms, castShadow) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material, transforms.length);
  const matrix = new THREE.Matrix4();
  transforms.forEach((t, i) => {
    matrix.compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.ry || 0, 0)), new THREE.Vector3(t.sx || 1, t.sy || 1, t.sz || 1));
    mesh.setMatrixAt(i, matrix);
  });
  mesh.castShadow = !!castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
