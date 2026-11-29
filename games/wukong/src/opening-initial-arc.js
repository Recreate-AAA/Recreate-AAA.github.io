// One authored STATIC incoming shape. No video, input, clock or camera data.
// The source opening suggests a broad upper bow behind the approaching head;
// its exact 3D plane/scale remain artistic choices, not recovered measurements.
export const OPENING_INITIAL_ARC=Object.freeze({
  schema:'opening-body-upper-bow-v1',
  inclinationDegrees:55,
  historySpacing:.15,
  historySamples:400,
  plane:'incoming horizontal backward direction and world up',
  curvatureRule:'abs(d inclination/d arc) <= radians(55)*PI/bodyLength',
});

export function createOpeningHistory(origin,incoming,bodyLength){
  if(![origin.x,origin.y,origin.z,incoming.x,incoming.y,incoming.z,bodyLength].every(Number.isFinite)||!(bodyLength>0))throw Error('Invalid static opening authoring frame');
  let hx=-incoming.x,hz=-incoming.z,n=Math.hypot(hx,hz);
  if(n<1e-8){hx=0;hz=1;n=1;}hx/=n;hz/=n;
  const result=[{x:origin.x,y:origin.y,z:origin.z,openingInitialHistory:true}],ds=OPENING_INITIAL_ARC.historySpacing,amplitude=OPENING_INITIAL_ARC.inclinationDegrees*Math.PI/180;
  let x=origin.x,y=origin.y,z=origin.z;
  for(let i=1;i<OPENING_INITIAL_ARC.historySamples;i++){
    // Midpoint integration has an exact ds chord at every stored history edge.
    // The cos field has zero curvature at entry and exit; the reserve follows
    // its terminal tangent after the one-body-length authored bow.
    const s=(i-.5)*ds,u=Math.min(1,s/bodyLength),angle=amplitude*Math.cos(Math.PI*u),horizontal=Math.cos(angle);
    x+=hx*horizontal*ds;y+=Math.sin(angle)*ds;z+=hz*horizontal*ds;
    result.push({x,y,z,openingInitialHistory:true});
  }
  return result;
}

// Semantic lifetime: active only while the actual body still samples any of
// the newly authored initial history. No clock or video-specific threshold.
export function hasOpeningHistory(trail,bodyLength){
 let arc=0;
 for(let i=0;i<trail.length;i++){
  if(trail[i].openingInitialHistory)return true;
  if(i+1<trail.length){const a=trail[i],b=trail[i+1];arc+=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);if(arc>=bodyLength)return false;}
 }
 return false;
}
