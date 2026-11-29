// Causal physical path planning. Resolved anchors are immutable world snapshots;
// new information can replace only the future, preserving the current P and V.
const EPS = 1e-9;
const copy = a => [a[0], a[1], a[2]];
const point = k => ({ t: k.t, p: k.p.toArray ? k.p.toArray() : copy(k.p) });
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function tangent(previous, current, next, bounded = true) {
  if (!next) return [0, 0, 0]; // arrival joins the held endpoint with zero velocity
  const before = Math.max(EPS, current.t - previous.t), after = Math.max(EPS, next.t - current.t);
  const v = current.p.map((_, i) => (next.p[i] - previous.p[i]) / (before + after));
  // A distant or very short adjacent segment cannot inject an arbitrarily
  // large endpoint derivative into this segment. The inherited join V is
  // preserved exactly; it is never silently clamped on a replan.
  const bound = 2 * Math.min(distance(previous.p, current.p) / before, distance(current.p, next.p) / after);
  if (!bounded) return v;
  const speed = Math.hypot(...v);
  return speed > bound && speed > EPS ? v.map(x => x * bound / speed) : v;
}

function segment(a, b, va, vb) {
  return { t0: a.t, t1: b.t, p0: copy(a.p), p1: copy(b.p), v0: copy(va), v1: copy(vb) };
}

export function samplePathSegment(s, time) {
  const dt = Math.max(EPS, s.t1 - s.t0), u = Math.max(0, Math.min(1, (time - s.t0) / dt));
  const u2 = u * u, u3 = u2 * u;
  const p = [], v = [], a = [];
  for (let i = 0; i < 3; i++) {
    p[i] = (2*u3 - 3*u2 + 1)*s.p0[i] + (u3 - 2*u2 + u)*dt*s.v0[i] + (-2*u3 + 3*u2)*s.p1[i] + (u3 - u2)*dt*s.v1[i];
    v[i] = ((6*u2 - 6*u)*s.p0[i] + (3*u2 - 4*u + 1)*dt*s.v0[i] + (-6*u2 + 6*u)*s.p1[i] + (3*u2 - 2*u)*dt*s.v1[i]) / dt;
    a[i] = ((12*u - 6)*s.p0[i] + (6*u - 4)*dt*s.v0[i] + (-12*u + 6)*s.p1[i] + (6*u - 2)*dt*s.v1[i]) / (dt*dt);
  }
  return { p, v, a };
}

export class CausalPathPlan {
  constructor(keys, seed = null) {
    this.segments = [];
    this.lastReplan = null;
    const K = keys.map(point);
    if (!K.length) { this.hold = [0, 0, 0]; return; }
    this.hold = copy(K[0].p);
    if (seed) {
      this.hold = copy(seed.p);
      this._appendFuture(seed.time, { p: copy(seed.p), v: copy(seed.v) }, K);
    } else {
      const velocities = K.map((k, i) => !i && K[1] ? k.p.map((x, j) => (K[1].p[j] - x) / Math.max(EPS, K[1].t - k.t)) : i ? tangent(K[i - 1], k, K[i + 1], false) : [0, 0, 0]);
      for (let i = 1; i < K.length; i++) if (K[i].t > K[i - 1].t + EPS) this.segments.push(segment(K[i - 1], K[i], velocities[i - 1], velocities[i]));
    }
  }

  sample(time) {
    const S = this.segments;
    if (!S.length) return { p: copy(this.hold), v: [0, 0, 0], a: [0, 0, 0] };
    if (time < S[0].t0) return { p: copy(S[0].p0), v: [0, 0, 0], a: [0, 0, 0] };
    if (time > S.at(-1).t1) return { p: copy(S.at(-1).p1), v: [0, 0, 0], a: [0, 0, 0] };
    for (const s of S) if (time <= s.t1) return samplePathSegment(s, time);
    return samplePathSegment(S.at(-1), time);
  }

  _appendFuture(time, join, keys) {
    const K = [{ t: time, p: copy(join.p) }, ...keys.filter(k => k.t > time + EPS)];
    let velocity = copy(join.v);
    for (let i = 1; i < K.length; i++) {
      const nextVelocity = tangent(K[i - 1], K[i], K[i + 1]);
      this.segments.push(segment(K[i - 1], K[i], velocity, nextVelocity));
      velocity = nextVelocity;
    }
  }

  retarget(time, keys, previousLastTime = null) {
    const K = keys.map(point);
    const lastIndex = previousLastTime === null ? -1 : K.findIndex(k => k.t === previousLastTime);
    // Appending d first changes the preceding b-c segment's terminal tangent.
    // Preserve the complete unaffected prefix, even when it lies in the future.
    const affectedStart = lastIndex > 0 ? K[lastIndex - 1].t : time;
    const joinTime = Math.max(time, affectedStart);
    const join = this.sample(joinTime), past = [];
    for (const s of this.segments) {
      if (s.t1 <= joinTime) past.push(s);
      else if (s.t0 < joinTime) past.push(segment({ t: s.t0, p: s.p0 }, { t: joinTime, p: join.p }, s.v0, join.v));
    }
    this.segments = past;
    this.hold = copy(join.p);
    this._appendFuture(joinTime, join, K);
    // Keep the same bounded historical span as Boss's resolved anchor buffer.
    if (K.length) this.segments = this.segments.filter(s => s.t1 >= K[0].t);
    this.lastReplan = { time, joinTime, p: copy(join.p), v: copy(join.v), futureEndpointCount: K.filter(k => k.t > joinTime + EPS).length };
  }
}

// Exact legacy Catmull position/analytic derivative. Used only to seed and
// certify a declared C1 action's transition; unmarked path evaluation is unchanged.
export function sampleLegacyPath(keys,time){
 const n=keys.length;if(!n)return{p:[0,0,0],v:[0,0,0]};
 const K=keys.map(point);if(time<=K[0].t)return{p:copy(K[0].p),v:[0,0,0]};
 if(time>=K[n-1].t)return{p:copy(K[n-1].p),v:[0,0,0]};
 let i=0;while(i<n-2&&K[i+1].t<=time)i++;
 const a=K[Math.max(0,i-1)],b=K[i],c=K[i+1],d=K[Math.min(n-1,i+2)],dt=Math.max(1e-4,c.t-b.t),t=(time-b.t)/dt,t2=t*t,t3=t2*t,p=[],v=[];
 for(let j=0;j<3;j++){const pa=a.p[j],pb=b.p[j],pc=c.p[j],pd=d.p[j],m1=(pc-pa)/Math.max(1e-4,c.t-a.t)*dt,m2=(pd-pb)/Math.max(1e-4,d.t-b.t)*dt;
 p[j]=(2*t3-3*t2+1)*pb+(t3-2*t2+t)*m1+(-2*t3+3*t2)*pc+(t3-t2)*m2;
 v[j]=((6*t2-6*t)*pb+(3*t2-4*t+1)*m1+(-6*t2+6*t)*pc+(3*t2-2*t)*m2)/dt;}
 return{p,v};
}
