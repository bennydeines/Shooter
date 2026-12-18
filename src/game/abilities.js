// Tactical abilities: catalog, per-operator kits (Q / E / C / X), charges, recharge and ultimate points.
// Every ability is equipment a real squad could carry: grenades, wire, sensors, shields, medical kit.
import * as THREE from 'three';

export const SLOT_KEYS = ['Q', 'E', 'C', 'X'];

// kind: throw = thrown projectile, place = put down at the aim point, deploy = set up in front of you,
// self = acts on you (and nearby allies). charges / cd: maximum charges and seconds to restore one.
export const ABILITIES = {
  flash: { name: 'Blendgranate', kind: 'throw', charges: 2, cd: 35, desc: 'Blendet jeden, der zur Detonation schaut, bis zu 2,5 s – auch dich.' },
  smoke: { name: 'Rauchgranate', kind: 'throw', charges: 2, cd: 40, desc: 'Dichte Rauchwolke für 15 s. Blockiert jede Sicht.' },
  molotov: { name: 'Brandsatz', kind: 'throw', charges: 1, cd: 40, desc: 'Zerbricht beim Aufprall. Brennende Fläche für 7 s.' },
  frag: { name: 'Splittergranate', kind: 'throw', charges: 2, cd: 35, desc: 'Zünder 2 s. Im Nahbereich tödlich, prallt von Wänden ab.' },
  conc: { name: 'Schockgranate', kind: 'throw', charges: 1, cd: 35, desc: 'Betäubt 3 s: bremst, verwackelt das Zielen.' },
  knives: { name: 'Wurfmesser', kind: 'throw', charges: 3, cd: 10, desc: 'Lautloses Messer. Kopftreffer sind tödlich.' },
  dart: { name: 'Aufklärungspfeil', kind: 'throw', charges: 1, cd: 30, desc: 'Bleibt stecken und deckt 3× Gegner in Sichtlinie auf (35 m).' },
  wire: { name: 'Stacheldraht', kind: 'place', range: 14, charges: 1, cd: 35, desc: 'Drahtrolle am Zielpunkt. Bremst Gegner stark und verletzt.' },
  tripwire: { name: 'Stolperdraht', kind: 'place', range: 9, charges: 2, cd: 30, desc: 'Fast unsichtbarer Draht. Wer ihn auslöst, wird aufgedeckt und strauchelt.' },
  sensor: { name: 'Bewegungssensor', kind: 'place', range: 16, charges: 1, cd: 40, desc: 'Meldet rennende Gegner im Umkreis von 12 m. Wer geht, bleibt unentdeckt.' },
  barricade: { name: 'Stahlschild', kind: 'deploy', charges: 1, cd: 30, desc: 'Kugelsichere Deckung auf Brusthöhe. Hält 600 Schaden aus.' },
  turret: { name: 'Wächter-Turm', kind: 'deploy', charges: 1, cd: 45, desc: 'Automatisches Geschütz für 30 s.' },
  armor: { name: 'Plattenträger', kind: 'self', charges: 1, cd: 35, desc: '+50 Panzerung für dich und Verbündete in 7 m.' },
  stim: { name: 'Kampfspritze', kind: 'self', charges: 1, cd: 30, desc: '6 s schneller laufen, feuern und nachladen. Heilt 25 LP.' },
  dash: { name: 'Ausweichsprint', kind: 'self', charges: 2, cd: 14, desc: 'Schneller Ausfallschritt in Laufrichtung.' },
  medpack: { name: 'Sanitätspack', kind: 'self', charges: 1, cd: 24, desc: 'Heilt 60 LP über 3 s – dich und Verbündete in 8 m.' },
  stealth: { name: 'Schleichmodus', kind: 'self', charges: 1, cd: 30, desc: '8 s lautlose Schritte und etwas schneller.' },
  // ultimates (cost = points: 1 per kill, 1 per death, 1 every 30 s alive)
  assault: { ult: true, name: 'Sturmangriff', kind: 'self', desc: 'Volle Heilung, +50 Panzerung, 10 s Kampfspritze, alle Magazine voll.' },
  fortress: { ult: true, name: 'Festung', kind: 'self', desc: '12 s: 40 % weniger Schaden, immun gegen Blenden, Betäuben und Bremsen.' },
  thermal: { ult: true, name: 'Wärmebildsicht', kind: 'self', desc: '12 s: Gegner in Sichtlinie werden markiert – auch durch Rauch.' },
  lazarett: { ult: true, name: 'Lazarett', kind: 'self', desc: 'Heilt dein Team in 15 m vollständig und gibt +50 Panzerung.' },
  lockdown: { ult: true, name: 'Sperrzone', kind: 'place', range: 40, desc: 'Störsender: Gegner in 9 m werden aufgedeckt, gebremst und können 8 s keine Fähigkeiten nutzen.' },
  mortar: { ult: true, name: 'Mörserschlag', kind: 'place', range: 90, desc: '6 Granaten schlagen 2 s später um den Zielpunkt ein.' },
  drone: { ult: true, name: 'Drohnen-Scan', kind: 'self', desc: '3 Luft-Scans in 6 s decken alle Gegner im Umkreis von 60 m auf.' },
  smokewall: { ult: true, name: 'Nebelwand', kind: 'place', desc: 'Lange Rauchwand in Blickrichtung für 18 s.' },
};

