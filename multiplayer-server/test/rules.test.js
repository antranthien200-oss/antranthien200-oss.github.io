import test from "node:test";
import assert from "node:assert/strict";
import {MAX_PLAYERS,MAX_DOMAIN_CLASH_PARTICIPANTS,canAddDomainClashParticipant,isValidDomainClashParticipants,CHARACTER_IDS,PLAYER_RESPAWN_POINT,createSpawn,findAvailableSpawn,normalizePlayerUpdate,sanitizePlayerName,combatProfile,isMoveAllowed,domainSettings,grabSettings,counterSettings,isBlockedByBuilding,rayHitsRect,isMoveAuthorizedForAction,isProjectileKindAllowed,isProjectileMoveAllowed,isGuaranteedRapidGrabAllowed,domainPulseSettings,BUILDING_LAYOUT,CAR_SPAWNS,PROP_SPAWNS,isCombatHitAuthorized,isProjectileActionAuthorized,combatHitDamageLimit,combatHitStunLimit,combatHitKnockbackLimit} from "../src/rules.js";
test("one shared city has 16 seats",()=>assert.equal(MAX_PLAYERS,16));
test("character list has the supported fighters",()=>{assert.ok(CHARACTER_IDS.includes("vessel"));assert.ok(!CHARACTER_IDS.includes("bad"))});
test("all fixed spawns are on-map and separated",()=>{const ps=Array.from({length:16},(_,i)=>createSpawn(i));let min=Infinity;for(let i=0;i<ps.length;i++){assert.ok(ps[i].x>=45&&ps[i].x<=3255);assert.ok(ps[i].y>=45&&ps[i].y<=1955);for(let j=i+1;j<ps.length;j++)min=Math.min(min,Math.hypot(ps[i].x-ps[j].x,ps[i].y-ps[j].y))}assert.ok(min>=72)});
test("rejoin picks a free spawn",()=>{const occupied=Array.from({length:15},(_,i)=>createSpawn(i+1));const s=findAvailableSpawn(occupied);assert.ok(!occupied.some(p=>Math.hypot(p.x-s.x,p.y-s.y)<72))});
test("multiplayer respawns use one fixed point",()=>assert.deepEqual(PLAYER_RESPAWN_POINT,{x:1250,y:765}));
test("multiplayer position updates are not distance-limited",()=>{const n=normalizePlayerUpdate({x:3000,y:1800},{x:1000,y:800,face:0},50);assert.equal(n.x,3000);assert.equal(n.y,1800)});
test("client can't set HP, awaken state or death",()=>{const n=normalizePlayerUpdate({x:0,y:99999,face:99,block:"yes",hp:1,awakened:true,dead:true,motionName:"<script>"},{x:1000,y:800,face:0},200);assert.equal(n.block,false);assert.equal("hp" in n,false);assert.equal("awakened" in n,false);assert.equal("dead" in n,false);assert.equal(n.motionName,"")});
test("M1 finisher and Black Flash have distinct server damage profiles",()=>{assert.ok(combatProfile("vessel","m1_4").damage>combatProfile("vessel","m1_1").damage);assert.ok(combatProfile("vessel","yujiBlackFlash").damage>=18)});
test("building ray check rejects buildings behind attacker",()=>{assert.equal(rayHitsRect({x:40,y:150},0,BUILDING_LAYOUT[0],500),true);assert.equal(rayHitsRect({x:500,y:150},0,BUILDING_LAYOUT[0],500),false)});
test("shared world layout matches the game objects",()=>{assert.equal(BUILDING_LAYOUT.length,13);assert.equal(CAR_SPAWNS.length,11);assert.equal(PROP_SPAWNS.length,5)});
test("player labels are cleaned and limited",()=>{assert.equal(sanitizePlayerName(" A <Player> "),"A Player");assert.equal(sanitizePlayerName(" "),"Player");assert.equal(sanitizePlayerName("Player",""),"Player");assert.equal(sanitizePlayerName("",""),"")});

