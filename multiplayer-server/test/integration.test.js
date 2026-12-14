import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("Colyseus CityRoom module loads", async () => {
  const room = await import("../src/rooms/CityRoom.js");
  assert.equal(typeof room.CityRoom, "function");
});

test("CityRoom reserves a dropped player's seat and restores the player on reconnect", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const player = { connected: true, name: "TestPlayer", block: true, moveX: 1, moveY: -1 };
  room.state = { players: new Map([["session-1", player]]) };
  room.lastActivityAt = new Map();
  room.lastUpdateAt = new Map();
  let allowedSession = "";
  let allowedSeconds = 0;
  room.allowReconnection = (client, seconds) => {
    allowedSession = client.sessionId;
    allowedSeconds = seconds;
  };
  const client = { sessionId: "session-1" };

  room.onDrop(client, 1006);
  assert.equal(player.connected, false);
  assert.equal(player.block, false);
  assert.equal(player.moveX, 0);
  assert.equal(player.moveY, 0);
  assert.equal(allowedSession, "session-1");
  assert.equal(allowedSeconds, 25);

  room.onReconnect(client);
  assert.equal(player.connected, true);
  assert.ok(room.lastActivityAt.get("session-1") > 0);
  assert.ok(room.lastUpdateAt.get("session-1") > 0);
});