// Thrown equipment. speed m/s, gravity m/s², fuse s.
export const THROWS = {
  frag: { kind: 'frag', speed: 19, gravity: 17, radius: 0.09, bounce: 0.38, fuse: 2.0, life: 6, splashR: 6, splashDmg: 125 },
  flash: { kind: 'flash', speed: 21, gravity: 17, radius: 0.08, bounce: 0.35, fuse: 0.95, life: 4 },
  conc: { kind: 'conc', speed: 20, gravity: 17, radius: 0.08, bounce: 0.35, fuse: 1.3, life: 4 },
  smoke: { kind: 'smoke', speed: 18, gravity: 17, radius: 0.09, bounce: 0.3, fuse: 2.2, life: 6 },
  molotov: { kind: 'molotov', speed: 17, gravity: 17, radius: 0.09, life: 5 },
  knife: { kind: 'knife', speed: 42, gravity: 6, radius: 0.06, life: 3, damage: 55, head: 3 },
  dart: { kind: 'dart', speed: 38, gravity: 11, radius: 0.05, life: 5 },
  shell: { kind: 'shell', speed: 60, gravity: 20, radius: 0.1, life: 6, splashR: 5, splashDmg: 95 },
};

const _v = new THREE.Vector3();

/** Build the runtime slot state for an operator's kit. */
export function makeSlots(kit) {
  if (!kit) return [];
  return kit.map((k) => {
    const def = ABILITIES[k.id];
    const max = def.ult ? 1 : k.charges ?? def.charges;
    return { id: k.id, def, max, charges: def.ult ? 0 : max, cd: k.cd ?? def.cd ?? 0, t: 0, cost: k.cost || 7 };
  });
}

/** Where the actor is aiming: first world/shield hit within range, else the point at max range. */
export function aimPoint(actor, range, out = new THREE.Vector3()) {
  const g = actor.game;
  const eye = actor.eye(_v);
  const f = actor.forward(new THREE.Vector3());
  const wh = g.world.raycast(eye.x, eye.y, eye.z, f.x, f.y, f.z, range, false);
  const t = wh ? Math.max(0, wh.t - 0.05) : range;
  out.copy(eye).addScaledVector(f, t);
  out.hit = wh ? { nx: wh.nx, ny: wh.ny, nz: wh.nz } : null;
  return out;
}

function throwDir(actor, up = 0.16) {
  const d = actor.forward(new THREE.Vector3());
  d.y += up;
  return d.normalize();
}

/** Perform ability `id` for `actor`. Returns true when it was used. */
export function performAbility(actor, id) {
  const g = actor.game;
  const eye = actor.eye(new THREE.Vector3());
  const ff = actor.flatForward(new THREE.Vector3());
  switch (id) {
    // ---- thrown
    case 'frag':
    case 'flash':
    case 'conc':
    case 'smoke':
    case 'molotov':
      g.spawnProjectile(actor, eye, throwDir(actor), THROWS[id], null);
      actor.events.push({ type: 'throw' });
      return true;
    case 'knives':
      g.spawnProjectile(actor, eye, throwDir(actor, 0.012), THROWS.knife, null);
      actor.events.push({ type: 'throw', knife: true });
      return true;
    case 'dart':
      g.spawnProjectile(actor, eye, throwDir(actor, 0.05), THROWS.dart, null);
      actor.events.push({ type: 'throw', dart: true });
      return true;
    // ---- placed at aim point
    case 'wire': {
      const p = aimPoint(actor, ABILITIES.wire.range);
      return g.spawnWire(actor, p, ff);
    }
    case 'tripwire': {
      const p = aimPoint(actor, ABILITIES.tripwire.range);
      return g.spawnTripwire(actor, p, p.hit);
    }
    case 'sensor': {
      const p = aimPoint(actor, ABILITIES.sensor.range);
      return g.spawnSensor(actor, p);
    }
    case 'lockdown': {
      const p = aimPoint(actor, ABILITIES.lockdown.range);
      return g.spawnLockdown(actor, p);
    }
    case 'mortar': {
      const p = aimPoint(actor, ABILITIES.mortar.range);
      return g.mortarStrike(actor, p);
    }
    case 'smokewall':
      return g.smokeWall(actor);
    // ---- deployed in front
    case 'barricade':
      return g.spawnBarricade(actor, actor.pos.clone().addScaledVector(ff, 1.7), actor.yaw);
    case 'turret':
      g.spawnTurret(actor, actor.pos.clone().addScaledVector(ff, 1.4), 30);
      return true;
    // ---- self / team
    case 'armor':
      g.teamEffect(actor, 7, (a) => {
        a.armor = Math.max(a.armor, 50);
      }, 0x9ab0c8);
      return true;
    case 'stim':
      actor.stimT = 6;
      actor.addHot(25, 6);
      return true;
    case 'dash': {
      const d = actor.moveDir.lengthSq() > 0.01 ? actor.moveDir.clone().normalize() : ff;
      actor.dodgeDir.copy(d);
      actor.dodgeT = 0.2;
      return true;
    }
    case 'medpack':
      g.teamEffect(actor, 8, (a) => a.addHot(60, 3), 0x60e0a0);
      return true;
    case 'stealth':
      actor.stealthT = 8;
      return true;
    case 'assault':
      actor.hp = actor.maxHp;
      actor.armor = Math.max(actor.armor, 50);
      actor.stimT = 10;
      for (const w of actor.weapons) {
        if (!w.def.mag) continue;
        w.reserve = Math.max(w.reserve, w.def.reserve || 0);
        w.mag = w.def.mag;
        w.reloading = false;
      }
      return true;
    case 'fortress':
      actor.dmgRedT = 12;
      actor.armor = Math.max(actor.armor, 50);
      actor.blindT = actor.concT = 0;
      return true;
    case 'thermal':
      actor.thermalT = 12;
      return true;
    case 'lazarett':
      g.teamEffect(actor, 15, (a) => {
        a.hp = a.maxHp;
        a.armor = Math.max(a.armor, 50);
      }, 0x60e0a0);
      return true;
    case 'drone':
      g.droneScan(actor);
      return true;
  }
  return false;
}