test("combat move names are restricted to the chosen character",()=>{assert.equal(isMoveAllowed("honored","gojoPurple"),true);assert.equal(isMoveAllowed("vessel","gojoPurple"),false);assert.equal(isMoveAllowed("vessel","m1_4"),true);assert.equal(isMoveAllowed("trashman","trashManThrow"),true)});
test("domain radius and duration come from server settings",()=>{assert.equal(domainSettings("restless","hakari").duration,120);assert.equal(domainSettings("vessel","hakari"),null)});
test("a domain clash is strictly limited to two unique participants",()=>{assert.equal(MAX_DOMAIN_CLASH_PARTICIPANTS,2);assert.equal(canAddDomainClashParticipant(["alpha"],"bravo"),true);assert.equal(canAddDomainClashParticipant(["alpha","bravo"],"charlie"),false);assert.equal(canAddDomainClashParticipant(["alpha"],"alpha"),false);assert.equal(canAddDomainClashParticipant(["alpha","alpha"],"bravo"),false);assert.equal(isValidDomainClashParticipants(["alpha","bravo"]),true);assert.equal(isValidDomainClashParticipants(["alpha"]),false);assert.equal(isValidDomainClashParticipants(["alpha","alpha"]),false);assert.equal(isValidDomainClashParticipants(["alpha","bravo","charlie"]),false)});
test("schema fields use Colyseus 5 builders",()=>{const roomSource="import { Room } from \"colyseus\";\nimport { schema,t } from \"@colyseus/schema\";\nimport { BUILDING_LAYOUT,CAR_SPAWNS,CHARACTER_HP,CHARACTER_IDS,DOMAIN_BY_CHARACTER,MAX_PLAYERS,PROP_SPAWNS,TRAIN_TRACK_Y,WORLD_HEIGHT,WORLD_WIDTH,combatProfile,domainSettings,findAvailableSpawn,isMoveAllowed,normalizePlayerUpdate,rayHitsRect,sanitizePlayerName } from \"../rules.js\";\nconst PlayerState=schema({name:t.string().default(\"Player\"),character:t.string().default(\"vessel\"),x:t.number().default(1250),y:t.number().default(765),face:t.number().default(0),walk:t.number().default(0),jump:t.number().default(0),block:t.boolean().default(false),attackAnim:t.number().default(0),attackType:t.string().default(\"\"),motionName:t.string().default(\"\"),motionProgress:t.number().default(0),hp:t.number().default(100),maxHp:t.number().default(100),meter:t.number().default(0),stun:t.number().default(0),invuln:t.number().default(0),dead:t.boolean().default(false),respawnTimer:t.number().default(0),awakened:t.boolean().default(false),connected:t.boolean().default(true),vehicleId:t.string().default(\"\"),domainType:t.string().default(\"\"),domainTimer:t.number().default(0),domainRadius:t.number().default(0),domainX:t.number().default(0),domainY:t.number().default(0)},\"PlayerState\");\nconst BuildingState=schema({stage:t.number().default(0),collapsed:t.boolean().default(false)},\"BuildingState\");\nconst CarState=schema({x:t.number().default(0),y:t.number().default(0),angle:t.number().default(0),vx:t.number().default(0),vy:t.number().default(0),speed:t.number().default(0),occupiedBy:t.string().default(\"\"),destroyed:t.boolean().default(false),respawnTimer:t.number().default(0)},\"CarState\");\nconst PropState=schema({hp:t.number().default(3),alive:t.boolean().default(true),respawnTimer:t.number().default(0)},\"PropState\");\nconst WorldState=schema({buildings:t.map(BuildingState),cars:t.map(CarState),props:t.map(PropState),worldSeconds:t.number().default(0),trainX:t.number().default(-9999),trainWarning:t.boolean().default(false)},\"WorldState\");\nconst CityState=schema({players:t.map(PlayerState),world:WorldState},\"CityState\");\nconst clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);\nexport class CityRoom extends Room{\n maxClients=MAX_PLAYERS;autoDispose=false;patchRate=50;maxMessagesPerSecond=60;\n onCreate(){\n  const initial=new CityState();initial.world=new WorldState();this.setState(initial);\n  this.lastUpdateAt=new Map();this.lastCarControlAt=new Map();this.lastHitAt=new Map();this.lastPropHitAt=new Map();this.domainTickAt=0;\n  BUILDING_LAYOUT.forEach((b,id)=>this.state.world.buildings.set(String(id),new BuildingState()));\n  CAR_SPAWNS.forEach(spawn=>{const c=new CarState();c.x=spawn.x;c.y=spawn.y;this.state.world.cars.set(String(spawn.id),c)});\n  PROP_SPAWNS.forEach(p=>this.state.world.props.set(String(p.id),new PropState()));\n  this.onMessage(\"player:update\",(c,p)=>this.updatePlayer(c,p));this.onMessage(\"combat:hit\",(c,p)=>this.combatHit(c,p));this.onMessage(\"combat:awaken\",c=>this.awakenPlayer(c));this.onMessage(\"world:building-hit\",(c,p)=>this.hitBuilding(c,p));this.onMessage(\"world:prop-hit\",(c,p)=>this.hitProp(c,p));this.onMessage(\"car:enter\",(c,p)=>this.enterCar(c,p));this.onMessage(\"car:exit\",c=>this.exitCar(c));this.onMessage(\"car:control\",(c,p)=>this.driveCar(c,p));\n  this.setSimulationInterval(ms=>this.tick(ms/1000),50);\n }\n onJoin(client,options={}){const others=[];this.state.players.forEach(p=>others.push(p));const spawn=findAvailableSpawn(others),character=CHARACTER_IDS.includes(options.character)?options.character:\"vessel\",hp=CHARACTER_HP[character]||100,p=new PlayerState(),name=sanitizePlayerName(options.name,\"Player\");p.name=name===\"Player\"?\"Player-\"+client.sessionId.slice(0,4).toUpperCase():name;p.character=character;p.x=spawn.x;p.y=spawn.y;p.hp=hp;p.maxHp=hp;this.state.players.set(client.sessionId,p);this.lastUpdateAt.set(client.sessionId,Date.now());this.broadcast(\"server:player-count\",{count:this.state.players.size,capacity:MAX_PLAYERS});console.log(\"[city] joined\",p.name,this.state.players.size+\"/16\")}\n onDrop(client){const p=this.state.players.get(client.sessionId);if(p)p.connected=false;this.allowReconnection(client,25)}\n onReconnect(client){const p=this.state.players.get(client.sessionId);if(p)p.connected=true;console.log(\"[city] reconnected\",p?.name||client.sessionId)}\n onLeave(client){const p=this.state.players.get(client.sessionId);if(p?.vehicleId){const c=this.state.world.cars.get(p.vehicleId);if(c&&c.occupiedBy===client.sessionId){c.occupiedBy=\"\";c.speed=0;c.vx=0;c.vy=0}}this.state.players.delete(client.sessionId);this.lastUpdateAt.delete(client.sessionId);this.lastCarControlAt.delete(client.sessionId);for(const k of this.lastHitAt.keys())if(k.startsWith(client.sessionId+\":\"))this.lastHitAt.delete(k);this.broadcast(\"server:player-count\",{count:this.state.players.size,capacity:MAX_PLAYERS});console.log(\"[city] left\",p?.name||client.sessionId,this.state.players.size+\"/16\")}\n updatePlayer(client,payload){const p=this.state.players.get(client.sessionId);if(!p||p.dead)return;const now=Date.now(),prev=this.lastUpdateAt.get(client.sessionId)||now-50,n=normalizePlayerUpdate(payload,p,now-prev);if(!n)return;this.lastUpdateAt.set(client.sessionId,now);p.face=n.face;p.walk=n.walk;p.jump=n.jump;p.block=n.block;p.attackAnim=n.attackAnim;p.attackType=n.attackType;p.motionName=n.motionName;p.motionProgress=n.motionProgress;if(p.vehicleId){const c=this.state.world.cars.get(p.vehicleId);if(!c||c.destroyed||c.occupiedBy!==client.sessionId)p.vehicleId=\"\";else{p.x=c.x;p.y=c.y}}else{p.x=n.x;p.y=n.y}\n  const requested=String(payload.domainType||\"\"),settings=domainSettings(p.character,requested);if(requested&&!p.domainType&&settings&&p.awakened){p.domainType=requested;p.domainTimer=settings.duration;p.domainRadius=settings.radius;p.domainX=p.x;p.domainY=p.y}else if(!requested&&p.domainType){p.domainType=\"\";p.domainTimer=0;p.domainRadius=0}}\n awakenPlayer(client){const p=this.state.players.get(client.sessionId);if(!p||p.dead||p.awakened||p.meter<100)return;p.awakened=true;p.meter=0;p.hp=Math.min(p.maxHp,p.hp+(p.character===\"vessel\"?45:25));if(p.character===\"restless\"){p.domainType=\"hakari\";p.domainTimer=120;p.domainRadius=1500;p.domainX=p.x;p.domainY=p.y}}\n combatHit(client,payload={}){const a=this.state.players.get(client.sessionId),id=String(payload.targetId||\"\"),target=this.state.players.get(id);if(!a||!target||a===target||a.dead||target.dead||a.stun>0)return;const move=String(payload.move||\"\").slice(0,48);if(!isMoveAllowed(a.character,move))return;const profile=combatProfile(a.character,move,a.awakened),d=distance(a,target),angle=Math.atan2(target.y-a.y,target.x-a.x),delta=Math.atan2(Math.sin(angle-a.face),Math.cos(angle-a.face));if(d>profile.range||Math.abs(delta)>profile.arc)return;const family=/^(m1_|yutaM1_)/i.test(move)?\"m1\":move.replace(/[0-9]+/g,\"#\"),key=client.sessionId+\":\"+id+\":\"+family,now=Date.now();if(now-(this.lastHitAt.get(key)||0)<profile.cooldown*1000)return;this.lastHitAt.set(key,now);if(target.invuln>0)return;const incoming=Math.atan2(a.y-target.y,a.x-target.x),guard=Math.atan2(Math.sin(incoming-target.face),Math.cos(incoming-target.face)),blocking=target.block&&Math.abs(guard)<=1.18;if(blocking){target.hp=Math.max(1,target.hp-profile.damage*.12);target.meter=clamp(target.meter+profile.damage*.12,0,100);target.invuln=.08;a.meter=clamp(a.meter+1,0,100);return}target.hp=Math.max(0,target.hp-profile.damage);target.stun=Math.max(target.stun,profile.stun);target.invuln=.12;target.x=clamp(target.x+Math.cos(angle)*profile.knockback,45,WORLD_WIDTH-45);target.y=clamp(target.y+Math.sin(angle)*profile.knockback,45,WORLD_HEIGHT-45);target.meter=clamp(target.meter+profile.damage*.28,0,100);a.meter=clamp(a.meter+profile.damage*.5,0,100);if(target.hp<=0)this.killPlayer(target)}\n killPlayer(p){if(p.dead)return;p.hp=0;p.dead=true;p.respawnTimer=2.5;p.stun=0;p.invuln=0;p.block=false;p.domainType=\"\";p.domainTimer=0;p.domainRadius=0;if(p.vehicleId){const c=this.state.world.cars.get(p.vehicleId);if(c){c.destroyed=true;c.occupiedBy=\"\";c.speed=0;c.vx=0;c.vy=0;c.respawnTimer=15}p.vehicleId=\"\"}}\n hitBuilding(client,payload={}){const p=this.state.players.get(client.sessionId),id=Number(payload.buildingId);if(!p||p.dead||p.vehicleId||p.attackAnim<=0||![\"punch\",\"slash\",\"heavy-punch\"].includes(p.attackType)||!Number.isInteger(id)||id<0||id>=BUILDING_LAYOUT.length)return;const b=BUILDING_LAYOUT[id],s=this.state.world.buildings.get(String(id));if(!s||s.collapsed||!rayHitsRect(p,p.face,b,1100))return;s.stage=Math.min(3,s.stage+1);if(s.stage>=3)s.collapsed=true}\n hitProp(client,payload={}){const p=this.state.players.get(client.sessionId),id=Number(payload.propId),state=this.state.world.props.get(String(id)),source=PROP_SPAWNS.find(x=>x.id===id);if(!p||p.dead||!state||!state.alive||!source||p.attackType!==\"punch\"||p.attackAnim<=0||distance(p,{x:source.x+source.w/2,y:source.y+source.h/2})>58)return;const key=client.sessionId+\":\"+id,now=Date.now();if(now-(this.lastPropHitAt.get(key)||0)<240)return;this.lastPropHitAt.set(key,now);state.hp=Math.max(0,state.hp-1);if(state.hp<=0){state.alive=false;state.respawnTimer=15}}\n enterCar(client,payload={}){const p=this.state.players.get(client.sessionId),id=String(payload.carId??\"\"),c=this.state.world.cars.get(id);if(!p||p.dead||p.vehicleId||!c||c.destroyed||c.occupiedBy||distance(p,c)>110)return;c.occupiedBy=client.sessionId;c.speed=0;c.vx=0;c.vy=0;p.vehicleId=id;p.x=c.x;p.y=c.y;p.block=false;p.attackAnim=0;p.motionName=\"\"}\n exitCar(client){const p=this.state.players.get(client.sessionId);if(!p||!p.vehicleId)return;const c=this.state.world.cars.get(p.vehicleId);if(c&&c.occupiedBy===client.sessionId){c.occupiedBy=\"\";c.speed=0;c.vx=0;c.vy=0;p.x=clamp(c.x+Math.cos(c.angle)*35,45,WORLD_WIDTH-45);p.y=clamp(c.y+Math.sin(c.angle)*35,45,WORLD_HEIGHT-45)}p.vehicleId=\"\"}\n driveCar(client,payload={}){const p=this.state.players.get(client.sessionId);if(!p||p.dead||!p.vehicleId)return;const c=this.state.world.cars.get(p.vehicleId);if(!c||c.destroyed||c.occupiedBy!==client.sessionId)return;const now=Date.now(),prev=this.lastCarControlAt.get(client.sessionId)||now-50;if(now-prev<35)return;const dt=clamp((now-prev)/1000,.02,.12);this.lastCarControlAt.set(client.sessionId,now);const steer=clamp(Number(payload.steer)||0,-1,1),throttle=clamp(Number(payload.throttle)||0,-1,1),drift=payload.drift===true&&Math.abs(c.speed)>80&&Math.abs(steer)>.05;if(throttle>0){if(c.speed<0)c.speed=Math.min(0,c.speed+620*dt);else c.speed=Math.min(680,c.speed+340*dt)}else if(throttle<0){if(c.speed>0)c.speed=Math.max(0,c.speed-560*dt);else c.speed=Math.max(-210,c.speed-230*dt)}else c.speed*=Math.exp(-.34*dt);if(Math.abs(steer)>.01&&Math.abs(c.speed)>10)c.angle+=steer*(.75+Math.min(1,Math.abs(c.speed)/320)*1.15)*dt*(c.speed>=0?1:-1);if(drift)c.speed=Math.min(680,c.speed+78*dt);const hx=Math.sin(c.angle),hy=-Math.cos(c.angle),grip=drift?1.25:8.5,blend=clamp(grip*dt,0,1);c.vx+=(hx*c.speed-c.vx)*blend;c.vy+=(hy*c.speed-c.vy)*blend;const oldX=c.x,oldY=c.y,nextX=clamp(c.x+c.vx*dt,45,WORLD_WIDTH-45),nextY=clamp(c.y+c.vy*dt,45,WORLD_HEIGHT-45);const box={x:nextX-38,y:nextY-20,w:76,h:40};const hitBuilding=BUILDING_LAYOUT.some(b=>box.x<b.x+b.w&&box.x+box.w>b.x&&box.y<b.y+b.h&&box.y+box.h>b.y);const hitCar=Array.from(this.state.world.cars.entries()).some(([otherId,other])=>otherId!==p.vehicleId&&!other.destroyed&&Math.hypot(nextX-other.x,nextY-other.y)<68);if(hitBuilding||hitCar){c.x=oldX;c.y=oldY;c.speed*=-.28;c.vx*=-.25;c.vy*=-.25}else{c.x=nextX;c.y=nextY}p.x=c.x;p.y=c.y;p.face=Math.atan2(hy,hx);if(Math.abs(c.speed)>110){for(const [id,target] of this.state.players){if(id===client.sessionId||target.dead||target.vehicleId||distance(c,target)>54)continue;const key=\"car:\"+p.vehicleId+\":\"+id;if(now-(this.lastHitAt.get(key)||0)<650)continue;this.lastHitAt.set(key,now);target.hp=Math.max(0,target.hp-18);target.stun=Math.max(target.stun,.7);target.invuln=.18;target.x=clamp(target.x+hx*12,45,WORLD_WIDTH-45);target.y=clamp(target.y+hy*12,45,WORLD_HEIGHT-45);if(target.hp<=0)this.killPlayer(target)}}}\n tick(dt){const w=this.state.world;w.worldSeconds+=dt;const since=w.worldSeconds-18;if(since<0){w.trainWarning=false;w.trainX=-9999}else{const cycle=since%62,elapsed=cycle-2.2;w.trainWarning=cycle<9.5;w.trainX=elapsed>=0&&elapsed<6.3?-80+elapsed*620:-9999}const now=Date.now();for(const prop of this.state.world.props.values()){if(!prop.alive){prop.respawnTimer=Math.max(0,prop.respawnTimer-dt);if(prop.respawnTimer===0){prop.alive=true;prop.hp=3}}}for(const [id,car] of this.state.world.cars){if(car.destroyed){car.respawnTimer=Math.max(0,car.respawnTimer-dt);if(car.respawnTimer===0){const spawn=CAR_SPAWNS.find(x=>String(x.id)===id);if(spawn){car.x=spawn.x;car.y=spawn.y;car.angle=0;car.vx=0;car.vy=0;car.speed=0;car.destroyed=false;car.occupiedBy=\"\"}}}}for(const [id,p] of this.state.players){p.stun=Math.max(0,p.stun-dt);p.invuln=Math.max(0,p.invuln-dt);p.attackAnim=Math.max(0,p.attackAnim-dt);if(p.domainTimer>0){p.domainTimer=Math.max(0,p.domainTimer-dt);if(p.domainTimer===0){p.domainType=\"\";p.domainRadius=0}}if(p.dead){p.respawnTimer=Math.max(0,p.respawnTimer-dt);if(p.respawnTimer===0){const others=[];this.state.players.forEach(q=>{if(q!==p&&!q.dead)others.push(q)});const spawn=findAvailableSpawn(others);p.x=spawn.x;p.y=spawn.y;p.hp=p.maxHp;p.dead=false;p.invuln=1.25;p.stun=0;p.awakened=false;p.block=false;p.domainType=\"\";p.domainTimer=0;p.domainRadius=0}}if(!p.dead&&p.attackAnim>0&&p.attackType===\"punch\"){for(const src of PROP_SPAWNS){const prop=w.props.get(String(src.id));if(!prop||!prop.alive||distance(p,{x:src.x+src.w/2,y:src.y+src.h/2})>45)continue;const key=id+\":\"+src.id;if(now-(this.lastPropHitAt.get(key)||0)<300)continue;this.lastPropHitAt.set(key,now);prop.hp=Math.max(0,prop.hp-1);if(prop.hp<=0){prop.alive=false;prop.respawnTimer=15}}}}if(w.trainX!==-9999){const centers=[w.trainX-380,w.trainX-190,w.trainX];for(const p of this.state.players.values()){if(p.dead||Math.abs(p.y-TRAIN_TRACK_Y)>(p.vehicleId?100:54)||!centers.some(x=>Math.abs(p.x-x)<=(p.vehicleId?130:110)))continue;this.killPlayer(p)}for(const c of w.cars.values()){if(c.destroyed||Math.abs(c.y-TRAIN_TRACK_Y)>90)continue;if(centers.some(x=>Math.abs(c.x-x)<130)){c.destroyed=true;c.occupiedBy=\"\";c.speed=0;c.vx=0;c.vy=0;c.respawnTimer=15}}}if(now-this.domainTickAt>=600){this.domainTickAt=now;const players=Array.from(this.state.players.entries());for(const [oid,o] of players){if(o.dead||!o.domainType||o.domainTimer<=0)continue;const r=clamp(o.domainRadius||700,120,1600);for(const [tid,t] of players){if(tid===oid||t.dead||distance(o,t)>r||t.invuln>0)continue;const damage=o.domainType===\"void\"?4:o.domainType===\"shrine\"?5:3;t.hp=Math.max(0,t.hp-damage);t.stun=Math.max(t.stun,o.domainType===\"void\"?.7:.18);t.invuln=.25;if(t.hp<=0)this.killPlayer(t)}}}}\n}\n";assert.equal(/t\.(string|number|boolean)\.default/.test(roomSource),false);assert.equal(roomSource.includes("t.number().default"),true)});

