import * as THREE from 'three';
import { PAW_HULL } from './paw-bind.js';

// Shared rendered/collision surface dimensions. The torso profile was narrowed
// from peak1.14m to.72m; its limbs retain the same dimensionless proportions.
// Bone lengths and the separately fitted generated paw are unchanged.
export const LIMB_SURFACE_SCALE = .72 / 1.14;
export const LEG_QUERY_RADII = Object.freeze({ foreUpper: .36 * LIMB_SURFACE_SCALE, hindUpper: .40 * LIMB_SURFACE_SCALE, upperDistal: .25 * LIMB_SURFACE_SCALE, lower: .24 * LIMB_SURFACE_SCALE, lowerDistal: .16 * LIMB_SURFACE_SCALE, shoulder: .50 * LIMB_SURFACE_SCALE, elbow: .26 * LIMB_SURFACE_SCALE });
const minimum = new THREE.Vector3(Infinity, Infinity, Infinity);
const maximum = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
for (let i = 0; i < PAW_HULL.length; i += 3) {
  minimum.x = Math.min(minimum.x, PAW_HULL[i]); minimum.y = Math.min(minimum.y, PAW_HULL[i + 1]); minimum.z = Math.min(minimum.z, PAW_HULL[i + 2]);
  maximum.x = Math.max(maximum.x, PAW_HULL[i]); maximum.y = Math.max(maximum.y, PAW_HULL[i + 1]); maximum.z = Math.max(maximum.z, PAW_HULL[i + 2]);
}
export const LEG_PAW_QUERY_BOUNDS = Object.freeze({ min: Object.freeze(minimum.toArray()), max: Object.freeze(maximum.toArray()) });
const local = new THREE.Vector3(), closest = new THREE.Vector3();
const inverse = new THREE.Quaternion();

// Signed closest distance to actual articulated joints and an oriented paw box.
// Capsules overbound the taper; the paw box overbounds gaps between toes. These
// are hurtbox approximations, never an exact indexed/skinned-triangle claim.
// Input point, pose, and all physical state are read-only. Only `out` is written.
export function closestLegSurface(point, pose, fore, out = {}) {
  out.point ||= new THREE.Vector3(); out.distance = Infinity; out.component = null;
  if (!pose?.valid) return out;
  const segment = (a, b, radius, component) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const squared = dx * dx + dy * dy + dz * dz;
    const t = squared > 1e-16 ? THREE.MathUtils.clamp(((point.x - a.x) * dx + (point.y - a.y) * dy + (point.z - a.z) * dz) / squared, 0, 1) : 0;
    const x = a.x + t * dx, y = a.y + t * dy, z = a.z + t * dz;
    const distance = Math.hypot(point.x - x, point.y - y, point.z - z) - radius;
    if (distance < out.distance) { out.distance = distance; out.point.set(x, y, z); out.component = component; }
  };
  segment(pose.hip, pose.hip, LEG_QUERY_RADII.shoulder, 'shoulder');
  segment(pose.hip, pose.knee, fore ? LEG_QUERY_RADII.foreUpper : LEG_QUERY_RADII.hindUpper, 'upper');
  segment(pose.knee, pose.knee, LEG_QUERY_RADII.elbow, 'elbow');
  segment(pose.knee, pose.ankle, LEG_QUERY_RADII.lower, 'lower');
  inverse.copy(pose.quaternion).invert();
  local.copy(point).sub(pose.root).applyQuaternion(inverse);
  closest.copy(local).clamp(minimum, maximum);
  let distance = closest.distanceTo(local);
  if (distance === 0) {
    let nearest = Infinity, axis = 'x', face = minimum.x;
    for (const key of ['x', 'y', 'z']) for (const side of [minimum, maximum]) {
      const depth = Math.abs(local[key] - side[key]);
      if (depth < nearest) { nearest = depth; axis = key; face = side[key]; }
    }
    distance = -nearest; closest[axis] = face;
  }
  if (distance < out.distance) {
    out.distance = distance; out.point.copy(closest).applyQuaternion(pose.quaternion).add(pose.root); out.component = 'paw';
  }
  return out;
}
