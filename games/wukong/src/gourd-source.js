// One source-informed accessory hypothesis. Ratios are image observations,
// not recovered 3D dimensions. The actual left-waist binding remains in Hero.
import * as THREE from 'three';
import {mulberry32} from './rng.js';

// Retain the original lower profile and its original -.125 translation.
// New points begin only beyond the original narrow neck. All dimensions here
// are model-local authoring coordinates, not recovered source3D.
const PROFILE = [
  [0,0],[.04,.006],[.075,.025],[.10,.06],[.112,.105],
  [.104,.150],[.075,.195],[.035,.215],[.020,.226],
  [.035,.240],[.055,.257],[.068,.270],[.070,.280],[.068,.297],
  [.056,.315],[.040,.335],[.022,.348],[.014,.357],[.013,.371],[0,.380]
];
export function gourdRadius(localY){
  const y=localY+.125;
  if(y<=PROFILE[0][1]||y>=PROFILE.at(-1)[1])return 0;
  let i=0;while(PROFILE[i+1][1]<y)i++;
  const a=PROFILE[i],b=PROFILE[i+1],t=(y-a[1])/(b[1]-a[1]);
  return a[0]+(b[0]-a[0])*t;
}
function removePoleDegenerates(geometry){
  const p=geometry.attributes.position,index=geometry.index.array,kept=[];
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  for(let i=0;i<index.length;i+=3){a.fromBufferAttribute(p,index[i]);b.fromBufferAttribute(p,index[i+1]).sub(a);c.fromBufferAttribute(p,index[i+2]).sub(a);if(b.cross(c).lengthSq()>0)kept.push(index[i],index[i+1],index[i+2]);}
  geometry.setIndex(kept);
}

export function buildSourceGourd(){
  const g=new THREE.Group();g.name='gourd';
  // These are EXACT original jade/relief material factors. Temple RGB is not
  // used as an albedo sample; the same jade becomes cyan on the frozen ice.
  const glaze=new THREE.MeshStandardMaterial({color:0x78b9ad,roughness:.31,metalness:0,envMapIntensity:.8});
  const points=PROFILE.map(([r,y])=>new THREE.Vector2(r,y));
  const shape=new THREE.LatheGeometry(points,48);removePoleDegenerates(shape);
  const body=new THREE.Mesh(shape,glaze);body.name='gourd-body';body.scale.x=.48;body.position.y=-.125;g.add(body);
  const relief=new THREE.MeshStandardMaterial({color:0x639f94,roughness:.36,metalness:0});
  // Four lower scrolls and two upper scrolls retain the old six-path resource
  // budget. Curled engraving is approximate, not an invented exact motif.
  for(let scroll=0;scroll<6;scroll++){
    const upper=scroll>=4,angle=upper?(scroll-4)*Math.PI:scroll*Math.PI/2;
    const baseY=upper?.155:-.020,ring=upper?.020:.040,size=upper?.013:.021;
    const points=[];
    for(let i=0;i<=24;i++){
      const t=i/24,a=angle+t*Math.PI*2,r=size*(1-t);
      const yy=baseY+Math.sin(angle)*ring+Math.sin(a)*r;
      const zz=Math.cos(angle)*ring+Math.cos(a)*r;
      const radius=gourdRadius(yy),xx=-.48*Math.sqrt(Math.max(0,radius*radius-zz*zz))-.0014;
      points.push(new THREE.Vector3(xx,yy,zz));
    }
    const mesh=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.0014,4,false),relief);mesh.name='gourd-scroll-'+scroll;g.add(mesh);
  }
  // The source-visible join wrap and small stopper are gold; no jade roughness
  // or global color gain changes. This replaces the original red neck torus.
  const gold=new THREE.MeshStandardMaterial({color:0x8a6c2c,roughness:.42,metalness:.9});
  const goldGeometry=new THREE.TorusGeometry(.022,.0035,6,24);
  goldGeometry.rotateX(Math.PI/2);goldGeometry.scale(.48,1,1);goldGeometry.translate(0,.101,0);
  const wrap=new THREE.Mesh(goldGeometry,gold);wrap.name='gourd-gold-wrap-and-cap';g.add(wrap);
  // Merge the stopper into that existing trim mesh, so cloning/spectral mode
  // retain the original eight-mesh/material allocation count. Only the added
  // temporary primitive UUID is private; no Game/FX random stream is consumed.
  const original=Math.random;
  try{
    Math.random=mulberry32(0x676f7572);
    const cap=new THREE.CylinderGeometry(.016,.015,.009,16);cap.translate(0,.251,0);
    const offset=goldGeometry.attributes.position.count,index=[...goldGeometry.index.array,...Array.from(cap.index.array,i=>i+offset)];
    for(const key of ['position','normal','uv']){
      const a=goldGeometry.attributes[key],b=cap.attributes[key],data=new Float32Array(a.array.length+b.array.length);
      data.set(a.array);data.set(b.array,a.array.length);goldGeometry.setAttribute(key,new THREE.BufferAttribute(data,a.itemSize));
    }
    goldGeometry.setIndex(index);cap.dispose();
  }finally{Math.random=original;}
  g.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  g.userData.sourceGourd={version:1,bodyFactorsUnchanged:true,flattening:.48,nominalHeight:.38,lowerDiameter:.224,upperDiameter:.140,lobeCentreSeparation:.175,originalLowerProfileRetained:true,sourceDimensionsConditional:true,rawAssetsUnchanged:true};
  return g;
}
