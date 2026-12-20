// textures.js - procedural surface textures (generated with the 2D canvas at run time).
// They are used as PBR "map" and "bumpMap" inputs of MeshStandardMaterial, so no image files are needed.
import * as THREE from "three";

// Small deterministic random generator so every venue always looks the same
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Creates a canvas, lets drawFunction paint on it and wraps it as a repeating texture
function makeTexture(width, height, drawFunction, repeatX, repeatY, isColor) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  drawFunction(context, width, height, createRandom(width * 31 + height * 17 + (repeatX || 1)));
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX || 1, repeatY || 1);
  texture.anisotropy = 4;
  if (isColor !== false) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function speckle(context, width, height, count, random, colors, maxSize) {
  for (let i = 0; i < count; i++) {
    context.fillStyle = colors[Math.floor(random() * colors.length)];
    const size = 1 + random() * maxSize;
    context.fillRect(random() * width, random() * height, size, size);
  }
}

// Grey noise used as bump map (gives surfaces tiny height differences)
export function bumpTexture(repeatX, repeatY) {
  return makeTexture(256, 256, (c, w, h, r) => {
    c.fillStyle = "#808080";
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, 5000, r, ["#606060", "#a0a0a0", "#707070", "#909090"], 3);
  }, repeatX, repeatY, false);
}

export function grassTexture(stripes, repeatX, repeatY) {
  return makeTexture(1024, 1024, (c, w, h, r) => {
    c.fillStyle = "#2f6a2b";
    c.fillRect(0, 0, w, h);
    const band = h / stripes;
    for (let i = 0; i < stripes; i++) {
      c.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.12)";
      c.fillRect(0, i * band, w, band);
    }
    speckle(c, w, h, 14000, r, ["#3d7d36", "#285a25", "#4a8b3c", "#244f22"], 2.5);
  }, repeatX, repeatY);
}

export function concreteTexture(repeatX, repeatY) {
  return makeTexture(512, 512, (c, w, h, r) => {
    c.fillStyle = "#7d8088";
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, 9000, r, ["#8f929a", "#6d7078", "#999ca3", "#62656c"], 3);
    c.strokeStyle = "rgba(0,0,0,0.25)";
    c.lineWidth = 2;
    c.strokeRect(0, 0, w, h);
  }, repeatX, repeatY);
}

export function asphaltTexture(repeatX, repeatY) {
  return makeTexture(512, 512, (c, w, h, r) => {
    c.fillStyle = "#2a2c31";
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, 9000, r, ["#3a3d44", "#1d1f23", "#474a52"], 2.5);
  }, repeatX, repeatY);
}

export function dirtTexture(color, repeatX, repeatY) {
  return makeTexture(512, 512, (c, w, h, r) => {
    c.fillStyle = color || "#b99a64";
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, 8000, r, ["rgba(255,255,255,0.12)", "rgba(0,0,0,0.15)", "rgba(90,60,20,0.2)"], 3);
  }, repeatX, repeatY);
}

export function carpetTexture(color, repeatX, repeatY) {
  return makeTexture(256, 256, (c, w, h, r) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, 7000, r, ["rgba(255,255,255,0.08)", "rgba(0,0,0,0.18)"], 2);
    c.strokeStyle = "rgba(252,163,17,0.14)";
    c.lineWidth = 2;
    for (let i = -h; i < w; i += 32) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + h, h);
      c.stroke();
    }
  }, repeatX, repeatY);
}

export function woodTexture(color, repeatX, repeatY) {
  return makeTexture(512, 512, (c, w, h, r) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      c.strokeStyle = r() > 0.5 ? "rgba(0,0,0,0.13)" : "rgba(255,255,255,0.07)";
      c.lineWidth = 1 + r() * 2;
      const x = r() * w;
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(x + r() * 14 - 7, h * 0.3, x + r() * 14 - 7, h * 0.7, x + r() * 10 - 5, h);
      c.stroke();
    }
    c.strokeStyle = "rgba(0,0,0,0.45)";
    c.lineWidth = 3;
    for (let x = 0; x < w; x += 128) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, h);
      c.stroke();
    }
  }, repeatX, repeatY);
}

// Acoustic wall panel: vertical wooden slats on dark felt
export function slatTexture(color, repeatX, repeatY) {
  return makeTexture(256, 256, (c, w, h, r) => {
    c.fillStyle = "#0d0f14";
    c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      c.fillStyle = color;
      c.fillRect(x + 2, 0, 11, h);
      c.fillStyle = "rgba(255,255,255,0.1)";
      c.fillRect(x + 2, 0, 3, h);
    }
    speckle(c, w, h, 2500, r, ["rgba(0,0,0,0.25)", "rgba(255,255,255,0.08)"], 2);
  }, repeatX, repeatY);
}