test("the main game can resume a page-reloaded session using the saved reconnection token", () => {
  const html = readFileSync(new URL("../../jjs-2d/index.html", import.meta.url), "utf8");
  assert.match(html, /function saveOnlineReconnectToken\(room\)/);
  assert.match(html, /sessionStorage\.setItem\('ballsShenaniganReconnect',token\)/);
  assert.match(html, /client\.reconnect\(savedReconnectToken\)/);
  assert.match(html, /room\.onReconnect\(\(\)=>\{[\s\S]*?saveOnlineReconnectToken\(room\)/);
  assert.match(html, /addEventListener\('pagehide',\(\)=>\{[\s\S]*?saveOnlineReconnectToken\(onlineRoom\)/);
  assert.doesNotMatch(html, /addEventListener\('pagehide',\(\)=>\{if\(onlineMode\)leaveOnlineServer\(\)\}\)/);
});


test("CityRoom rejects forged moves and caps accepted M1 damage at the server profile", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const now = Date.now();
  const attacker = {
    character: "honored", dead: false, stun: 0, activeGrabTarget: "",
    skillLockUntil: 0, awakened: false, lastActionKind: "m1", lastActionAt: now,
    gojoRapidAt: 0, face: 0, x: 100, y: 100, meter: 0, jackpot: false,
    vehicleId: "", domainType: "", domainTimer: 0
  };
  const target = {
    character: "vessel", dead: false, hp: 150, maxHp: 150, stun: 0,
    invuln: 0, block: false, face: 0, meter: 0, hpRegenWait: 0,
    tenDogActive: false, tenGardenTimer: 0, sukunaFireCast: 0,
    vehicleId: "", jackpot: false, awakened: false, x: 150, y: 100,
    vx: 0, vy: 0
  };
  room.state = { players: new Map([["attacker", attacker], ["target", target]]) };
  room.lastHitAt = new Map();
  room.hakariDoorTraps = new Map();
  room.resolveCounter = () => false;
  room.consumeJackpotFuel = () => false;
  room.breakHakariDoorTrap = () => false;
  room.killPlayer = () => {};

  room.combatHit({ sessionId: "attacker" }, {
    targetId: "target", move: "sukunaFireArrowCast", amount: 250,
    stun: 8, unblockable: true, ignoreInvuln: true
  });
  assert.equal(target.hp, 150, "a Gojo player cannot submit a Sukuna move");

  room.combatHit({ sessionId: "attacker" }, {
    targetId: "target", move: "m1_1", amount: 999999,
    stun: 8, kx: 999, ky: 999, unblockable: true, ignoreInvuln: true
  });
  assert.equal(target.hp, 145.5, "M1 damage is capped at the server profile");
  assert.equal(target.stun, .22, "M1 stun is capped at the server profile");
  assert.ok(Math.hypot(target.vx, target.vy) <= 1.4 + 1e-9, "M1 knockback is capped");
});

test("CityRoom rejects cross-character projectiles and applies server projectile tuning", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const owner = {
    character: "choso", dead: false, stun: 0, vehicleId: "",
    awakened: false, lastActionKind: "2", lastActionAt: Date.now(),
    domainType: "", domainTimer: 0, x: 500, y: 350, aimX: 900, aimY: 350
  };
  room.state = { players: new Map([["owner", owner]]) };
  room.projectiles = new Map();
  room.lastProjectileAt = new Map();
  room.broadcast = () => {};
  const sent = [];
  const client = { sessionId: "owner", send: (type, data) => sent.push({ type, data }) };

  room.spawnProjectile(client, {
    id: "forged", move: "gojoPurple", kind: "gojoPurple",
    x: 500, y: 350, vx: 20, vy: 0, damage: 999999
  });
  assert.equal(room.projectiles.size, 0, "Choso cannot spawn Gojo Purple");
  assert.ok(sent.some(message => message.type === "combat:projectile-reject"));

  room.spawnProjectile(client, {
    id: "wing-king", move: "chosoWingKing", kind: "bloodBeam",
    x: 532, y: 350, vx: 20, vy: 0, damage: 999999,
    hitStun: 8, knockbackScale: 5, unblockable: true,
    ignoreInvuln: true, damageType: "explosion"
  });
  const shot = room.projectiles.get("owner:wing-king");
  assert.ok(shot, "Choso Wing King beam should remain supported");
  assert.equal(shot.damage, 17, "projectile damage comes from its server profile");
  assert.equal(shot.hitStun, .38, "projectile stun comes from server tuning");
  assert.equal(shot.unblockable, false);
  assert.equal(shot.ignoreInvuln, false);
  assert.equal(shot.damageType, "bullet");
});

test("Purple MAX knockouts require a recent server-confirmed Blue/Red clash", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const red = { character: "honored", dead: false, kills: 0 };
  const blue = { character: "honored", dead: false };
  const victim = { character: "vessel", dead: false };
  room.state = { players: new Map([["red", red], ["blue", blue], ["victim", victim]]) };
  room.killPlayer = (target, killer) => { target.dead = true; killer.kills++; };
  room.lastPurpleMaxClash = null;

  assert.equal(room.purpleMaxKnockout({ sessionId: "red" }, { targetId: "victim" }), false);
  assert.equal(victim.dead, false, "no confirmed clash means no knockout");

  room.lastPurpleMaxClash = {
    redOwnerId: "red", blueOwnerId: "blue", expiresAt: Date.now() + 1000
  };
  assert.equal(room.purpleMaxKnockout({ sessionId: "blue" }, { targetId: "victim" }), false);
  assert.equal(room.purpleMaxKnockout({ sessionId: "red" }, { targetId: "victim" }), true);
  assert.equal(victim.dead, true);
  assert.equal(red.kills, 1);
});

test("the main game sends the dedicated validated Purple MAX knockout request", () => {
  const html = readFileSync(new URL("../../jjs-2d/index.html", import.meta.url), "utf8");
  assert.match(html, /combat:purple-max-knockout/);
  assert.doesNotMatch(html, /amount:999999/);
});


test("network pings include live server load diagnostics", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const originalMetrics = CityRoom.performanceMetrics;
  CityRoom.performanceMetrics = {
    tickMsAverage: 4.5, tickMsMax: 18, tickOverruns: 2, tickErrors: 1
  };
  room.state = { players: new Map([["one", {}], ["two", {}]]) };
  room.projectiles = new Map([["p1", {}], ["p2", {}]]);
  room.fireZones = new Map([["zone", {}]]);
  room.eventLoopDelay = { mean: 3e6, percentile: () => 8e6 };
  let response = null;
  try {
    room.networkPing({ send: (type, data) => { response = { type, data }; } }, { sentAt: 123 });
  } finally {
    CityRoom.performanceMetrics = originalMetrics;
  }
  assert.equal(response.type, "network:pong");
  assert.equal(response.data.sentAt, 123);
  assert.equal(response.data.players, 2);
  assert.equal(response.data.projectiles, 2);
  assert.equal(response.data.fireZones, 1);
  assert.equal(response.data.tickAverageMs, 4.5);
  assert.equal(response.data.tickMaxMs, 18);
  assert.equal(response.data.tickOverruns, 2);
  assert.equal(response.data.tickErrors, 1);
  assert.equal(response.data.eventLoopMeanMs, 3);
  assert.equal(response.data.eventLoopP99Ms, 8);
  assert.ok(response.data.heapUsedMB > 0);
});