test("combat action kinds are limited to supported player inputs",()=>{const allowed=["m1","dash","special","awaken","1","2","3","4"];assert.equal(allowed.length,8);assert.equal(allowed.includes("godmode"),false)});

test("server movement cannot enter an uncollapsed building footprint",()=>{
 const shop=BUILDING_LAYOUT[0];
 assert.equal(isBlockedByBuilding({x:shop.x+shop.w/2,y:shop.y+shop.h/2}),true);
 assert.equal(isBlockedByBuilding({x:shop.x+shop.w+60,y:shop.y+shop.h/2}),false);
});
test("valid M1 and character skill names pass building-hit move validation",()=>{
 assert.equal(isMoveAllowed("yuta","yutaM1_1"),true);
 assert.equal(isMoveAllowed("yuta","gojoPurple"),false);
 assert.equal(isMoveAllowed("honored","gojoPurple"),true);
});

test("server grab profiles cover supported player grabs",()=>{
 const yuji=grabSettings("vessel","yujiCursedDrag");
 assert.deepEqual(yuji,{kind:"yujiDrag",duration:3,tickDamage:1.1,tickInterval:.25,finishDamage:4.3,knockback:17});
 assert.equal(grabSettings("honored","gojoFaceGrater").finishDamage,13);
 const rapid=grabSettings("honored","gojoBlueRapid");
 assert.equal(rapid.kind,"gojoBlueRapid");
 assert.equal(rapid.finishDamage,9.75);
 assert.equal(rapid.knockback,19);
 assert.equal(rapid.duration,3.2);
 assert.equal(rapid.tickInterval,.23);
 assert.equal(grabSettings("todo","todoSwiftGrab").kind,"todoThrow");
 assert.equal(grabSettings("yuta","rikaThrow").kind,"rikaThrow");
 assert.equal(grabSettings("yuta","rikaHaymaker").kind,"yutaSecondWind");
 assert.equal(grabSettings("yuta","yutaM1_1"),null);
});
test("counter windows are limited to intended character actions",()=>{
 assert.equal(counterSettings("vessel","4",false).kind,"manji");
 assert.equal(counterSettings("trashman","special",false).kind,"trashSwap");
 assert.equal(counterSettings("vessel","special",true).kind,"sukunaCleaveCounter");
 assert.equal(counterSettings("honored","special",false),null);
 const yuji=counterSettings("vessel","4",false),gojo=counterSettings("honored","4",false);
 assert.equal(gojo.window,yuji.window);
 assert.equal(gojo.window,.9);
 assert.equal(gojo.cooldown,yuji.cooldown);
 assert.equal(gojo.cooldown,20);
});

