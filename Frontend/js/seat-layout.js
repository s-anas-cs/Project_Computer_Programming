// seat-layout.js - turns a backend seat (section + row + number) into a 3D position.
// The backend sends the same layout numbers (venues.json), so every 3D seat has a real backend seat id.
import * as THREE from "three";

// Returns { position: Vector3, rotationY, scale } for one seat.
export function getSeatTransform(venue, section, row, number) {
  const layout = venue.layout;
  if (section.shape === "arc") return getArcSeat(layout, section, row, number);
  return getGridSeat(section, row, number);
}

// Seats on a curved stand around an elliptical stadium
function getArcSeat(layout, section, row, number) {
  const tier = layout.tiers[section.tier];
  const fraction = (number - 0.5) / section.perRow;
  const angle = THREE.MathUtils.degToRad(section.angleFrom + (section.angleTo - section.angleFrom) * fraction);
  const radius = tier.innerRadius + (row - 1) * tier.rowDepth + tier.rowDepth * 0.55;
  const x = radius * Math.cos(angle);
  const z = radius * layout.ratio * Math.sin(angle);
  const y = tier.baseY + (row - 1) * tier.rowRise;
  const stepAngle = THREE.MathUtils.degToRad(section.angleTo - section.angleFrom) / section.perRow;
  const spacing = radius * stepAngle;
  return {
    position: new THREE.Vector3(x, y, z),
    rotationY: Math.atan2(-x, -z), // seat looks at the centre of the field
    scale: THREE.MathUtils.clamp(spacing / 1.15, 0.5, 1.45),
  };
}

// Seats in straight (optionally slightly curved) rows: cinema, concert, seminar, festival
function getGridSeat(section, row, number) {
  const facing = THREE.MathUtils.degToRad(section.facing);
  const forward = new THREE.Vector2(Math.sin(facing), Math.cos(facing));
  const right = new THREE.Vector2(-Math.cos(facing), Math.sin(facing));
  let sideOffset = (number - 1 - (section.perRow - 1) / 2) * section.seatSpacing;
  if (section.aisleAfter > 0) sideOffset += number > section.aisleAfter ? section.aisleGap / 2 : -section.aisleGap / 2;
  const backOffset = (row - 1) * section.rowSpacing;
  const curveOffset = section.curve * sideOffset * sideOffset; // outer seats come a little closer to the screen/stage
  const x = section.x + right.x * sideOffset - forward.x * backOffset + forward.x * curveOffset;
  const z = section.z + right.y * sideOffset - forward.y * backOffset + forward.y * curveOffset;
  return {
    position: new THREE.Vector3(x, section.y + (row - 1) * section.rise, z),
    rotationY: facing,
    scale: THREE.MathUtils.clamp(section.seatSpacing / 1.1, 0.6, 1.3),
  };
}

// Middle seat of a section (used for the section camera and the section label)
export function getSectionCenter(venue, section) {
  const middleRow = Math.ceil(section.rows / 2);
  const middleSeat = Math.ceil(section.perRow / 2);
  return getSeatTransform(venue, section, middleRow, middleSeat).position;
}

// Approximate width of one row in metres (used to choose the camera distance)
export function getSectionWidth(venue, section) {
  const first = getSeatTransform(venue, section, 1, 1).position;
  const last = getSeatTransform(venue, section, 1, section.perRow).position;
  return first.distanceTo(last);
}