test("projectile state replication is throttled and sends only changing fields", () => {
  const source = readFileSync(new URL("../src/rooms/CityRoom.js", import.meta.url), "utf8");
  assert.match(source, /PROJECTILE_STATE_BROADCAST_INTERVAL_MS=100/);
  assert.match(source, /now-this\.projectileBatchAt>=PROJECTILE_STATE_BROADCAST_INTERVAL_MS/);
  assert.match(source, /travelled:p\.travelled,phase:p\.phase,phaseRemaining:p\.phaseRemaining,phaseDuration:p\.phaseDuration,serverTime:now/);
  assert.doesNotMatch(source, /travelled:p\.travelled,maxDistance:p\.maxDistance,kind:p\.kind,phase:p\.phase,phaseRemaining:p\.phaseRemaining,phaseDuration:p\.phaseDuration,golden:p\.golden/);
});

test("projectile state clients predict short movement between server snapshots", () => {
  const html = readFileSync(new URL("../../jjs-2d/index.html", import.meta.url), "utf8");
  assert.match(html, /p\.networkStateReceivedAt=performance\.now\(\)/);
  assert.match(html, /predictedX=p\.networkX\+\(Number\(p\.networkVx\)\|\|0\)\*60\*sampleAge/);
  assert.match(html, /predictedY=p\.networkY\+\(Number\(p\.networkVy\)\|\|0\)\*60\*sampleAge/);
  assert.match(html, /label\.title='RTT '/);
});

test("all main-game and Vessel-preview inline scripts parse before deployment", () => {
  const gameFiles = [
    "../../jjs-2d/index.html",
    "../../jjs-2d/vessel-m1-preview.html"
  ];
  for (const file of gameFiles) {
    const html = readFileSync(new URL(file, import.meta.url), "utf8");
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
      .map(match => match[1])
      .filter(source => source.trim().length > 0);
    assert.ok(scripts.length >= 1, file + " should contain an inline script");
    for (const [index, source] of scripts.entries()) {
      assert.doesNotThrow(
        () => new vm.Script(source, { filename: file + ":inline-" + index + ".js" }),
        file + " inline script " + index + " should parse"
      );
    }
  }
});

test("Gojo Blue MAX uses a 1-second explosion phase after its active phase", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const owner = {
    character: "honored", awakened: true, dead: false, stun: 0,
    vehicleId: "", lastActionKind: "1", lastActionAt: Date.now(),
    x: 500, y: 350, aimX: 700, aimY: 350
  };
  room.state = { players: new Map([["gojo", owner]]) };
  room.projectiles = new Map();
  room.lastProjectileAt = new Map();
  room.broadcast = () => {};
  room.spawnProjectile(
    { sessionId: "gojo", send: () => {} },
    {
      id: "blue-max-test", move: "gojoBlueMax", kind: "blueMax",
      x: 500, y: 350, vx: 0, vy: 0, life: 6.25,
      damage: 2.2, pullRadius: 420, pullForce: 0.06, damageRadius: 165
    }
  );

  const projectile = room.projectiles.get("gojo:blue-max-test");
  assert.ok(projectile, "server should accept the awakened Gojo Blue MAX projectile");
  assert.equal(projectile.phaseRemaining, 0.5);
  assert.equal(projectile.phaseDuration, 0.5);
  assert.equal(projectile.activeDuration, 3);
  assert.equal(projectile.collapseDuration, 1);
  assert.equal(
    projectile.phaseRemaining + projectile.activeDuration + projectile.collapseDuration,
    4.5,
    "formation + active + explosion should total 4.5 seconds"
  );
  assert.equal(projectile.pullRadius, 420);
  assert.equal(projectile.damageRadius, 165);
});