// Woven fabric / padded acoustic panel
export function fabricTexture(color, repeatX, repeatY) {
  return makeTexture(256, 256, (c, w, h) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(0,0,0,0.22)";
    c.lineWidth = 1;
    for (let i = 0; i < w; i += 4) {
      c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke();
      c.beginPath(); c.moveTo(0, i); c.lineTo(w, i); c.stroke();
    }
    c.strokeStyle = "rgba(255,255,255,0.12)";
    c.lineWidth = 3;
    c.strokeRect(0, 0, w, h);
  }, repeatX, repeatY);
}

export function plasterTexture(color, repeatX, repeatY) {
  return makeTexture(256, 256, (c, w, h, r) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, 4000, r, ["rgba(255,255,255,0.07)", "rgba(0,0,0,0.1)"], 3);
  }, repeatX, repeatY);
}

export function thatchTexture(repeatX, repeatY) {
  return makeTexture(256, 256, (c, w, h, r) => {
    c.fillStyle = "#8a6a34";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      c.strokeStyle = ["#a98443", "#6b5026", "#c29a55", "#7d5e2c"][Math.floor(r() * 4)];
      c.lineWidth = 1 + r() * 1.5;
      const x = r() * w;
      const y = r() * h;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + r() * 6 - 3, y + 14 + r() * 18); c.stroke();
    }
  }, repeatX, repeatY);
}

export function stripeTexture(colorA, colorB, repeatX, repeatY) {
  return makeTexture(128, 128, (c, w, h) => {
    c.fillStyle = colorA;
    c.fillRect(0, 0, w, h);
    c.fillStyle = colorB;
    for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 16, h);
  }, repeatX, repeatY);
}

// Football pitch with mowing stripes and all white markings (105 m x 68 m)
export function footballPitchTexture() {
  return makeTexture(2048, 1328, (c, w, h, r) => {
    c.fillStyle = "#2f6a2b";
    c.fillRect(0, 0, w, h);
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      c.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.12)";
      c.fillRect((i * w) / bands, 0, w / bands, h);
    }
    speckle(c, w, h, 24000, r, ["#3d7d36", "#285a25", "#4a8b3c"], 2.5);
    const m = w / 105; // pixels per metre
    c.strokeStyle = "rgba(255,255,255,0.92)";
    c.lineWidth = 5;
    c.strokeRect(m * 2, m * 2, w - m * 4, h - m * 4);
    c.beginPath(); c.moveTo(w / 2, m * 2); c.lineTo(w / 2, h - m * 2); c.stroke();
    c.beginPath(); c.arc(w / 2, h / 2, m * 9.15, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "rgba(255,255,255,0.92)";
    c.beginPath(); c.arc(w / 2, h / 2, 7, 0, Math.PI * 2); c.fill();
    [0, 1].forEach((side) => {
      const x0 = side === 0 ? m * 2 : w - m * 2;
      const dir = side === 0 ? 1 : -1;
      c.strokeRect(side === 0 ? x0 : x0 - m * 16.5, h / 2 - m * 20.16, m * 16.5, m * 40.32);
      c.strokeRect(side === 0 ? x0 : x0 - m * 5.5, h / 2 - m * 9.16, m * 5.5, m * 18.32);
      c.beginPath(); c.arc(x0 + dir * m * 11, h / 2, 6, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(x0 + dir * m * 11, h / 2, m * 9.15, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93); c.stroke();
    });
  }, 1, 1);
}

// Cricket outfield: wide mowing stripes
export function cricketOutfieldTexture() {
  return grassTexture(16, 1, 1);
}

export function adBoardTexture() {
  return makeTexture(2048, 64, (c, w, h) => {
    c.fillStyle = "#14213d";
    c.fillRect(0, 0, w, h);
    c.font = "700 36px system-ui, sans-serif";
    c.textBaseline = "middle";
    const words = ["EVENTRA", "EXPLORE IN 3D", "BOOK YOUR SEAT", "EVENTRA"];
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 === 0 ? "#fca311" : "#ffffff";
      c.fillText(words[i % words.length], 20 + i * 256, h / 2);
    }
  }, 6, 1);
}

// Returns { texture, context, width, height } so animated screens can redraw the canvas later
export function screenCanvas(width, height, drawFunction) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  drawFunction(context, width, height, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return {
    texture,
    redraw(time) {
      drawFunction(context, width, height, time);
      texture.needsUpdate = true;
    },
  };
}

// Net texture: transparent with a thin grid (goal nets)
export function netTexture(repeatX, repeatY) {
  return makeTexture(64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = "rgba(255,255,255,0.8)";
    c.lineWidth = 3;
    c.strokeRect(0, 0, w, h);
  }, repeatX, repeatY);
}
