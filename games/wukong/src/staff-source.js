// Inferred from the clear primary rear views; no animation or gameplay clock.
import * as THREE from 'three';
import { mergeGeometries } from '../lib/jsm/utils/BufferGeometryUtils.js';
export const SOURCE_STAFF_LENGTH = 2.65;

export function buildSourceStaff() {
  const group = new THREE.Group(); group.name = 'staff';
  const length = SOURCE_STAFF_LENGTH, half = length / 2;
  const bronze = new THREE.MeshStandardMaterial({color:0x342b22, roughness:.53, metalness:.48});
  const gold = new THREE.MeshStandardMaterial({color:0xb8a16a, roughness:.43, metalness:.83});
  const recess = new THREE.MeshStandardMaterial({color:0x71603b, roughness:.55, metalness:.70});
  const add = (geometry, material, y = 0) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.y = y;
    mesh.castShadow = true; group.add(mesh); return mesh;
  };
  add(new THREE.CylinderGeometry(.024, .024, length - .30, 16), bronze);
  // Thin winding follows the hand span without changing the contact axis.
  for (let i = -9; i <= 9; i++) {
    const winding = add(new THREE.TorusGeometry(.0244, .0015, 4, 16), recess, i * .028);
    winding.rotation.x = Math.PI / 2;
  }
  for (const sign of [-1, 1]) {
    const end = new THREE.Group(); end.scale.y = sign; end.userData.collisionEnd=sign; group.add(end);
    const put = (geometry, material, y) => {
      const mesh = new THREE.Mesh(geometry, material); mesh.position.y = y;
      mesh.castShadow = true; end.add(mesh); return mesh;
    };
    const start = half - .36;
    const profile = [[.024,start],[.032,start+.015],[.033,start+.04],
      [.027,start+.065],[.031,start+.10],[.044,start+.14],[.036,start+.18],
      [.034,start+.25],[.047,start+.29],[.037,start+.32],[.025,half],[0,half]];
    put(new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)),24), gold,0);
    for (const y of [start+.035,start+.10,start+.285,start+.315]) {
      const ring = put(new THREE.TorusGeometry(y > start+.25 ? .043 : .034,.003,5,24),recess,y);
      ring.rotation.x = Math.PI / 2;
    }
    // Open cloud scrolls create the observed broad finial silhouette. The
    // engraving and unobserved sides remain an artistic reconstruction.
    for (let lobe = 0; lobe < 4; lobe++) {
      const angle = lobe * Math.PI / 2 + (sign < 0 ? Math.PI/4 : 0);
      const radial = new THREE.Vector3(Math.cos(angle),0,Math.sin(angle));
      const tangent = new THREE.Vector3(-Math.sin(angle),0,Math.cos(angle));
      const points = [];
      for (let i=0;i<=40;i++) {
        const t=i/40, y=start+.075+.265*t;
        const r=.028+.055*Math.sin(Math.PI*t)**1.2;
        points.push(radial.clone().multiplyScalar(r).addScaledVector(tangent,.016*Math.sin(2*Math.PI*t)).setY(y));
      }
      put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),40,.0055,6,false),gold,0);
      const curl=[];
      for (let i=0;i<=32;i++) {
        const a=i/32*Math.PI*1.7;
        curl.push(radial.clone().multiplyScalar(.047+.018*Math.cos(a))
          .addScaledVector(tangent,.018*Math.sin(a)).setY(start+.22+.028*Math.sin(a)));
      }
      put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curl),32,.0035,5,false),gold,0);
    }
  }
  group.userData.length = length;
  group.userData.poseReferenceLength = 2.25;
  group.updateMatrixWorld(true);
  const point = new THREE.Vector3(); let maximumRadius = 0;
  const sections=new Map();
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    const key=mesh.parent.userData.collisionEnd ?? 0;
    if (!sections.has(key)) sections.set(key,{a:Infinity,b:-Infinity,radius:0});
    const section=sections.get(key);
    const positions = mesh.geometry.attributes.position;
    for (let i=0;i<positions.count;i++) {
      point.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld);
      maximumRadius = Math.max(maximumRadius,Math.hypot(point.x,point.z));
      section.a=Math.min(section.a,point.y);section.b=Math.max(section.b,point.y);
      section.radius=Math.max(section.radius,Math.hypot(point.x,point.z));
    }
  });
  group.userData.maximumRadius = maximumRadius;
  group.userData.collisionSegments=Array.from(sections.values());
  // Bake the fixed ornament transforms once, grouping by material. Reverse
  // mirrored-end winding when baking so outward normals and visible sides
  // agree with the original negative-scale group.
  const buckets=new Map(),originalMeshes=[];
  group.traverse(mesh=>{if(!mesh.isMesh)return;
    originalMeshes.push(mesh);
    const geometry=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    if(mesh.matrixWorld.determinant()<0){
      const indices=geometry.index.array;
      for(let i=0;i<indices.length;i+=3){const old=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=old;}
    }
    if(!buckets.has(mesh.material))buckets.set(mesh.material,[]);
    buckets.get(mesh.material).push(geometry);
  });
  group.clear();
  for(const [material,parts] of buckets){
    const geometry=mergeGeometries(parts,false);
    if(!geometry)throw Error('Staff material geometry could not be merged');
    const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=true;group.add(mesh);
    parts.forEach(part=>part.dispose());
  }
  originalMeshes.forEach(mesh=>mesh.geometry.dispose());
  group.userData.originalDrawCalls=originalMeshes.length;
  group.userData.mergedDrawCalls=buckets.size;
  group.userData.sourceGeometry = 'Procedural source-informed cloud finials; inferred, not exact extracted geometry';
  return group;
}