test("Blue MAX animation skips orb regeneration and uses smooth suction in both clients", () => {
  for (const file of ["../../jjs-2d/index.html", "../../jjs-2d/vessel-m1-preview.html"]) {
    const html = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(html, /frameIndex=21\+Math\.min\(12,Math\.floor\(progress\*13\)\)/);
    assert.match(html, /p\.networkPhaseRemaining=Math\.max\(0,p\.networkPhaseRemaining-dt\)/);
    assert.match(html, /frameIndex=Math\.min\(19,Math\.floor\(progress\*20\)\)/);
    assert.match(html, /dy=p\.y\+23-target\.y/);
    assert.match(html, /predictedX=p\.networkX\+\(Number\(p\.networkVx\)\|\|0\)\*60\*sampleAge/);
    assert.match(html, /predictedY=p\.networkY\+\(Number\(p\.networkVy\)\|\|0\)\*60\*sampleAge/);
    assert.match(html, /function recordGojoBlueMaxTrail\(p\)/);
    assert.match(html, /ctx\.fillStyle='#ffffff'/);
    assert.match(html, /pullSpeed=190\+\(\(pullRadius-gap\)\/pullRadius\)\*260/);
    assert.doesNotMatch(html, /captureRadius=46/);
   assert.match(html, /function detonateBlueMax\(p\)/);
   assert.match(html, /phaseRemaining:\.5,phaseDuration:\.5,\s*activeDuration:3,collapseDuration:1/);
   assert.match(html, /collapseDuration:1[,}]/);
   assert.match(html, /target\.vx=nx\*push;target\.vy=ny\*push/);
    assert.doesNotMatch(html, /frameIndex=21\+Math\.min\(13,Math\.floor\(progress\*14\)\)/);
    assert.doesNotMatch(html, /target\.vx=clamp\(\(Number\(target\.vx\)\|\|0\)\+dx\*inv\*pull,-32,32\)/);
  }
});

test("Blue MAX explosion releases its captured victim and launches them away from the orb", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const owner = {
    character: "honored", awakened: true, dead: false, stun: 0,
    vehicleId: "", lastActionKind: "1", lastActionAt: Date.now(),
    x: 500, y: 350, aimX: 500, aimY: 350, face: 0,
    hp: 100, meter: 0, jackpot: false
  };
  const victim = {
    character: "vessel", dead: false, vehicleId: "", x: 560, y: 350,
    vx: 0, vy: 0, hp: 100, maxHp: 100, stun: 0, invuln: 0,
    block: false, awakened: false, meter: 0, jackpot: false,
    blueMaxSuckedBy: "gojo"
  };
  room.state = { players: new Map([["gojo", owner], ["victim", victim]]) };
  room.projectiles = new Map();
  room.lastProjectileAt = new Map();
  room.hakariDoorTraps = new Map();
  room.projectileSequence = 0;
  room.broadcast = () => {};
  room.spawnProjectile(
    { sessionId: "gojo", send: () => {} },
    {
      id: "blue-max-blast-test", move: "gojoBlueMax", kind: "blueMax",
      x: 500, y: 350, vx: 0, vy: 0, life: 6,
      damage: 2.2, pullRadius: 420, pullForce: 0.06, damageRadius: 165
    }
  );

  const projectile = room.projectiles.get("gojo:blue-max-blast-test");
  assert.ok(projectile);
  projectile.phase = "active";
  projectile.phaseRemaining = 0.01;
  projectile.phaseDuration = 3;
  const originalX = victim.x;

  room.tickProjectiles(0.02, Date.now() + 500);

  assert.equal(projectile.phase, "collapse");
  assert.equal(projectile.phaseRemaining, 1);
  assert.equal(victim.blueMaxSuckedBy, "");
  assert.ok(victim.hp < 100, "the explosion should damage the victim");
  assert.ok(victim.vx > 0, "the explosion should apply outward velocity");
  assert.ok(victim.x > originalX, "the explosion should physically displace the victim");
});