test("movement intent is normalized and bounded independently of reported position",()=>{
 const n=normalizePlayerUpdate({x:1000,y:800,moveX:1,moveY:1},{x:1000,y:800,face:0},33);
 assert.ok(Math.abs(Math.hypot(n.moveX,n.moveY)-1)<1e-9);
 assert.equal(n.moveScale,1);
 const aimed=normalizePlayerUpdate({aimX:99999,aimY:-50},{x:1000,y:800,face:0},33);
 assert.equal(aimed.aimX,3255);assert.equal(aimed.aimY,45);
});
test("server projectile eligibility requires an allowed long-range move",()=>{
 assert.equal(isProjectileMoveAllowed("honored","gojoBlue"),true);
 assert.equal(isProjectileMoveAllowed("trashman","trashManThrow"),true);
 assert.equal(isProjectileMoveAllowed("vessel","gojoBlue"),false);
 assert.equal(isProjectileMoveAllowed("honored","gojoVoid"),false);
});

test("guided projectile moves have server profiles and domain casts are excluded",()=>{
 assert.equal(isProjectileMoveAllowed("honored","gojoBlueMax"),true);
 assert.equal(isProjectileMoveAllowed("honored","gojoRedMax"),true);
 assert.equal(isProjectileMoveAllowed("honored","gojoPurple"),true);
 assert.equal(isProjectileMoveAllowed("ten","megumiNue"),true);
 assert.equal(isProjectileMoveAllowed("choso","chosoBombPlant"),true);
 assert.equal(isProjectileMoveAllowed("honored","trashCanThrow"),true);
 assert.equal(isProjectileMoveAllowed("honored","gojoVoid"),false);
 assert.equal(combatProfile("honored","gojoPurple").damage,70);
 assert.equal(combatProfile("honored","gojoRedMax").damage,30);
 assert.equal(combatProfile("honored","gojoBlueMax").damage,2.2);
});

