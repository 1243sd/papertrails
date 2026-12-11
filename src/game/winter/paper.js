import * as THREE from 'three';

export function polygon(points) {
  const outline = new THREE.Shape();
  points.forEach(([x, y], i) => i ? outline.lineTo(x, y) : outline.moveTo(x, y));
  outline.closePath();
  return outline;
}

export function roundedSheet(width, depth, radius) {
  const w = width / 2, d = depth / 2, r = radius;
  const path = new THREE.Shape();
  path.moveTo(-w + r, -d);
  path.lineTo(w - r, -d); path.quadraticCurveTo(w, -d, w, -d + r);
  path.lineTo(w, d - r); path.quadraticCurveTo(w, d, w - r, d);
  path.lineTo(-w + r, d); path.quadraticCurveTo(-w, d, -w, d - r);
  path.lineTo(-w, -d + r); path.quadraticCurveTo(-w, -d, -w + r, -d);
  return path;
}