test("multiplayer Blue MAX uses a server-owned soft capture and releases it for the explosion", () => {
  const source = readFileSync(new URL("../src/rooms/CityRoom.js", import.meta.url), "utf8");
  assert.ok(source.includes('blueMaxSuckedBy:t.string().default("")'));
  assert.match(source, /targetCenterY=orb\.y\+23/);
  assert.match(source, /followAimX:kind==="blueMax"/);
  assert.match(source, /aimBlend=1-Math\.exp\(-dt\*3\.4\)/);
  assert.match(source, /pullSpeed=190\+clamp\(\(pullRadius-gap\)\/pullRadius,0,1\)\*260/);
  assert.match(source, /candidate\.blueMaxSuckedBy=p\.ownerId/);
  assert.match(source, /candidate\.blueMaxSuckedBy="";candidate\.vx=0;candidate\.vy=0/);
  assert.doesNotMatch(source, /candidate\.vx\+=dx\*inv\*pull/);
});

test("Yuta domain selects a real online opponent instead of the offline placeholder",()=>{
  for (const file of ["../../jjs-2d/index.html", "../../jjs-2d/vessel-m1-preview.html"]) {
    const html = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(html, /function tenTargets\(f\)\{if\(onlineMode&&f===player\)return \[\.\.\.onlineRemotePlayers\.values\(\),trainingDummy\]/);
    assert.match(html, /if\(f\.domainType==='yuta'\)\{const opponent=tenTargets\(f\)\[0\]/);
    assert.match(html, /function updateYutaDomainArsenal\(f,dt\)\{\s*const opponent=tenTargets\(f\)\[0\]/);
  }
});

test("Hakari reserve ball has an expanded contact hitbox and explodes on contact or expiry", () => {
  for (const file of ["../../jjs-2d/index.html", "../../jjs-2d/vessel-m1-preview.html"]) {
    const html = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(html, /r:7\.33,hitRadius:64,life:3\.8,maxDistance:520/);
    assert.match(html, /damage:9\.5,blastRadius:170/);
    assert.match(html, /p\.hakariWhiteOrb&&p\.kind==='ball'/);
    assert.match(html, /function detonateHakariWhiteOrb\(/);
    assert.match(html, /p\.travelled>\=\(p\.maxDistance\|\|520\)\|\|p\.life<=0\|\|outside/);
    assert.match(html, /function spawnHakariBallExplosionFx\(/);
    assert.doesNotMatch(html, /spawnHakariOrbImpactFx/);
  }

  const server = readFileSync(new URL("../src/rooms/CityRoom.js", import.meta.url), "utf8");
  assert.match(server, /const explodeHakariBall=\(p,x=p\.x,y=p\.y\)=>/);
  assert.match(server, /move==="hakariBall"\?170:0/);
  assert.match(server, /if\(p\.move==="hakariBall"\)\{\s*explodeHakariBall\(p,p\.x,p\.y\)/);
  assert.match(server, /else if\(p\.move==="hakariBall"\)\{p\.x=clamp\(p\.x,25,WORLD_WIDTH-25\)/);
});

test("Hakari shutter doors auto-acquire the nearest opponent in range without an aim-cone restriction", () => {
  const gameFiles = [
    "../../jjs-2d/index.html",
    "../../jjs-2d/vessel-m1-preview.html"
  ];
  for (const file of gameFiles) {
    const html = readFileSync(new URL(file, import.meta.url), "utf8");
    const start = html.indexOf("function findHakariDoorSightTarget(");
    assert.notEqual(start, -1, file + " should define the Hakari door target picker");
    const end = html.indexOf("\n}", start);
    assert.notEqual(end, -1, file + " should close the Hakari door target picker");
    const picker = html.slice(start, end + 2);
    assert.match(picker, /distance>225/);
    assert.doesNotMatch(picker, /delta|aimedAngle/);
    assert.match(picker, /candidate\.vehicle/);
  }

  const server = readFileSync(new URL("../src/rooms/CityRoom.js", import.meta.url), "utf8");
  const actionStart = server.indexOf("const hakariDoorAction=");
  const actionEnd = server.indexOf("if(gojoFlashStepAction)", actionStart);
  assert.notEqual(actionStart, -1);
  assert.notEqual(actionEnd, -1);
  const doorAction = server.slice(actionStart, actionEnd);
  assert.match(doorAction, /other\.vehicleId/);
  assert.match(doorAction, /distance>225\|\|distance>=nearestDistance/);
  assert.doesNotMatch(doorAction, /delta>\.95/);
  assert.match(server, /tickHakariDoorClosures\(now=Date\.now\(\)\)/);
});

test("a new domain clashes with an older already-open domain anywhere in the arena", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const now = Date.now();
  const owner = {
    x: 2500, y: 1800, dead: false, domainType: "shrine",
    domainTimer: 9, domainWindup: 0, domainCastAt: now - 12000,
    domainRadius: 100, domainClashId: ""
  };
  const challenger = {
    x: 100, y: 100, dead: false, domainType: "void",
    domainTimer: 0, domainWindup: 1.1, domainCastAt: now,
    domainRadius: 100, domainClashId: ""
  };
  room.state = { players: new Map([["owner", owner], ["challenger", challenger]]) };
  room.domainClashes = new Map();
  const messages = [];
  room.broadcast = (type, payload) => messages.push({ type, payload });

  assert.equal(room.tryStartDomainClash("challenger", challenger, now), true);
  assert.equal(room.domainClashes.size, 1);
  assert.equal(owner.domainClashId, challenger.domainClashId);
  assert.equal(owner.domainTimer, 0);
  assert.equal(challenger.domainWindup, 0);
  assert.ok(messages.some(message =>
    message.type === "domain:clash:start" &&
    message.payload.participants.includes("owner") &&
    message.payload.participants.includes("challenger")
  ));
});

test("a domain clash never accepts a third participant", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const now = Date.now();
  const makePlayer = (domainType, domainClashId = "") => ({
    x: 200, y: 200, dead: false, domainType,
    domainTimer: 0, domainWindup: 1, domainCastAt: now,
    domainRadius: 500, domainClashId
  });
  const first = makePlayer("shrine", "existing-clash");
  const second = makePlayer("void", "existing-clash");
  const challenger = makePlayer("hakari");
  room.state = { players: new Map([
    ["first", first], ["second", second], ["challenger", challenger]
  ]) };
  room.domainClashes = new Map([["existing-clash", {
    id: "existing-clash",
    participants: ["first", "second"],
    scores: new Map([["first", 0], ["second", 0]]),
    time: 15, maxTime: 15, lastHitAt: new Map(), lastBroadcast: now
  }]]);
  const messages = [];
  room.broadcast = (type, payload) => messages.push({ type, payload });

  assert.equal(room.tryStartDomainClash("challenger", challenger, now), false);
  assert.deepEqual(room.domainClashes.get("existing-clash").participants, ["first", "second"]);
  assert.equal(challenger.domainClashId, "");
  assert.equal(messages.some(message => message.type === "domain:clash:start"), false);
});

test("domains that are neither open nor being cast recently do not start a clash", async () => {
  const { CityRoom } = await import("../src/rooms/CityRoom.js");
  const room = new CityRoom();
  const now = Date.now();
  const owner = {
    x: 200, y: 200, dead: false, domainType: "shrine",
    domainTimer: 0, domainWindup: 0, domainCastAt: now - 15000,
    domainRadius: 500, domainClashId: ""
  };
  const challenger = {
    x: 210, y: 210, dead: false, domainType: "void",
    domainTimer: 0, domainWindup: 1, domainCastAt: now,
    domainRadius: 500, domainClashId: ""
  };
  room.state = { players: new Map([["owner", owner], ["challenger", challenger]]) };
  room.domainClashes = new Map();
  room.broadcast = () => {};

  assert.equal(room.tryStartDomainClash("challenger", challenger, now), false);
  assert.equal(room.domainClashes.size, 0);
});