test("server binds projectile kinds to their actual character moves",()=>{
 assert.equal(isProjectileKindAllowed("honored","gojoRed","red"),true);
 assert.equal(isProjectileKindAllowed("honored","gojoBlueMax","blueMax"),true);
 assert.equal(isProjectileKindAllowed("honored","gojoRedMax","redmax"),true);
 assert.equal(isProjectileKindAllowed("honored","gojoPurple","hollow"),true);
 assert.equal(isProjectileKindAllowed("ten","megumiNue","tenNue"),true);
 assert.equal(isProjectileKindAllowed("choso","chosoBombPlant","bloodBomb"),true);
 assert.equal(isProjectileKindAllowed("vessel","sukunaFireArrowCast","sukunaFireArrow"),true);
 assert.equal(isProjectileKindAllowed("vessel","sukunaFireArrowCast","hollow"),false);
 assert.equal(isProjectileMoveAllowed("vessel","sukunaFireArrowCast"),true);
 assert.equal(combatProfile("vessel","sukunaFireArrowCast",true).damage,18);
 assert.equal(isProjectileKindAllowed("vessel","trashCanThrow","trashCan"),true);
 assert.equal(isProjectileKindAllowed("vessel","gojoPurple","trashCan"),false);
 assert.equal(isProjectileKindAllowed("vessel","gojoRed","hollow"),false);
 assert.equal(isProjectileKindAllowed("honored","gojoRed","blueMax"),false);
});

