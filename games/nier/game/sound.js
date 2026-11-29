// Which take sounds for what happens: the simulation's events and states, turned into cues. Every take is a stretch
// of the recordings' own sound (tools/takes.py, assets/audio/takes.json); a take's delay there is how long after its
// cause the recording has it (the recordings' sound runs about 0.3 s behind their picture).
import { hyp } from './util.js';

const LAG = 0.3;                                             // pod: fire held at 0.49 s shows at 0.55 s and sounds at 0.80 s
const SWING = { light1: 'light1', light2: 'light2', light3: 'light3', light4: 'light4', heavy1: 'heavy1', heavy2: 'heavy2',
  air1: 'light1', air2: 'light2', air3: 'light3', launcher: 'launcher', counter: 'light3' };
// The tank's own steady sound by how far off it is (boss: -20 dB beside it; boss-fight-1: -23 dB from 35 m; from 50 m and
// more the quiet between its volleys is the plaza's own, -29 dB: attack, figure, pod)
const TANK = [[15, 0.8], [30, 0.6], [40, 0.3], [50, 0.08], [60, 0]];
// One of its volleys going off, by how far off it is: boss 24.2 s from 12 m; figure 2.6-14.7 s from 50 to 56 m, 6 to 8 dB
// over the quiet; from beyond 60 m only 2 to 4 dB (figure 17.7-23.7 s, attack all through); from 8 m 5 to 6 dB over the
// fight's own sound (boss-fight-2 4.4 s)
const BANG = [[8, 2.0], [14, 1.1], [40, 0.8], [56, 0.66], [62, 0.5], [70, 0.4], [90, 0.2]];
const along = (table, x) => { if (x <= table[0][0]) return table[0][1]; for (let i = 1; i < table.length; i++) if (x < table[i][0]) { const k = (x - table[i - 1][0]) / (table[i][0] - table[i - 1][0]); return table[i - 1][1] + (table[i][1] - table[i - 1][1]) * k; } return table[table.length - 1][1]; };

export function createSound(audio, sim) {
  const G = sim.G;
  let started = false, hits = 0;
  // a state of the game as the recording's sound has it: the same, LAG seconds later
  const late = () => { let value = false, want = false, since = 0; return (v, t) => { if (t < since) since = t; if (v !== want) { want = v; since = t; } if (want !== value && t - since >= LAG) value = want; return value; }; };
  const firing = late();
  let fought = false;
  const distance = () => { const b = G.boss, p = G.player; return b && b.present && !b.destroyed ? hyp(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]) : null; };
  return {
    start() { if (started) return; started = true; audio.loop('bed', 1); audio.loop('tank', 0); audio.loop('battle', 0); audio.loop('podfire', 0); this.frame(); },
    reset() { audio.cut(); /* the loops keep running: the plaza's sound has no beginning */ },
    step(events) {
      for (const e of events) {
        switch (e.type) {
          case 'swing': if (SWING[e.name]) audio.play(SWING[e.name]); break;
          // (a blow that lands stands 6 dB over the fight's sound above 2.5 kHz for the half second after: boss-fight-2, the
          // first blows of its chains; the takes as they were cut gave 3)
          case 'strikeHit': audio.play(hits++ % 2 ? 'hit2' : 'hit1', { gain: 1.6 }); break;
          case 'evade': audio.play('evade'); break;
          case 'diveLand': audio.play('diveLand'); break;
          case 'laserCharge': audio.play('laser'); break;
          case 'voice': audio.play(e.id); break;
          case 'decor': { if (e.age) break; const d = distance(); if (d !== null) audio.play('bang', { gain: along(BANG, d) }); break; }
          case 'bossGun': audio.play('gun', { gain: 0.9 }); break;
          // (a pod coming down is the tank's own bang; both together sound once)
          case 'slam': if (!(e.both && e.side > 0)) audio.play('bang', { gain: e.both ? 1.5 : e.kind === 'sweep' ? 0.6 : 1.0 }); break;
          case 'bossDown': audio.play('destruction'); break;
          default: break;
        }
      }
    },
    // the steady sounds follow the game's state: the tank's by its distance, the fight's while it lasts, the Pod's fire while it is held
    frame() {
      const d = distance(), over = G.fight.ended;
      audio.level('tank', d === null || over ? 0 : along(TANK, d), over ? 0.1 : 0.4);
      // (the fight's comes in at once with the first hit: boss-fight-2 at 1.0 s)
      const fight = G.fight.hostile && !over && !!G.boss && G.boss.engaged;
      audio.level('battle', fight ? 0.8 : 0, over ? 0.1 : fight && !fought ? 0.06 : 0.35); fought = fight;
      audio.level('podfire', firing(G.pods.pod042.firing, G.time) ? 1.1 : 0, 0.06);
    },
  };
}