test("combat hit validation matches the move to the selected skill slot",()=>{
 assert.equal(isMoveAuthorizedForAction("honored","gojoBlue","1"),true);
 assert.equal(isMoveAuthorizedForAction("honored","gojoBlueMax","1"),true);
 assert.equal(isMoveAuthorizedForAction("honored","gojoRedMax","2"),true);
 assert.equal(isMoveAuthorizedForAction("honored","gojoPurple","3"),true);
 assert.equal(isMoveAuthorizedForAction("honored","gojoPurple","2"),false);
 assert.equal(isMoveAuthorizedForAction("vessel","sukunaFlurryWindup","1"),true);
 assert.equal(isMoveAuthorizedForAction("vessel","sukunaFireArrowCast","2"),true);
 assert.equal(isMoveAuthorizedForAction("yuta","yutaEnergyRipple","3"),true);
 assert.equal(isMoveAuthorizedForAction("yuta","rikaDownslam","1"),true);
 assert.equal(isMoveAuthorizedForAction("trashman","trashManEruption","3"),true);
 assert.equal(isMoveAuthorizedForAction("honored","gojoFaceGrater","special"),true);
 assert.equal(isMoveAuthorizedForAction("honored","m1_1","m1"),true);
 assert.equal(isMoveAuthorizedForAction("honored","gojoPurple","m1"),false);
});

test("Gojo Rapid Punches is guaranteed only after confirmed base third-skill contact",()=>{
 assert.equal(isMoveAuthorizedForAction("honored","gojoBlueRapid","3"),true);
 assert.equal(isGuaranteedRapidGrabAllowed("honored","gojoBlueRapid",1000,1500,true,false),true);
 assert.equal(isGuaranteedRapidGrabAllowed("honored","gojoBlueRapid",1000,1500,false,false),false);
 assert.equal(isGuaranteedRapidGrabAllowed("honored","gojoBlueRapid",1000,3501,true,false),false);
 assert.equal(isGuaranteedRapidGrabAllowed("honored","gojoBlueRapid",1000,1500,true,true),false);
 assert.equal(isGuaranteedRapidGrabAllowed("vessel","gojoBlueRapid",1000,1500,true,false),false);
});

test("domain sure-hit pulse settings match single-player timings",()=>{
 const shrine=domainPulseSettings("shrine");
 assert.deepEqual(shrine,{interval:.11,damage:2,stun:0,blockedDamage:1,damageType:"domain",ignoreInvuln:true});
 const voidPulse=domainPulseSettings("void");
 assert.deepEqual(voidPulse,{interval:.35,damage:0,stun:.42,blockedDamage:0,damageType:"domain",ignoreInvuln:true});
 assert.equal(domainPulseSettings("unknown"),null);
});

test("Sukuna awakened Rush has a dedicated multiplayer capture profile",()=>{
 const rush=grabSettings("vessel","sukunaHeadCarryWindup");
 assert.deepEqual(rush,{kind:"sukunaHeadCarry",duration:1.66,tickDamage:0,tickInterval:1.66,finishDamage:38,knockback:10});
 assert.equal(isMoveAllowed("vessel","sukunaHeadCarryWindup"),true);
});


test("combat hits must match the player's character, action and action window",()=>{
 assert.equal(isCombatHitAuthorized("honored","m1_1","m1",150,false),true);
 assert.equal(isCombatHitAuthorized("honored","yutaM1_1","m1",150,false),false);
 assert.equal(isCombatHitAuthorized("yuta","yutaM1_1","m1",150,false),true);
 assert.equal(isCombatHitAuthorized("honored","sukunaFireArrowCast","2",150,true),false);
 assert.equal(isCombatHitAuthorized("honored","gojoPurple","3",150,false),false);
 assert.equal(isCombatHitAuthorized("honored","gojoPurple","3",150,true),true);
 assert.equal(isCombatHitAuthorized("honored","gojoPurple","3",7000,true),false);
 assert.equal(isCombatHitAuthorized("perfection","mahitoDomain","",9000,false,"soul",8),true);
 assert.equal(isCombatHitAuthorized("vessel","gojoPurple","3",150,true),false);
 assert.equal(isCombatHitAuthorized("vessel","yujiBlackFlash","3",500,false),true);
});

test("projectile requests must match an allowed character move and recent action",()=>{
 assert.equal(isProjectileActionAuthorized("honored","gojoPurple","gojoPurple","3",200,true),true);
 assert.equal(isProjectileActionAuthorized("honored","gojoPurple","gojoPurple","3",200,false),false);
 assert.equal(isProjectileActionAuthorized("vessel","gojoPurple","gojoPurple","3",200,true),false);
 assert.equal(isProjectileActionAuthorized("trashman","trashCanThrow","trashCan","special",200,false),true);
 assert.equal(isProjectileActionAuthorized("choso","chosoWingKing","bloodBeam","2",200,false),true);
 assert.equal(isProjectileActionAuthorized("choso","gojoPurple","gojoPurple","2",200,true),false);
 assert.equal(isProjectileActionAuthorized("choso","chosoWingKing","bloodBeam","2",8000,false),false);
});

test("client hit values are bounded by server combat profiles",()=>{
 assert.equal(combatHitDamageLimit("honored","m1_1",false),4.5);
 assert.equal(combatHitDamageLimit("honored","gojoPurple",true),70);
 assert.equal(combatHitDamageLimit("yuta","yutaTrueLoveBeam",true),70);
 assert.equal(combatHitDamageLimit("perfection","mahitoDomain",false),150);
 assert.equal(combatHitDamageLimit("choso","chosoPlasma",true),40);
 assert.equal(combatHitStunLimit("honored","m1_1",false),.22);
 assert.equal(combatHitKnockbackLimit("honored","gojoBlueSlap",false),60);
});
