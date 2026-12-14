import { Room } from "colyseus";
import { schema,t } from "@colyseus/schema";
import { monitorEventLoopDelay,performance } from "node:perf_hooks";
import { BUILDING_LAYOUT,CAR_SPAWNS,CHARACTER_HP,CHARACTER_IDS,DOMAIN_BY_CHARACTER,MAX_PLAYERS,PLAYER_RESPAWN_POINT,PROP_SPAWNS,TRAIN_TRACK_Y,WORLD_HEIGHT,WORLD_WIDTH,canAddDomainClashParticipant,combatHitDamageLimit,combatHitKnockbackLimit,combatHitStunLimit,combatProfile,counterSettings,domainPulseSettings,domainSettings,findAvailableSpawn,grabSettings,isBlockedByBuilding,isCombatHitAuthorized,isGuaranteedRapidGrabAllowed,isProjectileActionAuthorized,normalizePlayerUpdate,rayHitsRect,sanitizePlayerName,isValidDomainClashParticipants } from "../rules.js";
const AWAKEN_METER_GAIN_SCALE=2/3;
const PlayerCombatState=schema({lastKillAt:t.number().default(0),lastActionKind:t.string().default(""),lastActionAt:t.number().default(0),gojoRapidAt:t.number().default(0),counterKind:t.string().default(""),counterWindow:t.number().default(0),grabbedBy:t.string().default(""),activeGrabTarget:t.string().default(""),grabKind:t.string().default(""),grabRemaining:t.number().default(0),grabDuration:t.number().default(0),grabTick:t.number().default(0),grabTickInterval:t.number().default(0),grabTickDamage:t.number().default(0),grabFinishDamage:t.number().default(0),grabKnockback:t.number().default(0),hakariThrowRemaining:t.number().default(0)},"PlayerCombatState");
const PlayerAbilityState=schema({sukunaFireCast:t.number().default(0),tenDogActive:t.boolean().default(false),tenDogCharges:t.number().default(0),tenDogTimer:t.number().default(0),tenGardenTimer:t.number().default(0),soulMode:t.number().default(0),convergenceOrbs:t.number().default(0),tenBase:t.boolean().default(false),shadowTimer:t.number().default(0),rikaSummoned:t.boolean().default(false),rikaMode:t.boolean().default(false),reserveBallWindow:t.number().default(0),yutaCopyIndex:t.number().default(0)},"PlayerAbilityState");
const PlayerState=schema({name:t.string().default("Player"),kills:t.number().default(0),character:t.string().default("vessel"),accessoryHead:t.string().default("none"),accessoryFace:t.string().default("none"),accessoryNeck:t.string().default("none"),accessoryAura:t.string().default("none"),x:t.number().default(1250),y:t.number().default(765),vx:t.number().default(0),vy:t.number().default(0),moveX:t.number().default(0),moveY:t.number().default(0),moveScale:t.number().default(1),aimX:t.number().default(1250),aimY:t.number().default(765),face:t.number().default(0),walk:t.number().default(0),jump:t.number().default(0),block:t.boolean().default(false),attackAnim:t.number().default(0),attackType:t.string().default(""),motionName:t.string().default(""),motionProgress:t.number().default(0),motionDuration:t.number().default(1),motionStartedAt:t.number().default(0),hp:t.number().default(150),maxHp:t.number().default(150),hpRegenWait:t.number().default(0),blueSuckedBy:t.string().default(""),blueMaxSuckedBy:t.string().default(""),blueSuctionX:t.number().default(0),blueSuctionY:t.number().default(0),blueSuctionRemaining:t.number().default(0),meter:t.number().default(0),stun:t.number().default(0),invuln:t.number().default(0),skillLockUntil:t.number().default(0),dead:t.boolean().default(false),respawnTimer:t.number().default(0),awakened:t.boolean().default(false),awakeMode:t.string().default(""),awakeFuel:t.number().default(0),awakeFuelDrainRate:t.number().default(0),jackpot:t.boolean().default(false),consecutiveJackpots:t.number().default(0),domainStunGuaranteed:t.boolean().default(false),connected:t.boolean().default(true),vehicleId:t.string().default(""),trashCanId:t.string().default(""),domainType:t.string().default(""),domainTimer:t.number().default(0),domainWindupStart:t.number().default(0),domainRequestType:t.string().default(""),domainRadius:t.number().default(0),domainX:t.number().default(0),domainY:t.number().default(0),domainWindup:t.number().default(0),domainDuration:t.number().default(0),domainCastAt:t.number().default(0),domainClashId:t.string().default(""),abilities:PlayerAbilityState,combat:PlayerCombatState},"PlayerState");
for(const field of ["lastKillAt","lastActionKind","lastActionAt","gojoRapidAt","counterKind","counterWindow","grabbedBy","activeGrabTarget","grabKind","grabRemaining","grabDuration","grabTick","grabTickInterval","grabTickDamage","grabFinishDamage","grabKnockback"]){
 Object.defineProperty(PlayerState.prototype,field,{configurable:true,enumerable:false,get(){return this.combat[field]},set(value){this.combat[field]=value}});
}
for(const field of ["sukunaFireCast","tenDogActive","tenDogCharges","tenDogTimer","tenGardenTimer","soulMode","convergenceOrbs","tenBase","shadowTimer","rikaSummoned","rikaMode","reserveBallWindow","yutaCopyIndex"]){
 Object.defineProperty(PlayerState.prototype,field,{configurable:true,enumerable:false,get(){return this.abilities[field]},set(value){this.abilities[field]=value}});
}
const BuildingState=schema({stage:t.number().default(0),collapsed:t.boolean().default(false),respawnTimer:t.number().default(0)},"BuildingState");
const CarState=schema({x:t.number().default(0),y:t.number().default(0),angle:t.number().default(0),vx:t.number().default(0),vy:t.number().default(0),speed:t.number().default(0),occupiedBy:t.string().default(""),destroyed:t.boolean().default(false),respawnTimer:t.number().default(0)},"CarState");
const PropState=schema({hp:t.number().default(3),alive:t.boolean().default(true),respawnTimer:t.number().default(0)},"PropState");
const WorldState=schema({buildings:t.map(BuildingState),cars:t.map(CarState),props:t.map(PropState),worldSeconds:t.number().default(0),trainX:t.number().default(-9999),trainWarning:t.boolean().default(false)},"WorldState");
const CityState=schema({players:t.map(PlayerState),world:WorldState},"CityState");
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const pointSegmentDistance=(point,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy||1,t=clamp(((point.x-a.x)*dx+(point.y-a.y)*dy)/length,0,1);return Math.hypot(point.x-(a.x+dx*t),point.y-(a.y+dy*t))};
const CLASHABLE_DOMAINS=new Set(["void","shrine","hakari","soul","yuta","trash"]);
const PROJECTILE_STATE_BROADCAST_INTERVAL_MS=100;
export class CityRoom extends Room{
 static performanceMetrics={tickMsAverage:0,tickMsMax:0,tickOverruns:0,tickSamples:0,tickErrors:0,consecutiveTickErrors:0,lastTickErrorAt:0,lastTickError:"",lastTickLogAt:0,windowStartedAt:Date.now()};
 maxClients=MAX_PLAYERS;autoDispose=false;patchRate=1000/20;maxMessagesPerSecond=180;
 onCreate(){
  this.maxClients=MAX_PLAYERS;
  const initial=new CityState();initial.world=new WorldState();this.setState(initial);
  this.lastUpdateAt=new Map();this.lastActivityAt=new Map();this.lastCarControlAt=new Map();this.lastHitAt=new Map();this.lastProjectileAt=new Map();this.lastPropHitAt=new Map();this.lastActionAt=new Map();this.blackFlashFollowUps=new Map();this.lastBuildingAt=new Map();this.projectiles=new Map();this.fireZones=new Map();this.domainClashes=new Map();this.activeBuildings=BUILDING_LAYOUT.slice();this.blueMaxProjectilesByOwner=new Map();this.hakariDoorTraps=new Map();this.hakariDoorClosures=[];this.projectileBatchAt=0;this.domainTickAt=0;this.shrineTickAt=0;this.sukunaFireArrowCasts=new Map();this.projectileSequence=0;this.purpleMaxSequence=0;this.purpleMaxClashUntil=0;this.lastPurpleMaxClash=null;this.kingSessionId="";
  BUILDING_LAYOUT.forEach((b,id)=>this.state.world.buildings.set(String(id),new BuildingState()));
  CAR_SPAWNS.forEach(spawn=>{const c=new CarState();c.x=spawn.x;c.y=spawn.y;this.state.world.cars.set(String(spawn.id),c)});
  PROP_SPAWNS.forEach(p=>this.state.world.props.set(String(p.id),new PropState()));
  this.onMessage("player:update",(c,p)=>this.updatePlayer(c,p));this.onMessage("player:activity",c=>{if(this.state.players.has(c.sessionId))this.lastActivityAt.set(c.sessionId,Date.now())});this.onMessage("player:reset",c=>this.resetCharacter(c));this.onMessage("combat:hit",(c,p)=>this.combatHit(c,p));this.onMessage("combat:grab-start",(c,p)=>this.startSukunaHeadCarry(c,p));this.onMessage("combat:action",(c,p)=>this.combatAction(c,p));this.onMessage("combat:projectile",(c,p)=>this.spawnProjectile(c,p));this.onMessage("combat:projectile-modify",(c,p)=>this.modifyProjectile(c,p));this.onMessage("combat:projectile-detonate",(c,p)=>this.detonateProjectile(c,p));this.onMessage("domain:clash-hit",(c,p)=>this.domainClashHit(c,p));this.onMessage("domain:request",(c,p)=>this.requestDomain(c,p));this.onMessage("combat:awaken",c=>this.awakenPlayer(c));this.onMessage("world:building-hit",(c,p)=>this.hitBuilding(c,p));this.onMessage("world:prop-hit",(c,p)=>this.hitProp(c,p));this.onMessage("car:enter",(c,p)=>this.enterCar(c,p));this.onMessage("car:exit",c=>this.exitCar(c));this.onMessage("car:control",(c,p)=>this.driveCar(c,p));
  this.onMessage("network:ping",(client,payload={})=>this.networkPing(client,payload));this.onMessage("combat:purple-max-knockout",(client,payload)=>this.purpleMaxKnockout(client,payload));
  this.eventLoopDelay=monitorEventLoopDelay({resolution:20});this.eventLoopDelay.enable();
  CityRoom.performanceMetrics={tickMsAverage:0,tickMsMax:0,tickOverruns:0,tickSamples:0,tickErrors:0,consecutiveTickErrors:0,lastTickErrorAt:0,lastTickError:"",lastTickLogAt:0,windowStartedAt:Date.now()};
  this.setSimulationInterval(ms=>{
   const started=performance.now(),metrics=CityRoom.performanceMetrics;
   try{this.tick(ms/1000);metrics.consecutiveTickErrors=0}
   catch(error){
    const now=Date.now();
    metrics.tickErrors=(metrics.tickErrors||0)+1;
    metrics.consecutiveTickErrors=(metrics.consecutiveTickErrors||0)+1;
    metrics.lastTickErrorAt=now;
    metrics.lastTickError=String(error&&error.message||error||"Unknown tick error").slice(0,500);
    if(now-(metrics.lastTickLogAt||0)>=2000){
     metrics.lastTickLogAt=now;
     console.error("[city] simulation tick failed; keeping the room loop alive:",error);
    }
   }
   finally{
    const elapsed=performance.now()-started,now=Date.now();
    if(now-metrics.windowStartedAt>=10000){
     metrics.tickMsMax=0;metrics.tickOverruns=0;metrics.tickSamples=0;metrics.windowStartedAt=now;
    }
    metrics.tickMsAverage=metrics.tickSamples?metrics.tickMsAverage*.9+elapsed*.1:elapsed;
    metrics.tickMsMax=Math.max(metrics.tickMsMax,elapsed);
    if(elapsed>35)metrics.tickOverruns++;
    metrics.tickSamples++;
   }
  },1000/20);
 }
 onJoin(client,options={}){
  if(this.state.players.size>=MAX_PLAYERS){client.leave(4003,"SERVER_FULL");return}
  const others=[];this.state.players.forEach(p=>others.push(p));
  const spawn=findAvailableSpawn(others),character=CHARACTER_IDS.includes(options.character)?options.character:"vessel",hp=CHARACTER_HP[character]||150,p=new PlayerState(),name=sanitizePlayerName(options.name,"");
  p.name=name||"Player-"+client.sessionId.slice(0,4).toUpperCase();p.character=character;p.x=spawn.x;p.y=spawn.y;p.hp=hp;p.maxHp=hp;this.state.players.set(client.sessionId,p);this.lastUpdateAt.set(client.sessionId,Date.now());this.lastActivityAt.set(client.sessionId,Date.now());this.broadcast("server:player-count",{count:this.state.players.size,capacity:MAX_PLAYERS});console.log("[city] joined",p.name,this.state.players.size+"/16")}
 onDrop(client,code){
  const sessionId=client.sessionId,p=this.state.players.get(sessionId);
  if(p){
   p.connected=false;
   p.block=false;
   p.moveX=0;p.moveY=0;
  }
  // Keep the same player state/session alive while Colyseus retries the connection.
  this.allowReconnection(client,25);
  console.log("[city] connection dropped",p?.name||sessionId,code??"");
 }
 onReconnect(client){
  const sessionId=client.sessionId,p=this.state.players.get(sessionId),now=Date.now();
  if(p)p.connected=true;
  this.lastActivityAt.set(sessionId,now);
  this.lastUpdateAt.set(sessionId,now);
  console.log("[city] reconnected",p?.name||sessionId);
 }
 onLeave(client){
  const sessionId=client.sessionId,p=this.state.players.get(sessionId);
  if(p?.vehicleId){const c=this.state.world.cars.get(p.vehicleId);if(c&&c.occupiedBy===sessionId){c.occupiedBy="";c.speed=0;c.vx=0;c.vy=0}}if(p?.grabbedBy){const owner=this.state.players.get(p.grabbedBy);if(owner)owner.activeGrabTarget=""}if(p?.activeGrabTarget){const target=this.state.players.get(p.activeGrabTarget);if(target){target.grabbedBy="";target.grabKind="";target.grabRemaining=0;target.stun=Math.max(target.stun,.25)}}
  this.state.players.delete(sessionId);for(const key of this.lastProjectileAt.keys())if(key.startsWith(sessionId+":"))this.lastProjectileAt.delete(key);for(const [targetId,trap] of this.hakariDoorTraps)if(targetId===sessionId||trap.ownerId===sessionId)this.hakariDoorTraps.delete(targetId);this.hakariDoorClosures=this.hakariDoorClosures.filter(closure=>closure.ownerId!==sessionId);this.sukunaFireArrowCasts.delete(sessionId);this.lastUpdateAt.delete(sessionId);this.lastActivityAt.delete(sessionId);this.lastCarControlAt.delete(sessionId);this.lastActionAt.delete(sessionId);this.blackFlashFollowUps.delete(sessionId);this.updateKingAnnouncement();
  for(const [zoneId,zone] of this.fireZones)if(zone.ownerId===sessionId){this.fireZones.delete(zoneId);this.broadcast("combat:fire-zone-end",{sessionId,id:zoneId})}
  for(const [key,projectile] of this.projectiles)if(projectile.ownerId===sessionId){this.projectiles.delete(key);this.broadcast("combat:projectile-end",{sessionId,id:projectile.clientId})}
  for(const [id,clash] of this.domainClashes)if(clash.participants.includes(sessionId)){
   const remaining=clash.participants.filter(x=>x!==sessionId&&this.state.players.has(x));
   let winner=null,best=-1,tie=false;
   for(const participant of remaining){const score=clash.scores.get(participant)||0;if(score>best){best=score;winner=participant;tie=false}else if(score===best)tie=true}
   this.finishDomainClash(clash,tie?null:winner,"DISCONNECT");
  }
  for(const map of [this.lastHitAt,this.lastBuildingAt,this.lastPropHitAt]){
   for(const key of map.keys())if(key.startsWith(sessionId+":")||key.includes(":"+sessionId+":"))map.delete(key);
  }
  this.broadcast("server:player-count",{count:this.state.players.size,capacity:MAX_PLAYERS});
  console.log("[city] left",p?.name||sessionId,this.state.players.size+"/16");
 }
 getCurrentKing(){
  let kingId="",kingPlayer=null,bestKills=0,bestKillAt=Infinity;
  for(const [id,candidate] of this.state.players){
   const kills=Math.max(0,Number(candidate.kills)||0),killAt=Math.max(0,Number(candidate.lastKillAt)||0);
   if(kills>bestKills||(kills>0&&kills===bestKills&&killAt<bestKillAt)){
    bestKills=kills;bestKillAt=killAt;kingId=id;kingPlayer=candidate;
   }
  }
  return kingId?{id:kingId,player:kingPlayer,kills:bestKills}:null;
 }
 updateKingAnnouncement(){
  const king=this.getCurrentKing(),nextKingId=king?king.id:"";
  if(nextKingId===this.kingSessionId)return;
  this.kingSessionId=nextKingId;
  if(!king)return;
  this.broadcast("server:king-announcement",{sessionId:king.id,name:king.player.name,kills:king.kills});
 }
 refreshActiveBuildings(){
  this.activeBuildings=BUILDING_LAYOUT.filter((building,index)=>!this.state.world.buildings.get(String(index))?.collapsed);
 }
 resetCharacter(client){
  const id=client.sessionId,p=this.state.players.get(id);if(!p)return;
  this.lastActionAt.get(id)?.delete("special");
  const now=Date.now();
  const spawn=PLAYER_RESPAWN_POINT;
  if(p.grabbedBy){const owner=this.state.players.get(p.grabbedBy);if(owner)owner.activeGrabTarget="";}
  if(p.activeGrabTarget){const target=this.state.players.get(p.activeGrabTarget);if(target){target.grabbedBy="";target.grabKind="";target.grabRemaining=0;target.stun=Math.max(target.stun,.25)}}
  const clash=p.domainClashId?this.domainClashes.get(p.domainClashId):null;
  if(clash)this.finishDomainClash(clash,null,"RESET");
  if(p.vehicleId){const car=this.state.world.cars.get(p.vehicleId);if(car&&car.occupiedBy===id){car.occupiedBy="";car.speed=0;car.vx=0;car.vy=0}}
  for(const [projectileId,projectile] of this.projectiles)if(projectile.ownerId===id){this.projectiles.delete(projectileId);this.broadcast("combat:projectile-end",{sessionId:id,id:projectile.clientId})}
  for(const [zoneId,zone] of this.fireZones)if(zone.ownerId===id){this.fireZones.delete(zoneId);this.broadcast("combat:fire-zone-end",{sessionId:id,id:zoneId})}
  p.x=spawn.x;p.y=spawn.y;p.vx=0;p.vy=0;p.moveX=0;p.moveY=0;p.moveScale=1;p.aimX=spawn.x;p.aimY=spawn.y;
  p.face=0;p.walk=0;p.jump=0;p.block=false;p.attackAnim=0;p.attackType="";
  p.motionName="";p.motionProgress=0;p.motionDuration=1;p.motionStartedAt=0;p.lastActionKind="";p.lastActionAt=0;p.gojoRapidAt=0;
  p.hp=p.maxHp=CHARACTER_HP[p.character]||150;p.meter=0;p.stun=0;p.invuln=1.2;p.skillLockUntil=0;p.dead=false;p.respawnTimer=0;
  p.awakened=false;p.awakeMode="";p.awakeFuel=0;p.awakeFuelDrainRate=0;p.jackpot=false;p.consecutiveJackpots=0;p.domainStunGuaranteed=false;
  p.vehicleId="";p.trashCanId="";
  p.domainType="";p.domainTimer=0;p.domainWindupStart=0;p.domainRequestType="";p.domainRadius=0;p.domainX=spawn.x;p.domainY=spawn.y;p.domainWindup=0;p.domainDuration=0;p.domainCastAt=0;p.domainClashId="";
  p.counterKind="";p.counterWindow=0;p.sukunaFireCast=0;
  p.tenDogActive=false;p.tenDogCharges=0;p.tenDogTimer=0;p.tenGardenTimer=0;p.soulMode=0;p.convergenceOrbs=0;p.tenBase=false;p.shadowTimer=0;
  p.rikaSummoned=false;p.rikaMode=false;p.reserveBallWindow=0;p.yutaCopyIndex=0;
  p.grabbedBy="";p.activeGrabTarget="";p.grabKind="";p.grabRemaining=0;p.grabDuration=0;p.grabTick=0;p.grabTickInterval=0;p.grabTickDamage=0;p.grabFinishDamage=0;p.grabKnockback=0;
  this.lastActionAt.delete(id);this.blackFlashFollowUps.delete(id);this.sukunaFireArrowCasts.delete(id);this.lastCarControlAt.delete(id);this.lastUpdateAt.set(id,now);
  client.send("player:reset",{character:p.character,x:p.x,y:p.y,invuln:p.invuln});
 }
 updatePlayer(client,payload){
  const id=client.sessionId,p=this.state.players.get(id);if(!p||!payload||typeof payload!=="object")return;
  const cleanAccessory=value=>typeof value==="string"&&/^[a-z0-9-]{1,48}$/.test(value)?value:"none";
  p.accessoryHead=cleanAccessory(payload.accessoryHead);p.accessoryFace=cleanAccessory(payload.accessoryFace);p.accessoryNeck=cleanAccessory(payload.accessoryNeck);p.accessoryAura=cleanAccessory(payload.accessoryAura);
  p.trashCanId=typeof payload.trashCanId==="string"&&/^[0-4]$/.test(payload.trashCanId)?payload.trashCanId:"";
  p.sukunaFireCast=clamp(Number(payload.sukunaFireCast)||0,0,5);p.tenDogActive=payload.tenDogActive===true;p.tenDogCharges=clamp(Number(payload.tenDogCharges)||0,0,3);p.tenDogTimer=clamp(Number(payload.tenDogTimer)||0,0,30);p.tenGardenTimer=clamp(Number(payload.tenGardenTimer)||0,0,999);p.soulMode=clamp(Number(payload.soulMode)||0,0,2);p.convergenceOrbs=clamp(Number(payload.convergenceOrbs)||0,0,4);p.tenBase=payload.tenBase===true;p.shadowTimer=clamp(Number(payload.shadowTimer)||0,0,30);p.rikaSummoned=payload.rikaSummoned===true;p.rikaMode=payload.rikaMode===true;p.reserveBallWindow=clamp(Number(payload.reserveBallWindow)||0,0,3);p.yutaCopyIndex=clamp(Number(payload.yutaCopyIndex)||0,0,10);
  if(p.dead)return;
  const now=Date.now(),prev=this.lastUpdateAt.get(id)||now-33,n=normalizePlayerUpdate(payload,p,now-prev);if(!n)return;
  this.lastUpdateAt.set(id,now);
  // The server owns a captured victim's transform and pose until the grab ends.
  // Ignore that victim's periodic snapshots instead of letting stale client motion,
  // facing, or velocity overwrite the server-driven capture animation.
  if(p.grabbedBy){p.moveX=0;p.moveY=0;p.vx=0;p.vy=0;p.jump=0;p.block=false;return}
  if(p.hakariThrowRemaining>0){p.moveX=0;p.moveY=0;p.block=false;return}
  if(p.blueMaxSuckedBy){p.moveX=0;p.moveY=0;p.vx=0;p.vy=0;p.jump=0;p.block=false;return}
  const hakariDoorCapture=this.hakariDoorTraps.get(id),captureNow=Date.now();
  if(hakariDoorCapture){
   const captureRemaining=(Number(hakariDoorCapture.expiresAt)||0)-captureNow;
   if(captureRemaining>0){p.moveX=0;p.moveY=0;p.vx=0;p.vy=0;p.jump=0;p.block=false;p.stun=Math.max(p.stun,captureRemaining/1000);return}
   this.hakariDoorTraps.delete(id);
  }
  const previousMotion=p.motionName;
  if(!p.awakened&&!p.domainType)p.meter=Math.max(p.meter,clamp(Number(payload.meter)||0,0,100));
  if(p.awakened){
   if(payload.awakened===false)this.endAwakening(p);
   else{
    p.awakeFuelDrainRate=clamp(Number(payload.awakeFuelDrainRate)||p.awakeFuelDrainRate,0,3);
    const clientFuel=Number(payload.awakeFuel);
    if(Number.isFinite(clientFuel))p.awakeFuel=Math.min(p.awakeFuel,clamp(clientFuel,0,100));
    if(p.character==="restless"&&payload.jackpot===true&&!p.jackpot){
     p.jackpot=true;p.awakeMode="jackpot";p.awakeFuel=clamp(Number(payload.awakeFuel)||100,0,100);
     p.awakeFuelDrainRate=clamp(Number(payload.awakeFuelDrainRate)||1,0,3);
    }
    if(p.awakeFuel<=0)this.endAwakening(p);
   }
  }
  p.face=n.face;p.walk=n.walk;p.jump=n.jump;p.block=n.block;p.vx=n.vx;p.vy=n.vy;p.attackAnim=n.attackAnim;p.attackType=n.attackType;
  p.motionName=n.motionName;p.motionProgress=n.motionProgress;p.motionDuration=n.motionDuration;
  if(previousMotion!==n.motionName)p.motionStartedAt=now;
  p.moveX=n.moveX;p.moveY=n.moveY;p.moveScale=n.moveScale;p.aimX=n.aimX;p.aimY=n.aimY;
  if(p.blueSuckedBy){p.moveX=0;p.moveY=0;p.vx=0;p.vy=0;p.motionName="gojoBlueSucked";p.motionDuration=.85;return}
  if(p.grabbedBy||(p.activeGrabTarget&&!["sukunaHeadCarry","yujiDrag","gojoBlueRapid"].includes(p.grabKind))){p.moveX=0;p.moveY=0;return}
  if(p.stun>0){
   p.moveX=0;p.moveY=0;
   // Do not let a delayed client snapshot restore a skill after it was interrupted.
   if(p.attackType==="skill"){p.attackAnim=0;p.attackType="";p.motionName="";p.motionProgress=0;p.motionDuration=1;p.motionStartedAt=now}
  }
  if(p.vehicleId){
   const c=this.state.world.cars.get(p.vehicleId);
   if(!c||c.destroyed||c.occupiedBy!==id)p.vehicleId="";
   else{p.x=c.x;p.y=c.y;p.vx=c.vx;p.vy=c.vy}
  }else{
   // Multiplayer positions are client-driven; no speed/teleport anti-cheat rejection.
   let x=clamp(n.x,45,WORLD_WIDTH-45),y=clamp(n.y,45,WORLD_HEIGHT-45);
   const fullScreenTypes=["void","shrine","soul","hakari","yuta","trash"];
   const fullScreenDomain=Array.from(this.state.players.values()).some(q=>!q.dead&&fullScreenTypes.includes(q.domainType)&&(q.domainTimer>0||q.domainWindup>0||q.domainClashId));
   if(!fullScreenDomain){
    for(let index=0;index<BUILDING_LAYOUT.length;index++){
     const building=BUILDING_LAYOUT[index],state=this.state.world.buildings.get(String(index));
     if(!state||state.collapsed)continue;
     const px=clamp(x,building.x,building.x+building.w),py=clamp(y,building.y,building.y+building.h),dx=x-px,dy=y-py;
     if(dx*dx+dy*dy<28*28){const length=Math.hypot(dx,dy)||1;x=px+dx/length*29;y=py+dy/length*29}
    }
   }
   p.x=x;p.y=y;
  }
  // Domain casts are handled only by the explicit domain:request message; movement snapshots never start or cancel them.

 }
combatAction(client,payload={}){
  const id=client.sessionId,p=this.state.players.get(id),kind=String(payload.kind||"");
  const flameArrowAction=!!p&&kind==="2"&&p.character==="vessel"&&p.awakened&&p.stun<=.16;
  const gojoFlashStepAction=!!p&&kind==="special"&&p.character==="honored";
  const hakariCounterAction=!!p&&kind==="special"&&p.character==="restless"&&!p.jackpot;
  if(!p||p.dead||p.vehicleId||(p.stun>0&&kind!=="dash"&&!flameArrowAction&&!hakariCounterAction)||p.grabbedBy||p.activeGrabTarget||p.blueSuckedBy||p.blueMaxSuckedBy)return;
  if(hakariCounterAction){p.stun=0;p.invuln=0;p.vx=0;p.vy=0;p.block=false;}
  const gojoBlueMaxAbilityLock=Array.from(this.projectiles.values()).some(projectile=>projectile&&projectile.ownerId===id&&projectile.kind==="blueMax"&&projectile.life>0);
  if(gojoBlueMaxAbilityLock&&["1","3","4","special","awaken","domain02"].includes(kind))return;
  if(!["m1","dash","special","awaken","domain02","1","2","3","4"].includes(kind))return;
  if(kind==="domain02"&&(p.character!=="honored"||(p.awakened===false&&p.meter<100)))return;
  const counter=counterSettings(p.character,kind,p.awakened);
  const modeToggle=kind==="awaken"&&p.awakened&&(p.character==="yuta"||p.character==="ten"),wasAwakened=p.awakened;
  const gojoPurpleAction=kind==="3"&&p.character==="honored"&&p.awakened;const cooldown=gojoPurpleAction?40:kind==="domain02"?24:modeToggle?.08:(gojoFlashStepAction?15:(counter?.cooldown??(kind==="m1"?.06:kind==="dash"?1.05:kind==="awaken"?1:kind==="special"?.4:.42)));
  const now=Date.now(),times=this.lastActionAt.get(id)||new Map(),blackFlashState=this.blackFlashFollowUps.get(id);
  const blackFlashFollowUp=kind==="3"&&p.character==="vessel"&&!p.awakened&&payload.blackFlashFollowUp===true&&blackFlashState&&!blackFlashState.used&&now-blackFlashState.startedAt>=160&&now-blackFlashState.startedAt<=2000;
  if(p.skillLockUntil>now&&(['1','2','3','4'].includes(kind)||kind==='special'||kind==='m1'))return;
   if(!blackFlashFollowUp&&now-(times.get(kind)||0)<cooldown*1000)return;
  if(kind==="3"&&p.character==="vessel"&&!p.awakened){
   if(blackFlashFollowUp)blackFlashState.used=true;
   else this.blackFlashFollowUps.set(id,{startedAt:now,used:false});
  }
  if(kind==="dash"&&p.stun>0){p.stun=0;p.invuln=Math.max(p.invuln,.24)}
  const requestedFace=Number(payload.face);if(Number.isFinite(requestedFace))p.face=clamp(requestedFace,-Math.PI,Math.PI);
  if(flameArrowAction){p.stun=0;this.sukunaFireArrowCasts.set(id,{launchAt:now+2520,angle:p.face})}
  const requestedTargetId=String(payload.targetId||""),requestedTarget=this.state.players.get(requestedTargetId);
  let actionTargetId=requestedTarget&&requestedTarget!==p&&!requestedTarget.dead?requestedTargetId:"";
  const requestedAimX=Number(payload.aimX),requestedAimY=Number(payload.aimY);
  let actionAimX=clamp(Number.isFinite(requestedAimX)?requestedAimX:(Number(p.aimX)||p.x),45,WORLD_WIDTH-45);
  let actionAimY=clamp(Number.isFinite(requestedAimY)?requestedAimY:(Number(p.aimY)||p.y),45,WORLD_HEIGHT-45);
  let flashStep=null,hakariDoorCaptureUntil=0;
  const hakariDoorAction=(kind==="2"||kind==="4")&&p.character==="restless"&&!p.jackpot&&(kind!=="2"||!(Number(p.reserveBallWindow)>0));
  const hakariDoorCaptureMs=kind==="4"?1600:3780;
  if(hakariDoorAction){
   const aimDx=actionAimX-p.x,aimDy=actionAimY-p.y,aimLength=Math.hypot(aimDx,aimDy);
   const aimAngle=aimLength>1?Math.atan2(aimDy,aimDx):p.face;
   p.face=aimAngle;
   let nearestId="",nearestTarget=null,nearestDistance=225;
   for(const [otherId,other] of this.state.players){
    if(otherId===id||other.dead||other.vehicleId||other.grabbedBy||other.activeGrabTarget||other.blueSuckedBy||other.blueMaxSuckedBy||this.hakariDoorTraps.has(otherId))continue;
    const dx=other.x-p.x,dy=other.y-p.y,distance=Math.hypot(dx,dy);
    // Match the client: acquire the nearest valid player anywhere within shutter-door range.
    if(distance>225||distance>=nearestDistance)continue;
    nearestDistance=distance;nearestId=otherId;nearestTarget=other;
   }
   let doorCenterX=actionAimX,doorCenterY=actionAimY;
   if(nearestTarget){
    actionTargetId=nearestId;actionAimX=nearestTarget.x;actionAimY=nearestTarget.y-23;
    doorCenterX=nearestTarget.x;doorCenterY=nearestTarget.y;
    nearestTarget.stun=Math.max(nearestTarget.stun,.86);nearestTarget.vx=0;nearestTarget.vy=0;nearestTarget.jump=0;nearestTarget.moveX=0;nearestTarget.moveY=0;nearestTarget.block=false;
    hakariDoorCaptureUntil=now+hakariDoorCaptureMs;
    this.hakariDoorTraps.set(nearestId,{ownerId:id,expiresAt:hakariDoorCaptureUntil});
   }
   // Check the full shutter footprint exactly when the two panels meet.
   const doorAngle=Math.atan2(doorCenterY-p.y,doorCenterX-p.x);
   this.hakariDoorClosures.push({ownerId:id,x:doorCenterX,y:doorCenterY,rotation:doorAngle+Math.PI/2,closeAt:now+780,captureDuration:kind==="4"?1600:3000});
  }
  if(gojoFlashStepAction){
   let target=actionTargetId?this.state.players.get(actionTargetId):null;
   if(!target||target===p||target.dead){
    target=null;let best=Infinity;
    for(const [otherId,other] of this.state.players){
     if(otherId===id||other.dead)continue;
     const d=Math.hypot(other.x-p.x,other.y-p.y);
     if(d<best){best=d;target=other;actionTargetId=otherId}
    }
   }
   if(!target)return;
   const fromX=p.x,fromY=p.y;
   const targetFacing=Number.isFinite(target.face)?target.face:Math.atan2(target.y-p.y,target.x-p.x);
   p.face=targetFacing;
   p.x=clamp(target.x-Math.cos(targetFacing)*58,45,WORLD_WIDTH-45);
   p.y=clamp(target.y-Math.sin(targetFacing)*58,45,WORLD_HEIGHT-45);
   p.vx=0;p.vy=0;p.moveX=0;p.moveY=0;p.jump=0;p.block=false;p.invuln=Math.max(p.invuln,.62);
   target.skillLockUntil=Math.max(Number(target.skillLockUntil)||0,now+1000);
   p.attackAnim=0;p.attackType="";
   p.motionName="gojoFlashStep";p.motionProgress=0;p.motionDuration=.2;p.motionStartedAt=now;
   flashStep={flashStepFromX:fromX,flashStepFromY:fromY,flashStepToX:p.x,flashStepToY:p.y};
   actionAimX=target.x;actionAimY=target.y;
  }
  p.aimX=actionAimX;p.aimY=actionAimY;
  const boolState=key=>typeof payload[key]==="boolean"?payload[key]:!!p[key];
  const numberState=(key,max)=>clamp(Number.isFinite(Number(payload[key]))?Number(payload[key]):Number(p[key])||0,0,max);
  const textState=(key,max)=>String(typeof payload[key]==="string"?payload[key]:p[key]||"").slice(0,max);
  let blueSuction=null;
  if(kind==="1"&&p.character==="honored"&&!p.awakened){
   const targetId=String(payload.targetId||""),target=this.state.players.get(targetId);
   if(target&&target!==p&&!target.dead&&!target.vehicleId&&!target.grabbedBy&&!target.blueSuckedBy){
    const dx=target.x-p.x,dy=target.y-p.y,d=Math.hypot(dx,dy)||1,angle=Math.atan2(dy,dx),facing=Math.atan2(Math.sin(angle-p.face),Math.cos(angle-p.face));
    if(d<=480&&Math.abs(facing)<=1.12){
     const orbX=clamp(p.x+Math.cos(p.face)*64,45,WORLD_WIDTH-45),orbY=clamp(p.y+Math.sin(p.face)*64,45,WORLD_HEIGHT-45);
     target.blueSuckedBy=id;target.blueSuctionX=orbX;target.blueSuctionY=orbY;target.blueSuctionRemaining=1.95;
     target.stun=Math.max(target.stun,.28);target.invuln=0;target.block=false;target.vx=0;target.vy=0;target.moveX=0;target.moveY=0;
     target.motionName="gojoBlueSucked";target.motionProgress=0;target.motionDuration=1.95;target.motionStartedAt=now;
     blueSuction={blueTargetId:targetId,blueOrbX:orbX,blueOrbY:orbY};
    }
   }
  }
  if(kind==="awaken"&&!modeToggle){if(p.awakened||p.meter<100)return;this.awakenPlayer(client)}
  if(kind==="domain02"){
   if(!p.awakened)p.meter=0;
   p.domainType="void02";p.domainRequestType="void02";p.domainTimer=.22;p.domainWindup=0;p.domainWindupStart=0;p.domainDuration=.22;p.domainRadius=0;p.domainX=p.x;p.domainY=p.y;p.domainCastAt=now;
   let target=this.state.players.get(String(payload.targetId||""));
   if(!target||target===p||target.dead){
    target=null;let best=Infinity;
    for(const [otherId,other] of this.state.players){if(otherId===id||other.dead)continue;const d=Math.hypot(other.x-p.aimX,other.y-p.aimY);if(d<best){best=d;target=other}}
   }
   if(target){target.stun=Math.max(target.stun,7);target.invuln=0}
  }
  times.set(kind,now);this.lastActionAt.set(id,times);p.lastActionKind=kind;p.lastActionAt=now;if(kind==="3"&&p.character==="honored"&&!p.awakened)p.gojoRapidAt=now;
  if(counter){p.counterKind=counter.kind;p.counterWindow=counter.window}
  this.broadcast("combat:action",{sessionId:id,kind,blackFlashFollowUp,character:p.character,awakened:p.awakened,modeToggle,awakenedJustNow:kind==="awaken"&&!modeToggle&&!wasAwakened&&p.awakened,serverTime:now,hakariDoorCaptureUntil,face:p.face,targetId:actionTargetId,aimX:actionAimX,aimY:actionAimY,jackpot:boolState("jackpot"),awakeMode:textState("awakeMode",24),awakeFuel:numberState("awakeFuel",100),tenBase:boolState("tenBase"),rikaMode:boolState("rikaMode"),rikaSummoned:boolState("rikaSummoned"),soulMode:numberState("soulMode",2),yutaCopyIndex:numberState("yutaCopyIndex",10),convergenceOrbs:numberState("convergenceOrbs",4),reserveBallWindow:numberState("reserveBallWindow",3),tenDogActive:boolState("tenDogActive"),tenDogCharges:numberState("tenDogCharges",3),tenDogTimer:numberState("tenDogTimer",30),tenGardenTimer:numberState("tenGardenTimer",999),shadowTimer:numberState("shadowTimer",30),sukunaFireCast:numberState("sukunaFireCast",5),...(blueSuction||{}),...(flashStep||{})});
 }
 requestDomain(client,payload={}){
  const id=client.sessionId,p=this.state.players.get(id),requested=String(payload.domainType||"");
  const reject=reason=>{client.send("domain:reject",{domainType:requested,reason});return false};
  if(!p||!requested)return reject("INVALID DOMAIN");
  if(p.dead||p.vehicleId||p.stun>0||p.domainClashId)return reject("DOMAIN UNAVAILABLE");
  if(Array.from(this.projectiles.values()).some(projectile=>projectile&&projectile.ownerId===id&&projectile.kind==="blueMax"&&projectile.life>0))return reject("GOJO BLUE MAX IN PROGRESS");
  const settings=domainSettings(p.character,requested);
  if(!settings)return reject("INVALID DOMAIN");
  if(p.domainType||p.domainWindup>0||p.domainTimer>0){
   if(p.domainType===requested&&p.domainRequestType===requested){
    client.send("domain:accepted",{domainType:p.domainType,windup:p.domainWindup,windupStart:p.domainWindupStart,duration:p.domainDuration,timer:p.domainTimer,radius:p.domainRadius,x:p.domainX,y:p.domainY,startedAt:p.domainCastAt,clashId:p.domainClashId});
    return true;
   }
   return reject("DOMAIN ALREADY ACTIVE");
  }
  const reportedMeter=clamp(Number(payload.meter)||0,0,100);
  if(!p.awakened)p.meter=Math.max(p.meter,reportedMeter);
  if(!p.awakened&&p.meter<100)return reject("AWAKENING REQUIRED");
  const now=Date.now();
  p.domainRequestType=requested;
  if(!p.awakened)p.meter=0;
  p.domainType=requested;p.domainWindup=clamp(Number(payload.domainWindup)||1.25,.2,3);p.domainWindupStart=p.domainWindup;
  p.domainDuration=settings.duration;p.domainTimer=0;p.domainRadius=settings.radius;p.domainX=p.x;p.domainY=p.y;p.domainCastAt=now;
  this.broadcast("domain:cast",{sessionId:id,domainType:requested,startedAt:now,windup:p.domainWindup,duration:p.domainDuration,x:p.x,y:p.y});
  this.tryStartDomainClash(id,p,now);
  client.send("domain:accepted",{domainType:p.domainType,windup:p.domainWindup,windupStart:p.domainWindupStart,duration:p.domainDuration,timer:p.domainTimer,radius:p.domainRadius,x:p.domainX,y:p.domainY,startedAt:p.domainCastAt,clashId:p.domainClashId});
  return true;
 }
 tryStartDomainClash(sessionId,player,now=Date.now()){
  const isInAnyClash=id=>Array.from(this.domainClashes.values()).some(clash=>Array.isArray(clash.participants)&&clash.participants.includes(id));
  if(!player||!CLASHABLE_DOMAINS.has(player.domainType)||player.domainClashId||isInAnyClash(sessionId))return false;
  const castAt=Number(player.domainCastAt)||now;
  const snapshotCutinStates=ids=>ids.map(playerId=>{
   const fighter=this.state.players.get(playerId);
   const duration=Math.max(.25,Number(fighter?.domainWindupStart)||Number(fighter?.domainWindup)||1.05);
   const progress=Number(fighter?.domainWindup)>0?clamp(1-Number(fighter.domainWindup)/duration,0,1):0;
   return {sessionId:playerId,domainType:String(fighter?.domainType||""),progress,duration,jackpot:!!fighter?.jackpot};
  });
  const getCutinDuration=states=>{
   const target=Math.max(0,...states.map(state=>state.progress));
   const catchup=Math.max(0,...states.map(state=>(target-state.progress)*state.duration));
   const shared=Math.max(.22,Math.max(...states.map(state=>state.duration))*(1-target));
   return catchup+shared;
  };
  const recentCast=other=>{
   const otherCast=Number(other.domainCastAt)||0;
   return !!otherCast&&Math.abs(castAt-otherCast)<=2700;
  };
  // A new domain can also join an active clash if it was cast at the same time.
  for(const clash of this.domainClashes.values()){
   if(!canAddDomainClashParticipant(clash.participants,sessionId))continue;
   const existingId=clash.participants[0],other=this.state.players.get(existingId);
   if(!other||other.dead||!CLASHABLE_DOMAINS.has(other.domainType)||other.domainClashId!==clash.id||!recentCast(other)||distance(player,other)>Math.max(160,(player.domainRadius||600)+(other.domainRadius||600)))continue;
   clash.participants.push(sessionId);clash.scores.set(sessionId,0);player.domainClashId=clash.id;
   const cutinStates=snapshotCutinStates(clash.participants),introDuration=getCutinDuration(cutinStates);
   clash.introUntil=now+introDuration*1000;
   player.domainWindup=0;player.domainTimer=0;player.vx=0;player.vy=0;player.moveX=0;player.moveY=0;player.block=false;
   this.broadcast("domain:clash:start",{id:clash.id,participants:clash.participants,time:clash.time,serverTime:now,cutinStates,introDuration});
   this.broadcast("domain:clash:score",{id:clash.id,participants:clash.participants,scores:Object.fromEntries(clash.scores),time:clash.time,serverTime:now});
   return true;
  }
  for(const [otherId,other] of this.state.players){
   if(otherId===sessionId||other.dead||!CLASHABLE_DOMAINS.has(other.domainType)||other.domainClashId||isInAnyClash(otherId))continue;
   const alreadyOpen=Number(other.domainTimer)>0;
   const bothCasting=Number(other.domainWindup)>0&&recentCast(other);
   if(!alreadyOpen&&!bothCasting&&!recentCast(other))continue;
   // Domains fill the whole arena, so an already-open domain contains every fighter.
   // Only the original simultaneous-cast case keeps the old overlap-distance guard.
   if(!alreadyOpen&&distance(player,other)>Math.max(160,(player.domainRadius||600)+(other.domainRadius||600)))continue;
   const participants=[sessionId,otherId];
   if(!isValidDomainClashParticipants(participants))continue;
   const id=participants.slice().sort().join("|");
   if(this.domainClashes.has(id))continue;
   const cutinStates=snapshotCutinStates(participants),introDuration=getCutinDuration(cutinStates);
   const clash={id,participants,time:15,maxTime:15,scores:new Map([[sessionId,0],[otherId,0]]),lastHitAt:new Map(),lastBroadcast:now,introUntil:now+introDuration*1000};
   this.domainClashes.set(id,clash);player.domainClashId=id;other.domainClashId=id;
   player.domainWindup=0;other.domainWindup=0;player.domainTimer=0;other.domainTimer=0;
   for(const fighter of [player,other]){fighter.vx=0;fighter.vy=0;fighter.moveX=0;fighter.moveY=0;fighter.block=false}
   this.broadcast("domain:clash:start",{id,participants:clash.participants,time:clash.time,serverTime:now,cutinStates,introDuration});
   this.broadcast("domain:clash:score",{id,participants:clash.participants,scores:Object.fromEntries(clash.scores),time:clash.time,serverTime:now});
   return true;
  }
  return false;
 }
 domainClashHit(client,payload={}){
  const id=client.sessionId,player=this.state.players.get(id),targetId=String(payload.targetId||""),target=this.state.players.get(targetId);
  const clash=player?.domainClashId?this.domainClashes.get(player.domainClashId):null;
  if(!clash||!isValidDomainClashParticipants(clash.participants)||!clash.participants.includes(id)||targetId===id||!target||!clash.participants.includes(targetId)||player.dead||target.dead||player.stun>0||target.grabbedBy)return;
  const now=Date.now();if(now<(Number(clash.introUntil)||0))return;
  const requestedFace=Number(payload.face);
  if(Number.isFinite(requestedFace))player.face=clamp(requestedFace,-Math.PI,Math.PI);
  // Do not reject clash hits using packet timing, range, or client-facing estimates.
  clash.scores.set(id,Math.min(100,(clash.scores.get(id)||0)+6.25));
  this.broadcast("combat:action",{sessionId:id,kind:"m1",character:player.character,awakened:player.awakened,serverTime:now,face:player.face,targetId,aimX:target.x,aimY:target.y,tenBase:player.tenBase,rikaMode:player.rikaMode,rikaSummoned:player.rikaSummoned,soulMode:player.soulMode,yutaCopyIndex:player.yutaCopyIndex,domainClashId:clash.id});
  this.broadcast("domain:clash:score",{id,participants:clash.participants,scores:Object.fromEntries(clash.scores),time:clash.time,serverTime:now});
  if((clash.scores.get(id)||0)>=100)this.finishDomainClash(clash,id,"SCORE");
 }
finishDomainClash(clash,winnerId=null,reason="TIME"){
  if(!clash||!this.domainClashes.has(clash.id))return;
  const now=Date.now();
  for(const sessionId of clash.participants){
   const p=this.state.players.get(sessionId);if(!p)continue;
   p.domainClashId="";
   if(winnerId&&sessionId===winnerId){
    p.domainWindup=0;p.domainTimer=Math.max(2,p.domainDuration||8);p.domainCastAt=now;
   }else{
    if(winnerId&&!p.awakened)p.meter=Math.max(p.meter,75*AWAKEN_METER_GAIN_SCALE);
    p.domainType="";p.domainRequestType="";p.domainWindup=0;p.domainTimer=0;p.domainDuration=0;p.domainRadius=0;p.domainCastAt=0;
   }
  }
  this.domainClashes.delete(clash.id);
  this.broadcast("domain:clash:end",{id:clash.id,participants:clash.participants,winnerId,reason,scores:Object.fromEntries(clash.scores),serverTime:now});
 }
 tickDomainClashes(dt,now){
  for(const clash of this.domainClashes.values()){
   const alive=clash.participants.filter(id=>{const p=this.state.players.get(id);return p&&!p.dead});
   if(alive.length===1){this.finishDomainClash(clash,alive[0],"KNOCKOUT");continue}
   if(alive.length===0){this.finishDomainClash(clash,null,"KNOCKOUT");continue}
   if(now<(Number(clash.introUntil)||0))continue;
   clash.time=Math.max(0,clash.time-dt);
   if(now-clash.lastBroadcast>=250){
    clash.lastBroadcast=now;this.broadcast("domain:clash:score",{id:clash.id,participants:clash.participants,scores:Object.fromEntries(clash.scores),time:clash.time,serverTime:now});
   }
   if(clash.time<=0){
    let winner=null,best=-1,tie=false;
    for(const [id,score] of clash.scores){if(score>best){best=score;winner=id;tie=false}else if(score===best)tie=true}
    this.finishDomainClash(clash,tie?null:winner,"TIME");
   }
  }
 }
 spawnProjectile(client,payload={}){
  const clientId=String(payload?.id||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,32);
  const reject=()=>{if(clientId)client.send("combat:projectile-reject",{id:clientId})};
  const ownerId=client.sessionId,owner=this.state.players.get(ownerId);
  if(!owner||owner.dead||owner.stun>0||owner.vehicleId||!payload||typeof payload!=="object"){reject();return}
  const move=String(payload.move||"").slice(0,48),kind=String(payload.kind||"projectile").slice(0,32),now=Date.now();
  const profile=combatProfile(owner.character,move,owner.awakened);
  if(!isProjectileActionAuthorized(owner.character,move,kind,owner.lastActionKind,now-(Number(owner.lastActionAt)||0),owner.awakened,owner.domainType,owner.domainTimer)){reject();return}
  const activeOwned=Array.from(this.projectiles.values()).filter(p=>p&&p.ownerId===ownerId).length;
  if(activeOwned>=18){reject();return}
  const launchKey=ownerId+":"+move;
  if(now-(this.lastProjectileAt.get(launchKey)||0)<75){reject();return}
  const x=Number(payload.x),y=Number(payload.y);let vx=Number(payload.vx),vy=Number(payload.vy);
  const golden=payload.golden===true&&kind==="trashCan"&&owner.character==="trashman"&&owner.domainType==="trash"&&owner.domainTimer>0&&move==="trashManFlyingCan";
  const domainBound=payload.domainBound===true&&golden;
  const rideVariant=payload.rideVariant===true&&kind==="tenNue"&&owner.character==="ten"&&move==="megumiNue";
  if(![x,y,vx,vy].every(Number.isFinite)||!clientId){reject();return}
  const projectileSpeed=Math.hypot(vx,vy);
  if(projectileSpeed>36){const speedScale=36/projectileSpeed;vx*=speedScale;vy*=speedScale}
  const id=ownerId+":"+clientId;if(this.projectiles.has(id)){reject();return}
  this.lastProjectileAt.set(launchKey,now);
  // No move-slot, projectile-speed, spawn-distance, or per-skill anti-cheat rejection.
  const aimX=clamp(Number(payload.aimX)||owner.aimX||owner.x,45,WORLD_WIDTH-45),aimY=clamp(Number(payload.aimY)||owner.aimY||owner.y,45,WORLD_HEIGHT-45);
  let targetId=String(payload.targetId||"");
  if(!this.state.players.has(targetId)||targetId===ownerId||this.state.players.get(targetId)?.dead){
   targetId="";let best=Infinity;
   for(const [otherId,other] of this.state.players){if(otherId===ownerId||other.dead)continue;const d=Math.hypot(other.x-aimX,other.y-aimY);if(d<best){best=d;targetId=otherId}}
  }
  const projectile={id,clientId,ownerId,move,x:clamp(x,35,WORLD_WIDTH-35),y:clamp(y,35,WORLD_HEIGHT-35),vx,vy,speed:Math.hypot(vx,vy),r:clamp(Number(payload.r)||18,5,kind==="gojoPurple"?154:38),hitRadius:clamp(Number(payload.hitRadius)||clamp(Number(payload.r)||18,5,38),5,kind==="gojoPurple"?160:70),life:clamp(Number(payload.life)||1.2,.08,kind==="blueMax"?6:5),travelled:0,attachDoors:false,maxDistance:Math.min(profile.range,clamp(Number(payload.maxDistance)||profile.range,100,profile.range)),profile,damage:combatHitDamageLimit(owner.character,move,owner.awakened),hitStun:({trashCan:.78,trashJunk:.38,red:.38,fire:.8,blueMax:.28,redmax:.8,hollow:.9,gojoPurple:.9,tenNue:.95,bloodBomb:.6,bloodBombProjectile:.55,sukunaFireArrow:.32,soul:.38,bodyrepel:.38,pebble:.38,bloodBeam:.38,ball:.38})[kind]??profile.stun,knockbackScale:({trashCan:.78,trashJunk:.7,red:1,fire:.65,blueMax:0,redmax:.55,hollow:.7,gojoPurple:1,tenNue:1,soul:.7,bodyrepel:.7,pebble:.7,bloodBeam:.7,ball:.7})[kind]??0,knockback:({red:18,redmax:18,blueMax:.8,gojoPurple:15,hollow:15,bloodBomb:10,bloodBombProjectile:9,sukunaFireArrow:8})[kind]??0,unblockable:["trashCan","fire","blueMax","redmax","hollow","gojoPurple","tenNue","bloodBomb"].includes(kind),ignoreInvuln:["blueMax","gojoPurple"].includes(kind)||kind==="sukunaFireArrow",damageType:({trashCan:"projectile",trashJunk:"bullet",red:"explosion",fire:"explosion",blueMax:"melee",redmax:"explosion",hollow:"explosion",gojoPurple:"explosion",tenNue:"projectile",bloodBomb:"explosion",bloodBombProjectile:"melee",sukunaFireArrow:"explosion",soul:"bullet",bodyrepel:"bullet",pebble:"bullet",bloodBeam:"bullet",ball:"bullet"})[kind]||"projectile",blockedDamage:kind==="red"?6.25:combatHitDamageLimit(owner.character,move,owner.awakened)*.12,kind,color:/^#[0-9a-f]{6}$/i.test(String(payload.color||""))?String(payload.color):"#b8e8ff",blastRadius:kind==="redmax"?360:move==="hakariBall"?170:0,followSpeed:kind==="blueMax"?clamp(Number(payload.followSpeed)||950,200,1000):0,followAimX:kind==="blueMax"?clamp(Number(payload.followAimX)||aimX,45,WORLD_WIDTH-45):aimX,followAimY:kind==="blueMax"?clamp(Number(payload.followAimY)||aimY,45,WORLD_HEIGHT-45):aimY,phase:kind==="blueMax"?"forming":"active",phaseRemaining:kind==="blueMax"?.5:kind==="redmax"?clamp(Number(payload.phaseRemaining)||1.65,.05,3):0,phaseDuration:kind==="blueMax"?.5:kind==="redmax"?clamp(Number(payload.phaseDuration)||1.65,.05,3):0,phaseElapsed:kind==="redmax"?clamp(Number(payload.phaseElapsed)||0,0,3):0,activeDuration:kind==="blueMax"?3:3,collapseDuration:1,pullRadius:kind==="blueMax"?clamp(Number(payload.pullRadius)||420,180,600):0,pullForce:kind==="blueMax"?clamp(Number(payload.pullForce)||0.06,0.005,0.12):0,damageRadius:kind==="blueMax"?clamp(Number(payload.damageRadius)||165,40,240):0,hitAtByTarget:Object.create(null),aimX,aimY,targetId,nextTickAt:Date.now()+200,detonate:false,golden,domainBound,rideVariant,bounceCount:0};
  if(rideVariant){owner.moveX=0;owner.moveY=0;owner.vx=0;owner.vy=0}
  this.projectiles.set(id,projectile);
  this.broadcast("combat:projectile",{sessionId:ownerId,id:clientId,x:projectile.x,y:projectile.y,vx,vy,r:projectile.r,hitRadius:projectile.hitRadius,life:projectile.life,maxDistance:projectile.maxDistance,kind:projectile.kind,color:projectile.color,phase:projectile.phase,phaseRemaining:projectile.phaseRemaining,phaseDuration:projectile.phaseDuration,move,aimX:projectile.aimX,aimY:projectile.aimY,targetId:projectile.targetId,golden,domainBound,rideVariant});
 }
modifyProjectile(client,payload={}){
  const id=String(payload.id||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,32),projectile=this.projectiles.get(client.sessionId+":"+id);
  if(!projectile||projectile.ownerId!==client.sessionId||projectile.kind!=="ball")return;
  projectile.attachDoors=payload.attachDoors===true;
 }
 detonateProjectile(client,payload={}){
  const key=client.sessionId+":"+String(payload.id||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,32),projectile=this.projectiles.get(key);
  if(projectile&&projectile.ownerId===client.sessionId&&projectile.kind==="bloodBomb")projectile.detonate=true;
 }
 applyProjectileDamage(owner,target,damage,stun,push,angle,unblockable=false,ignoreInvuln=false,incomingType="projectile",blockedDamage=null,nonlethalBlock=false){
  if(!owner||!target||target.dead)return false;
  if(target.counterKind==="hakariGreenCounter"&&target.counterWindow>0&&this.resolveCounter(owner,target,incomingType))return false;
  if(!ignoreInvuln&&target.invuln>0)return false;
  if(this.resolveCounter(owner,target,incomingType))return false;
  if(this.breakHakariDoorTrap(target,"",Date.now())){
   damage=clamp(damage*1.5,0,250);
   if(Number.isFinite(Number(blockedDamage)))blockedDamage=clamp(Number(blockedDamage)*1.5,0,250);
  }
  if(target.tenDogActive){target.tenDogActive=false;target.tenDogCharges=0;target.tenDogTimer=0;}
  if(target.tenGardenTimer>0)target.tenGardenTimer=0;
  const fireArmor=Number(target.sukunaFireCast)>0;
  const jackpotProtected=this.consumeJackpotFuel(target,damage);
  const incoming=Math.atan2(owner.y-target.y,owner.x-target.x),guard=Math.atan2(Math.sin(incoming-target.face),Math.cos(incoming-target.face));
  const blocked=!unblockable&&target.block&&Math.abs(guard)<=1.18;
  if(blocked){
   const chip=Number.isFinite(Number(blockedDamage))?clamp(Number(blockedDamage),0,250):damage*.12;if(!jackpotProtected){const hpBefore=target.hp,hpAfter=Math.max(0,target.hp-chip);target.hp=nonlethalBlock?Math.max(1,hpAfter):hpAfter;if(target.hp<hpBefore)target.hpRegenWait=4.5}
   if(!target.awakened)target.meter=clamp(target.meter+damage*.12*AWAKEN_METER_GAIN_SCALE,0,100);
   target.stun=Math.max(target.stun,.0);target.invuln=.08;
  }else{
   if(!jackpotProtected){const hpBefore=target.hp;target.hp=Math.max(0,target.hp-damage);if(target.hp<hpBefore)target.hpRegenWait=4.5}if(!fireArmor)target.stun=Math.max(target.stun,stun);target.invuln=.12;
   if(!fireArmor&&push>0){target.vx=clamp((Number(target.vx)||0)+Math.cos(angle)*push,-60,60);target.vy=clamp((Number(target.vy)||0)+Math.sin(angle)*push,-60,60)}
   if(!target.awakened)target.meter=clamp(target.meter+damage*.42*AWAKEN_METER_GAIN_SCALE,0,100);
   if(!owner.awakened)owner.meter=clamp(owner.meter+damage*.58*AWAKEN_METER_GAIN_SCALE,0,100);
  }
  if(target.hp<=0)this.killPlayer(target,owner);
  return true;
 }
 createFireZone(owner,x,y,angle,now=Date.now()){
  if(!owner||owner.dead)return null;
  const id=owner.sessionId+":"+now+":"+Math.random().toString(36).slice(2,7);
  const zone={id,ownerId:owner.sessionId,x:clamp(x,55,WORLD_WIDTH-55),y:clamp(y,55,WORLD_HEIGHT-55),radius:270,life:5.8,nextTickAt:now+360,angle,seed:Math.random()*Math.PI*2};
  this.fireZones.set(id,zone);
  this.broadcast("combat:fire-zone",{sessionId:owner.sessionId,id,x:zone.x,y:zone.y,radius:zone.radius,life:zone.life,angle,seed:zone.seed,serverTime:now});
  for(const [targetId,target] of this.state.players){
   if(targetId===owner.sessionId||target.dead||distance(target,zone)>zone.radius)continue;
   const a=Math.atan2(target.y-zone.y,target.x-zone.x);
   this.applyProjectileDamage(owner,target,18,.32,0,a,true,true,"explosion");
  }
  return zone;
 }
 tickFireZones(dt,now=Date.now()){
  for(const [id,zone] of this.fireZones){
   const owner=this.state.players.get(zone.ownerId);
   if(!owner||owner.dead){this.fireZones.delete(id);this.broadcast("combat:fire-zone-end",{sessionId:zone.ownerId,id});continue}
   zone.life=Math.max(0,zone.life-dt);
   if(now>=zone.nextTickAt&&zone.life>0){
    zone.nextTickAt=now+360;
    for(const [targetId,target] of this.state.players){
     if(targetId===zone.ownerId||target.dead||distance(target,zone)>zone.radius)continue;
     const a=Math.atan2(target.y-zone.y,target.x-zone.x);
     this.applyProjectileDamage(owner,target,7.5,0,0,a,true,true,"explosion");
    }
   }
   if(zone.life<=0){this.fireZones.delete(id);this.broadcast("combat:fire-zone-end",{sessionId:zone.ownerId,id})}
  }
 }
 tickSukunaFireArrowCasts(now=Date.now()){
  for(const [ownerId,cast] of this.sukunaFireArrowCasts){
   const owner=this.state.players.get(ownerId);
   if(!owner||owner.dead||owner.character!=="vessel"||!owner.awakened||owner.stun>.04){
    this.sukunaFireArrowCasts.delete(ownerId);continue;
   }
   if(now<cast.launchAt)continue;
   this.sukunaFireArrowCasts.delete(ownerId);
   const angle=Number.isFinite(cast.angle)?cast.angle:owner.face;
   const x=clamp(owner.x+Math.cos(angle)*42,35,WORLD_WIDTH-35);
   const y=clamp(owner.y-23+Math.sin(angle)*42,35,WORLD_HEIGHT-35);
   const clientId="sfa-"+(++this.projectileSequence).toString(36);
   const id=ownerId+":"+clientId,profile=combatProfile("vessel","sukunaFireArrowCast",true);
   const projectile={id,clientId,ownerId,move:"sukunaFireArrowCast",x,y,vx:Math.cos(angle)*21,vy:Math.sin(angle)*21,speed:21,r:19,hitRadius:19,life:2.2,travelled:0,attachDoors:false,maxDistance:Math.min(980,profile.range),profile,damage:18,hitStun:.32,knockbackScale:1,knockback:8,unblockable:false,ignoreInvuln:true,damageType:"explosion",blockedDamage:2.16,kind:"sukunaFireArrow",color:"#ff8b37",aimX:owner.aimX,aimY:owner.aimY,targetId:"",nextTickAt:now+200,detonate:false,golden:false,domainBound:false,rideVariant:false,bounceCount:0};
   this.projectiles.set(id,projectile);
   this.broadcast("combat:projectile",{sessionId:ownerId,id:clientId,x,y,vx:projectile.vx,vy:projectile.vy,r:projectile.r,life:projectile.life,maxDistance:projectile.maxDistance,kind:projectile.kind,color:projectile.color,move:projectile.move,aimX:projectile.aimX,aimY:projectile.aimY,targetId:""});
  }
 }
 networkPing(client,payload={}){
  const sentAt=Number(payload&&payload.sentAt);
  if(!Number.isFinite(sentAt)||sentAt<=0)return;
  const metrics=CityRoom.performanceMetrics||{},delay=this.eventLoopDelay;
  const heapBytes=typeof process!=="undefined"&&typeof process.memoryUsage==="function"?process.memoryUsage().heapUsed:0;
  const eventLoopMean=delay&&Number.isFinite(delay.mean)?delay.mean/1e6:0;
  const eventLoopP99=delay&&typeof delay.percentile==="function"?delay.percentile(99)/1e6:0;
  client.send("network:pong",{sentAt,serverTime:Date.now(),players:this.state.players.size,projectiles:this.projectiles.size,fireZones:this.fireZones.size,tickAverageMs:Number(metrics.tickMsAverage)||0,tickMaxMs:Number(metrics.tickMsMax)||0,tickOverruns:Number(metrics.tickOverruns)||0,tickErrors:Number(metrics.tickErrors)||0,eventLoopMeanMs:eventLoopMean,eventLoopP99Ms:Number.isFinite(eventLoopP99)?eventLoopP99:0,heapUsedMB:heapBytes/1048576});
 }
 onDispose(){if(this.eventLoopDelay){this.eventLoopDelay.disable();this.eventLoopDelay=null}}
 resolvePurpleMaxProjectileClashes(dt,now=Date.now()){
  const blues=Array.from(this.projectiles.values()).filter(p=>p&&p.kind==="blueMax"&&(p.phase==="forming"||p.phase==="active")&&p.life>0);
  const reds=Array.from(this.projectiles.values()).filter(p=>p&&p.kind==="redmax"&&p.life>0);
  let best=null,bestGap=Infinity;
  for(const red of reds){
   const redOwner=this.state.players.get(red.ownerId);if(!redOwner||redOwner.dead)continue;
   const redStartX=red.x,redStartY=red.y;
   const redEndX=red.x+red.vx*60*dt,redEndY=red.y+red.vy*60*dt;
   for(const blue of blues){
    const blueOwner=this.state.players.get(blue.ownerId);if(!blueOwner||blueOwner.dead)continue;
    let blueEndX=blue.x,blueEndY=blue.y;
    if(blue.phase==="active"){
     const aimBlend=1-Math.exp(-dt*3.4);
     const followAimX=blue.followAimX+(blueOwner.aimX-blue.followAimX)*aimBlend;
     const followAimY=blue.followAimY+(blueOwner.aimY-blue.followAimY)*aimBlend;
     const dx=followAimX-blue.x,dy=followAimY-blue.y,len=Math.hypot(dx,dy)||1,step=Math.min(len,(blue.followSpeed||950)*dt);
     blueEndX=clamp(blue.x+dx/len*step,35,WORLD_WIDTH-35);
     blueEndY=clamp(blue.y+dy/len*step,35,WORLD_HEIGHT-35);
    }
    const relativeX=redStartX-blue.x,relativeY=redStartY-blue.y;
    const relativeVx=(redEndX-redStartX)-(blueEndX-blue.x),relativeVy=(redEndY-redStartY)-(blueEndY-blue.y);
    const denom=relativeVx*relativeVx+relativeVy*relativeVy;
    const t=denom>1e-8?clamp(-(relativeX*relativeVx+relativeY*relativeVy)/denom,0,1):0;
    const redX=redStartX+(redEndX-redStartX)*t,redY=redStartY+(redEndY-redStartY)*t;
    const blueX=blue.x+(blueEndX-blue.x)*t,blueY=blue.y+(blueEndY-blue.y)*t;
    const gap=Math.hypot(redX-blueX,redY-blueY);
    const hitRadius=Math.max(92,(Number(red.hitRadius)||Number(red.r)||16)+(Number(blue.hitRadius)||Number(blue.r)||30)+36);
    if(gap<=hitRadius&&gap<bestGap){
     const phaseDuration=Math.max(.001,Number(blue.phaseDuration)||.5);
     const phaseRemaining=Number.isFinite(Number(blue.phaseRemaining))?Number(blue.phaseRemaining):phaseDuration;
     const elapsed=clamp(phaseDuration-phaseRemaining,0,phaseDuration);
     const blueFrameIndex=blue.phase==="forming"?Math.min(19,Math.floor(clamp(elapsed/phaseDuration,0,.999999)*20)):20;
     bestGap=gap;best={red,blue,x:blueX,y:blueY,blueFrameIndex};
    }
   }
  }
  if(!best)return false;
  this.projectiles.delete(best.red.id);this.projectiles.delete(best.blue.id);
  this.lastPurpleMaxClash={redOwnerId:best.red.ownerId,blueOwnerId:best.blue.ownerId,expiresAt:now+1800};
  for(const target of this.state.players.values()){
   if(target.blueMaxSuckedBy===best.blue.ownerId)target.blueMaxSuckedBy="";
  }
  const eventId="purple-max-"+(++this.purpleMaxSequence);
  this.broadcast("combat:purple-max-clash",{
   eventId,x:best.x,y:best.y,
   redSessionId:best.red.ownerId,redProjectileId:best.red.clientId,
   blueSessionId:best.blue.ownerId,blueProjectileId:best.blue.clientId,
   bluePhase:best.blue.phase,bluePhaseDuration:best.blue.phaseDuration,
   bluePhaseRemaining:best.blue.phaseRemaining,blueFrameIndex:best.blueFrameIndex,serverTime:now
  });
  return true;
 }
 purpleMaxKnockout(client,payload={}){
  const clash=this.lastPurpleMaxClash,now=Date.now(),ownerId=client.sessionId,targetId=String(payload.targetId||"");
  if(!clash||now>clash.expiresAt||ownerId!==clash.redOwnerId)return false;
  const owner=this.state.players.get(ownerId),target=this.state.players.get(targetId);
  if(!owner||owner.dead||owner.character!=="honored"||!target||target===owner||target.dead)return false;
  this.killPlayer(target,owner);
  return true;
 }
 tickProjectiles(dt,now=Date.now()){
  this.resolvePurpleMaxProjectileClashes(dt,now);
  const end=(p,event="combat:projectile-end",extra={})=>{
   this.projectiles.delete(p.id);
   this.broadcast(event,{sessionId:p.ownerId,id:p.clientId,x:p.x,y:p.y,...extra});
  };
  const hurt=(owner,target,damage,stun,push,angle,unblockable=false,ignoreInvuln=false,incomingType="projectile",blockedDamage=null)=>this.applyProjectileDamage(owner,target,damage,stun,push,angle,unblockable,ignoreInvuln,incomingType,blockedDamage);
  const explodeHakariBall=(p,x=p.x,y=p.y)=>{
   const owner=this.state.players.get(p.ownerId);if(!owner)return;
   const radius=clamp(Number(p.blastRadius)||170,80,220);
   for(const [targetId,target] of this.state.players){
    if(targetId===p.ownerId||target.dead||target.vehicleId)continue;
    const distance=Math.hypot(target.x-x,target.y-y);
    if(distance>radius+23)continue;
    const angle=Math.atan2(target.y-y,target.x-x),falloff=clamp(1-distance/radius*.28,.72,1);
    hurt(owner,target,(Number(p.damage)||9.5)*falloff,.45,13,angle,false,false,"explosion",p.blockedDamage);
   }
  };
  const explodeRed=(p,x=p.x,y=p.y)=>{
   const owner=this.state.players.get(p.ownerId);if(!owner)return;
   const radius=203;
   for(const [targetId,target] of this.state.players){
    if(targetId===p.ownerId||target.dead||target.vehicleId||Math.hypot(target.x-x,target.y-y)>radius+23)continue;
    const angle=Math.atan2(target.y-y,target.x-x);
    this.applyProjectileDamage(owner,target,12.5,.38,18,angle,false,false,"explosion",6.25,true);
   }
  };
  const explodeRedMax=(p,x=p.x,y=p.y)=>{
   const owner=this.state.players.get(p.ownerId);if(!owner)return;
   const radius=clamp(Number(p.blastRadius)||360,60,420);
   for(const [targetId,target] of this.state.players){
    if(targetId===p.ownerId||target.dead||target.vehicleId)continue;
    const distance=Math.hypot(target.x-x,target.y-y);
    if(distance>radius+23)continue;
    const angle=Math.atan2(target.y-y,target.x-x),falloff=clamp(1-distance/radius*.42,.58,1);
    hurt(owner,target,(Number(p.damage)||30)*falloff,.8,18,angle,true,false,"explosion",p.blockedDamage);
   }
  };
  for(const [id,p] of this.projectiles){
   const owner=this.state.players.get(p.ownerId);
   if(!owner||owner.dead){end(p);continue}
   const from={x:p.x,y:p.y};
   let target=this.state.players.get(p.targetId);
   if(!target||target.dead||target===owner){
    target=null;let best=Infinity;
    for(const [targetId,candidate] of this.state.players){if(targetId===p.ownerId||candidate.dead)continue;const d=Math.hypot(candidate.x-p.aimX,candidate.y-p.aimY);if(d<best){best=d;target=candidate;p.targetId=targetId}}
   }
   if(p.kind==="blueMax"){
    p.life=Math.max(0,p.life-dt);p.phaseRemaining=Math.max(0,(p.phaseRemaining||0)-dt);
    if(p.phase==="forming"){
     if(p.phaseRemaining<=0){p.phase="active";p.phaseRemaining=p.activeDuration||3;p.phaseDuration=p.activeDuration||3;p.nextTickAt=now+120}
    }else if(p.phase==="active"){
     const aimBlend=1-Math.exp(-dt*3.4);p.followAimX+=(owner.aimX-p.followAimX)*aimBlend;p.followAimY+=(owner.aimY-p.followAimY)*aimBlend;const dx=p.followAimX-p.x,dy=p.followAimY-p.y,len=Math.hypot(dx,dy)||1,step=Math.min(len,(p.followSpeed||950)*dt);
     p.x=clamp(p.x+dx/len*step,35,WORLD_WIDTH-35);p.y=clamp(p.y+dy/len*step,35,WORLD_HEIGHT-35);p.travelled+=step;
     for(const [targetId,candidate] of this.state.players){
      if(targetId===p.ownerId||candidate.dead||candidate.vehicleId)continue;
      const dx=p.x-candidate.x,dy=p.y+23-candidate.y,gap=Math.hypot(dx,dy);
      const pullRadius=p.pullRadius||420;
      if(gap>=pullRadius){
       if(candidate.blueMaxSuckedBy===p.ownerId)candidate.blueMaxSuckedBy="";
       continue;
      }
      if(candidate.blueSuckedBy&&candidate.blueSuckedBy!==p.ownerId)continue;
      if(candidate.blueMaxSuckedBy&&candidate.blueMaxSuckedBy!==p.ownerId)continue;
      candidate.blueMaxSuckedBy=p.ownerId;
      if(gap<(p.damageRadius||165)&&now>=(Number(p.hitAtByTarget[targetId])||0)){
       p.hitAtByTarget[targetId]=now+200;
       hurt(owner,candidate,p.damage,p.hitStun,0,Math.atan2(dy,dx),p.unblockable,p.ignoreInvuln,p.damageType,p.blockedDamage);
      }
     }
     if(p.phaseRemaining<=0){
      p.phase="collapse";p.phaseRemaining=p.collapseDuration||1;p.phaseDuration=p.collapseDuration||1;
      if(!p.blastDone){
       p.blastDone=true;
       const blastRadius=275;
       for(const [targetId,candidate] of this.state.players){
        if(candidate.blueMaxSuckedBy===p.ownerId){candidate.blueMaxSuckedBy="";candidate.vx=0;candidate.vy=0}
        if(targetId===p.ownerId||candidate.dead||candidate.vehicleId)continue;
        const dx=candidate.x-p.x,dy=candidate.y-23-p.y,gap=Math.hypot(dx,dy);
        if(gap>blastRadius+23)continue;
        const angle=gap>1?Math.atan2(dy,dx):(Number.isFinite(owner.face)?owner.face:0),falloff=1-clamp(gap/blastRadius,0,1),push=18+14*falloff;
        hurt(owner,candidate,18,.48,push,angle,true,true,"explosion",2.16);
        // Release the target with immediate displacement and outward velocity.
        const launchDistance=14+10*falloff;
        candidate.x=clamp(candidate.x+Math.cos(angle)*launchDistance,45,WORLD_WIDTH-45);
        candidate.y=clamp(candidate.y+Math.sin(angle)*launchDistance,45,WORLD_HEIGHT-45);
        candidate.vx=clamp(Math.cos(angle)*push,-60,60);
        candidate.vy=clamp(Math.sin(angle)*push,-60,60);
        candidate.moveX=0;candidate.moveY=0;candidate.stun=Math.max(candidate.stun,.48);
       }
      }
     }
    }else if(p.phase==="collapse"){
     if(p.phaseRemaining<=0||p.life<=0){end(p);continue}
    }
    continue;
   }else if(p.kind==="gojoPurple"){
    const stepX=p.vx*60*dt,stepY=p.vy*60*dt;p.x+=stepX;p.y+=stepY;p.travelled+=Math.hypot(stepX,stepY);p.life-=dt;
    for(const [targetId,candidate] of this.state.players){
     if(targetId===p.ownerId||candidate.dead||candidate.vehicleId||p.hitAtByTarget[targetId])continue;
     if(pointSegmentDistance(candidate,from,p)>(p.hitRadius||p.r)+23)continue;
     p.hitAtByTarget[targetId]=true;
     const angle=Math.atan2(stepY,stepX);
     hurt(owner,candidate,70,.9,15,angle,true,true,"explosion",0);
    }
   }else if(p.kind==="hollow"||p.kind==="tenNue"){
    if(target){
     const dx=target.x-p.x,dy=target.y-p.y,len=Math.hypot(dx,dy)||1,speed=p.speed||Math.hypot(p.vx,p.vy)||17,turn=clamp(dt*(p.kind==="hollow"?1.35:p.kind==="tenNue"?2.8:2.1),0,1);
     p.vx+=(dx/len*speed-p.vx)*turn;p.vy+=(dy/len*speed-p.vy)*turn;
    }
    const sx=p.vx*60*dt,sy=p.vy*60*dt;p.x+=sx;p.y+=sy;p.travelled+=Math.hypot(sx,sy);p.life-=dt;
    if(p.rideVariant){
     if(owner.stun>.04){p.rideVariant=false;owner.vx=p.vx*.35;owner.vy=p.vy*.35}
     else{owner.moveX=0;owner.moveY=0;owner.x=clamp(p.x-Math.cos(Math.atan2(p.vy,p.vx))*30,45,WORLD_WIDTH-45);owner.y=clamp(p.y-Math.sin(Math.atan2(p.vy,p.vx))*30,45,WORLD_HEIGHT-45);owner.jump=Math.max(owner.jump,.55);owner.vx=0;owner.vy=0}
    }
   }else if(p.kind==="bloodBomb"){
    const aimX=Number(owner.aimX)||p.aimX,aimY=Number(owner.aimY)||p.aimY;
    const dx=aimX-p.x,dy=aimY-p.y,len=Math.hypot(dx,dy)||1,step=Math.min(len,220*dt);
    p.x+=dx/len*step;p.y+=dy/len*step;p.travelled+=step;p.life-=dt;
    if(p.detonate||p.life<=0){
     for(const [targetId,candidate] of this.state.players){
      if(targetId===p.ownerId||candidate.dead||distance(candidate,p)>165)continue;
      const angle=Math.atan2(candidate.y-p.y,candidate.x-p.x);
      hurt(owner,candidate,p.damage,p.hitStun,p.knockback||p.speed*p.knockbackScale,angle,p.unblockable,p.ignoreInvuln,p.damageType,p.blockedDamage);
     }
     end(p,"combat:projectile-explode");continue;
    }
   }else{
    const sx=p.vx*60*dt,sy=p.vy*60*dt;p.x+=sx;p.y+=sy;p.travelled+=Math.hypot(sx,sy);p.life-=dt;
   }
   if(p.kind==="redmax")p.phaseRemaining=Math.max(0,(Number(p.phaseRemaining)||0)-dt);
   else if(p.kind!=="gojoPurple"){p.vx*=Math.pow(.993,dt*60);p.vy*=Math.pow(.993,dt*60);}
   if(p.kind==="ball"&&p.move!=="hakariBall"){
    if(p.x<12||p.x>WORLD_WIDTH-12){p.vx*=-1;p.x=clamp(p.x,12,WORLD_WIDTH-12);p.life-=.25}
    if(p.y<12||p.y>WORLD_HEIGHT-12){p.vy*=-1;p.y=clamp(p.y,12,WORLD_HEIGHT-12);p.life-=.25}
   }
   if(p.domainBound){
    if(owner.domainType!=="trash"||owner.domainTimer<=0){end(p);continue}
    const dx=p.x-owner.domainX,dy=p.y-owner.domainY,d=Math.hypot(dx,dy)||1,limit=Math.max(80,(owner.domainRadius||430)-p.r);
    if(d>limit){
     const nx=dx/d,ny=dy/d,dot=p.vx*nx+p.vy*ny;
     p.vx-=2*dot*nx;p.vy-=2*dot*ny;p.x=owner.domainX+nx*(limit-3);p.y=owner.domainY+ny*(limit-3);p.bounceCount++;
    }
   }
   if(p.kind!=="sukunaFireArrow"&&p.kind!=="gojoPurple"&&isBlockedByBuilding(p,this.activeBuildings,Math.max(7,p.r*.65))){
    if(p.kind==="red"){explodeRed(p);end(p,"combat:projectile-explode")}
    else if(p.kind==="redmax"){explodeRedMax(p);end(p,"combat:projectile-explode")}
    else if(p.move==="hakariBall"){explodeHakariBall(p);end(p,"combat:projectile-explode")}
    else end(p);
    continue;
   }
   if(p.kind==="sukunaFireArrow"){
    let hitTarget=null,hitTargetId="";
    for(const [targetId,candidate] of this.state.players){
     if(targetId===p.ownerId||candidate.dead||candidate.vehicleId)continue;
     if(pointSegmentDistance(candidate,from,p)<=p.r+23){hitTarget=candidate;hitTargetId=targetId;break}
    }
    if(hitTarget||p.life<=0||p.travelled>=p.maxDistance){
     const x=hitTarget?hitTarget.x:p.x,y=hitTarget?hitTarget.y:p.y;
     this.createFireZone(owner,x,y,Math.atan2(p.vy,p.vx),now);
     end(p,"combat:projectile-impact",{targetId:hitTargetId});
     continue;
    }
   }else if(p.kind!=="blueMax"&&p.kind!=="bloodBomb"&&p.kind!=="gojoPurple"){
    let hitTarget=null,hitId="";
    for(const [targetId,candidate] of this.state.players){
     if(targetId===p.ownerId||candidate.dead||candidate.vehicleId||(candidate.invuln>0&&p.kind!=="red"))continue;
     if(pointSegmentDistance(candidate,from,p)<=(p.kind==="red"||p.kind==="redmax"||p.move==="hakariBall"?(p.hitRadius||p.r):p.r)+23){hitTarget=candidate;hitId=targetId;break}
    }
    if(hitTarget){
     const angle=Math.atan2(p.y-from.y,p.x-from.x);
     if(p.move==="hakariBall"){
      explodeHakariBall(p,p.x,p.y);
      end(p,"combat:projectile-explode",{targetId:hitId});
      continue;
     }
     if(p.kind==="red"){
      explodeRed(p,p.x,p.y);
      end(p,"combat:projectile-explode",{targetId:hitId});
      continue;
     }
     if(p.kind==="redmax"){
      explodeRedMax(p,p.x,p.y);
      end(p,"combat:projectile-explode",{targetId:hitId});
      continue;
     }
     if(p.kind==="bloodBombProjectile"){
      let hitAny=false;
      for(const [candidateId,candidate] of this.state.players){
       if(candidateId===p.ownerId||candidate.dead||candidate.vehicleId||candidate.invuln>0||distance(candidate,p)>120+23)continue;
       const blastAngle=Math.atan2(candidate.y-p.y,candidate.x-p.x);
       hurt(owner,candidate,p.damage,p.hitStun,p.knockback||9,blastAngle,p.unblockable,p.ignoreInvuln,p.damageType,p.blockedDamage);
       hitAny=true;
      }
      if(!hitAny)hurt(owner,hitTarget,p.damage,p.hitStun,p.knockback||9,angle,p.unblockable,p.ignoreInvuln,p.damageType,p.blockedDamage);
     }else{
      hurt(owner,hitTarget,p.damage*(p.kind==="redmax"?clamp(1-p.travelled/(p.maxDistance||900)*.75,.25,1):1),p.hitStun,p.knockback||p.speed*p.knockbackScale,angle,p.unblockable,p.ignoreInvuln,p.damageType,p.blockedDamage);
      if(p.kind==="ball"&&p.attachDoors){
       this.applyProjectileDamage(owner,hitTarget,3,.45,0,angle,false,true,"melee",.36);
       hitTarget.vy-=3;
       this.broadcast("combat:door-trap",{sessionId:p.ownerId,x:hitTarget.x,y:hitTarget.y,life:1.25});
      }
     }
     end(p,"combat:projectile-hit",{targetId:hitId});continue;
    }
   }
   if(p.life<=0||p.travelled>=p.maxDistance||p.x<20||p.y<20||p.x>WORLD_WIDTH-20||p.y>WORLD_HEIGHT-20){
    if(p.kind==="red"){p.x=clamp(p.x,25,WORLD_WIDTH-25);p.y=clamp(p.y,25,WORLD_HEIGHT-25);explodeRed(p);end(p,"combat:projectile-explode")}
    else if(p.kind==="redmax"){p.x=clamp(p.x,25,WORLD_WIDTH-25);p.y=clamp(p.y,25,WORLD_HEIGHT-25);explodeRedMax(p);end(p,"combat:projectile-explode")}
    else if(p.move==="hakariBall"){p.x=clamp(p.x,25,WORLD_WIDTH-25);p.y=clamp(p.y,25,WORLD_HEIGHT-25);explodeHakariBall(p);end(p,"combat:projectile-explode")}
    else end(p);
    continue;
   }
  }
  if(now-this.projectileBatchAt>=PROJECTILE_STATE_BROADCAST_INTERVAL_MS){
   this.projectileBatchAt=now;
   const live=Array.from(this.projectiles.values(),p=>({sessionId:p.ownerId,id:p.clientId,x:p.x,y:p.y,vx:p.vx,vy:p.vy,life:p.life,travelled:p.travelled,phase:p.phase,phaseRemaining:p.phaseRemaining,phaseDuration:p.phaseDuration,serverTime:now}));
   if(live.length)this.broadcast("combat:projectile-state",{projectiles:live,serverTime:now});
  }
 }
 endAwakening(p){
  if(!p)return;
  const hadJackpot=!!p.jackpot;
  p.awakened=false;p.awakeMode="";p.awakeFuel=0;p.awakeFuelDrainRate=0;p.jackpot=false;
  p.domainStunGuaranteed=false;p.domainType="";p.domainRequestType="";p.domainTimer=0;p.domainWindup=0;p.domainWindupStart=0;p.domainDuration=0;p.domainRadius=0;p.domainCastAt=0;
  if(hadJackpot){p.meter=Math.min(100,(40+(p.consecutiveJackpots||0)*25)*AWAKEN_METER_GAIN_SCALE);p.consecutiveJackpots=(p.consecutiveJackpots||0)+1}
  else if(p.character==="restless")p.consecutiveJackpots=0;
 }
 consumeJackpotFuel(target,amount){
  if(!target||!target.jackpot)return false;
  target.awakeFuel=Math.max(0,(target.awakeFuel||0)-Math.max(0,Number(amount)||0)/3.33);
  if(target.awakeFuel<=0)this.endAwakening(target);
  return !!target.jackpot;
 }
 awakenPlayer(client){
  const p=this.state.players.get(client.sessionId);if(!p||p.dead||p.awakened||p.meter<100)return;
  p.awakened=true;p.meter=0;p.awakeFuel=100;p.jackpot=false;p.awakeFuelDrainRate=100/(p.character==="restless"?121.25:60);
  p.awakeMode=({honored:"sixeyes",vessel:"king",restless:"gamble",ten:"insanity",perfection:"essence",todo:"memories",yuta:"trueLove",trashman:"trashstorm",choso:"brother"})[p.character]||"";
  p.hp=Math.min(p.maxHp,p.hp+(p.character==="vessel"?45:p.character==="honored"||p.character==="yuta"?25:15));
  if(p.character==="restless"){
   p.domainType="hakari";p.domainRequestType="hakari";p.domainWindup=1.05;p.domainWindupStart=1.05;p.domainDuration=120;p.domainTimer=0;p.domainRadius=Math.hypot(WORLD_WIDTH,WORLD_HEIGHT);p.domainX=p.x;p.domainY=p.y;
   p.domainStunGuaranteed=Array.from(this.state.players.values()).some(q=>q!==p&&!q.dead&&distance(p,q)<600);
  }
 }
 resolveCounter(attacker,defender,incomingType="melee",attackerId="",defenderId=""){
  const kind=defender.counterKind;
  if(!kind||defender.counterWindow<=0)return false;
  const incomingAngle=Math.atan2(attacker.y-defender.y,attacker.x-defender.x),facing=Math.atan2(Math.sin(incomingAngle-defender.face),Math.cos(incomingAngle-defender.face));
  if(kind!=="hakariGreenCounter"&&Math.abs(facing)>(kind==="gojoTwofoldCounter"?1.42:1.18))return false;
  const projectile=["bullet","projectile"].includes(incomingType),dx=attacker.x-defender.x,dy=attacker.y-defender.y,d=Math.hypot(dx,dy)||1,nx=dx/d,ny=dy/d;
  const hurt=(target,amount,stun,push,directionX=nx,directionY=ny)=>{if(!this.consumeJackpotFuel(target,amount)){const hpBefore=target.hp;target.hp=Math.max(0,target.hp-amount);if(target.hp<hpBefore)target.hpRegenWait=4.5}target.stun=Math.max(target.stun,stun);target.invuln=Math.max(target.invuln,.12);target.vx=clamp((Number(target.vx)||0)+directionX*push,-60,60);target.vy=clamp((Number(target.vy)||0)+directionY*push,-60,60);if(target.hp<=0)this.killPlayer(target,defender)};
  defender.counterKind="";defender.counterWindow=0;
  if(kind==="sukunaCleaveCounter"&&(projectile||incomingType==="domain"||d>220))return false;
  if(kind==="yutaOutburst"){defender.invuln=Math.max(defender.invuln,.5);if(!projectile){attacker.stun=Math.max(attacker.stun,.48);attacker.vx=clamp((Number(attacker.vx)||0)-nx*11,-60,60);attacker.vy=clamp((Number(attacker.vy)||0)-ny*11,-60,60)}return true}
  if(kind==="trashSwap"){defender.invuln=Math.max(defender.invuln,.48);defender.x=clamp(attacker.x+nx*68,45,WORLD_WIDTH-45);defender.y=clamp(attacker.y+ny*68,45,WORLD_HEIGHT-45);hurt(attacker,8,.72,12);return true}
  if(kind==="sukunaCleaveCounter"){
   if(projectile||incomingType==="domain"||d>220||!attackerId||!defenderId||attacker.grabbedBy)return false;
   defender.invuln=Math.max(defender.invuln,1.15);const gap=Math.max(0,d-68),step=Math.min(gap,110);
   defender.x=clamp(defender.x+nx*step,45,WORLD_WIDTH-45);defender.y=clamp(defender.y+ny*step,45,WORLD_HEIGHT-45);
   attacker.grabbedBy=defenderId;attacker.grabKind="sukunaFlurry";attacker.grabRemaining=1;attacker.grabDuration=1;attacker.grabTick=.095;attacker.grabTickInterval=.095;attacker.grabTickDamage=1.6;attacker.grabFinishDamage=8;attacker.grabKnockback=18;attacker.motionName="captured_sukunaFlurry";attacker.motionProgress=0;attacker.motionDuration=1;attacker.attackAnim=1;attacker.attackType="grab";attacker.block=false;attacker.invuln=0;attacker.stun=1.2;
   defender.activeGrabTarget=attackerId;defender.grabKind="sukunaFlurry";defender.motionName="sukunaFlurry";defender.motionProgress=0;defender.motionDuration=1;defender.attackAnim=1;defender.attackType="grab";return true;
  }
  if(kind==="hakariGreenCounter"){
   defender.invuln=Math.max(defender.invuln,.88);defender.stun=0;defender.block=false;defender.vx=0;defender.vy=0;defender.rooted=0;
   attacker.counterKind="";attacker.counterWindow=0;attacker.block=false;attacker.invuln=0;attacker.stun=Math.max(attacker.stun,.62);attacker.rooted=Math.max(attacker.rooted||0,.62);attacker.vx=0;attacker.vy=0;attacker.motionName="";attacker.motionProgress=0;attacker.motionDuration=1;attacker.attackAnim=0;attacker.attackType="";
   let resolvedAttackerId=attackerId,resolvedDefenderId=defenderId;if(!resolvedAttackerId||!resolvedDefenderId){for(const [playerId,player] of this.state.players){if(player===attacker)resolvedAttackerId=playerId;if(player===defender)resolvedDefenderId=playerId}}
   if(resolvedAttackerId&&resolvedDefenderId){
    const started=Date.now();defender.motionName="hakariCounterDoors";defender.motionProgress=0;defender.motionDuration=.28;defender.motionStartedAt=started;defender.attackAnim=.28;defender.attackType="skill";
    this.broadcast("combat:counter",{kind:"hakariGreenCounter",attackerId:resolvedAttackerId,defenderId:resolvedDefenderId,serverTime:started});
    setTimeout(()=>{
     const doorDefender=this.state.players.get(resolvedDefenderId),doorAttacker=this.state.players.get(resolvedAttackerId);if(!doorDefender||!doorAttacker||doorDefender.dead||doorAttacker.dead)return;
     const punchAngle=Math.atan2(doorAttacker.y-doorDefender.y,doorAttacker.x-doorDefender.x);doorDefender.face=punchAngle;doorDefender.motionName="hakariGreenCounterPunch";doorDefender.motionProgress=0;doorDefender.motionDuration=.42;doorDefender.motionStartedAt=Date.now();doorDefender.attackAnim=.42;doorDefender.attackType="skill";doorAttacker.stun=Math.max(doorAttacker.stun,.62);doorAttacker.rooted=Math.max(doorAttacker.rooted||0,.62);doorAttacker.vx=0;doorAttacker.vy=0;
     setTimeout(()=>{
      const finishDefender=this.state.players.get(resolvedDefenderId),finishAttacker=this.state.players.get(resolvedAttackerId);if(!finishDefender||!finishAttacker||finishDefender.dead||finishAttacker.dead)return;
      const finalDx=finishAttacker.x-finishDefender.x,finalDy=finishAttacker.y-finishDefender.y,finalLength=Math.hypot(finalDx,finalDy)||1;finishAttacker.counterKind="";finishAttacker.counterWindow=0;finishAttacker.block=false;finishAttacker.invuln=0;finishAttacker.rooted=Math.max(finishAttacker.rooted||0,.78);
      hurt(finishAttacker,11,.78,14,finalDx/finalLength,finalDy/finalLength);
     },160);
    },280);
   }
   return true;
  }
  if(kind==="door"){if(incomingType!=="melee")return projectile;hurt(attacker,6.5,.6,8.5);return true}
  if(kind==="manji"){
   defender.invuln=Math.max(defender.invuln,.72);defender.stun=0;defender.block=false;defender.vx=0;defender.vy=0;
   attacker.counterKind="";attacker.counterWindow=0;attacker.block=false;attacker.invuln=0;
   attacker.stun=Math.max(attacker.stun,.42);attacker.vx=0;attacker.vy=0;attacker.motionName="";attacker.motionProgress=0;attacker.motionDuration=1;attacker.attackAnim=0;attacker.attackType="";
   let resolvedAttackerId=attackerId,resolvedDefenderId=defenderId;
   if(!resolvedAttackerId||!resolvedDefenderId){
    for(const [playerId,player] of this.state.players){
     if(player===attacker)resolvedAttackerId=playerId;
     if(player===defender)resolvedDefenderId=playerId;
    }
   }
   if(resolvedAttackerId&&resolvedDefenderId){
    const started=Date.now();
    defender.motionName="yujiManjiBlock";defender.motionProgress=0;defender.motionDuration=.2;defender.motionStartedAt=started;defender.attackAnim=.2;defender.attackType="skill";
    this.broadcast("combat:counter",{kind:"manji",attackerId:resolvedAttackerId,defenderId:resolvedDefenderId,serverTime:started});
    setTimeout(()=>{
     const currentDefender=this.state.players.get(resolvedDefenderId),currentAttacker=this.state.players.get(resolvedAttackerId);
     if(!currentDefender||!currentAttacker||currentDefender.dead||currentAttacker.dead)return;
     const strikeAngle=Math.atan2(currentAttacker.y-currentDefender.y,currentAttacker.x-currentDefender.x);
     currentDefender.face=strikeAngle;currentDefender.motionName="yujiManjiCounter";currentDefender.motionProgress=0;currentDefender.motionDuration=.3;currentDefender.motionStartedAt=Date.now();currentDefender.attackAnim=.3;currentDefender.attackType="skill";
     currentAttacker.stun=Math.max(currentAttacker.stun,.22);currentAttacker.vx=0;currentAttacker.vy=0;
     setTimeout(()=>{
      const finishDefender=this.state.players.get(resolvedDefenderId),finishAttacker=this.state.players.get(resolvedAttackerId);
      if(!finishDefender||!finishAttacker||finishDefender.dead||finishAttacker.dead)return;
      const finalDx=finishAttacker.x-finishDefender.x,finalDy=finishAttacker.y-finishDefender.y,finalLength=Math.hypot(finalDx,finalDy)||1;
      hurt(finishAttacker,8.5,.68,10,finalDx/finalLength,finalDy/finalLength);
     },110);
    },170);
   }
   return true;
  }
  if(kind==="gojoTwofoldCounter"){
    defender.invuln=Math.max(defender.invuln,.8);defender.stun=0;defender.block=false;defender.vx=0;defender.vy=0;
    attacker.counterKind="";attacker.counterWindow=0;attacker.block=false;attacker.invuln=0;
    attacker.stun=Math.max(attacker.stun,.42);attacker.vx=0;attacker.vy=0;attacker.motionName="";attacker.motionProgress=0;attacker.motionDuration=1;attacker.attackAnim=0;attacker.attackType="";
    let resolvedAttackerId=attackerId,resolvedDefenderId=defenderId;
    if(!resolvedAttackerId||!resolvedDefenderId){
     for(const [playerId,player] of this.state.players){
      if(player===attacker)resolvedAttackerId=playerId;
      if(player===defender)resolvedDefenderId=playerId;
     }
    }
    if(resolvedAttackerId&&resolvedDefenderId){
     const started=Date.now();
     // Stage 1: Gojo's quick jab replaces only Yuji's block.
     defender.motionName="gojoCounterJab";defender.motionProgress=0;defender.motionDuration=.24;defender.motionStartedAt=started;defender.attackAnim=.24;defender.attackType="skill";
     this.broadcast("combat:counter",{kind:"gojoTwofoldCounter",attackerId:resolvedAttackerId,defenderId:resolvedDefenderId,serverTime:started});
     setTimeout(()=>{
      const jabDefender=this.state.players.get(resolvedDefenderId),jabAttacker=this.state.players.get(resolvedAttackerId);
      if(!jabDefender||!jabAttacker||jabDefender.dead||jabAttacker.dead)return;
      hurt(jabAttacker,2.5,.14,0);
     },120);
     // Stage 2: Yuji's shared Manji punch, shortened without changing its hand or pose.
     setTimeout(()=>{
      const currentDefender=this.state.players.get(resolvedDefenderId),currentAttacker=this.state.players.get(resolvedAttackerId);
      if(!currentDefender||!currentAttacker||currentDefender.dead||currentAttacker.dead)return;
      const strikeAngle=Math.atan2(currentAttacker.y-currentDefender.y,currentAttacker.x-currentDefender.x);
      currentDefender.face=strikeAngle;currentDefender.motionName="yujiManjiCounter";currentDefender.motionProgress=0;currentDefender.motionDuration=.42;currentDefender.motionStartedAt=Date.now();currentDefender.attackAnim=.42;currentDefender.attackType="skill";
      currentAttacker.counterKind="";currentAttacker.counterWindow=0;currentAttacker.block=false;currentAttacker.invuln=0;
      currentAttacker.stun=Math.max(currentAttacker.stun,.24);currentAttacker.vx=0;currentAttacker.vy=0;
      setTimeout(()=>{
       const finishDefender=this.state.players.get(resolvedDefenderId),finishAttacker=this.state.players.get(resolvedAttackerId);
       if(!finishDefender||!finishAttacker||finishDefender.dead||finishAttacker.dead)return;
       const finalDx=finishAttacker.x-finishDefender.x,finalDy=finishAttacker.y-finishDefender.y,finalLength=Math.hypot(finalDx,finalDy)||1;
       finishAttacker.counterKind="";finishAttacker.counterWindow=0;finishAttacker.block=false;finishAttacker.invuln=0;
       hurt(finishAttacker,8.5,.68,10,finalDx/finalLength,finalDy/finalLength);
      },270);
     },260);
    }
    return true;
   }
   if(kind==="manji"){defender.invuln=Math.max(defender.invuln,.72);hurt(attacker,8.5,.68,10);return true}
  if(kind==="todoDream"){defender.invuln=Math.max(defender.invuln,.45);hurt(attacker,13,.8,12);return true}
  if(kind==="todoBrothers"){defender.invuln=Math.max(defender.invuln,.6);hurt(attacker,28,1,17);return true}
  if(kind==="bloodSupernova"){defender.invuln=Math.max(defender.invuln,.5);defender.convergenceOrbs=clamp((Number(defender.convergenceOrbs)||0)+1,0,4);hurt(attacker,14,.8,13);return true}
  return false;
 }
 startSukunaHeadCarry(client,payload={}){
  const ownerId=client.sessionId,owner=this.state.players.get(ownerId),targetId=String(payload.targetId||""),target=this.state.players.get(targetId),now=Date.now();
  if(!owner||!target||owner===target||owner.dead||target.dead||owner.character!=="vessel"||!owner.awakened||owner.lastActionKind!=="3"||now-owner.lastActionAt>2200)return;
  if(owner.activeGrabTarget||owner.grabbedBy||target.grabbedBy||target.activeGrabTarget||target.block||target.vehicleId||distance(owner,target)>185)return;
  const settings=grabSettings(owner.character,"sukunaHeadCarryWindup");if(!settings)return;
  owner.activeGrabTarget=targetId;owner.grabKind=settings.kind;owner.stun=0;owner.vx=0;owner.vy=0;
  target.grabbedBy=ownerId;target.grabKind=settings.kind;target.grabRemaining=settings.duration;target.grabDuration=settings.duration;
  target.grabTick=settings.tickInterval;target.grabTickInterval=settings.tickInterval;target.grabTickDamage=settings.tickDamage;target.grabFinishDamage=settings.finishDamage;target.grabKnockback=settings.knockback;
  target.motionName="captured_sukunaHeadCarry";target.motionProgress=0;target.motionDuration=settings.duration;target.motionStartedAt=now;
  target.attackAnim=settings.duration;target.attackType="grab";target.block=false;target.invuln=0;target.stun=.08;target.vx=0;target.vy=0;target.jump=0;
  client.send("combat:grab-started",{targetId,kind:settings.kind,serverTime:now});
 }
 breakHakariDoorTrap(target,targetId="",now=Date.now()){
  let id=String(targetId||"");
  if(!id&&target){
   for(const [candidateId,candidate] of this.state.players){if(candidate===target){id=candidateId;break}}
  }
  if(!id)return false;
  if(!(this.hakariDoorTraps instanceof Map))this.hakariDoorTraps=new Map();
  const trap=this.hakariDoorTraps.get(id);
  if(!trap)return false;
  if(Number(trap.expiresAt)<=now){this.hakariDoorTraps.delete(id);return false}
  this.hakariDoorTraps.delete(id);
  if(target)target.stun=0;
  this.broadcast("combat:hakari-door-break",{targetId:id,sessionId:trap.ownerId,serverTime:now});
  return true;
 }
 combatHit(client,payload={}){
  const a=this.state.players.get(client.sessionId),id=String(payload.targetId||""),target=this.state.players.get(id),move=String(payload.move||"").slice(0,48),now=Date.now();
  const guaranteedRapidGrab=isGuaranteedRapidGrabAllowed(a?.character,move,a?.gojoRapidAt,now,payload.guaranteedContact===true,a?.awakened);
  if(!a||!target||a===target||a.dead||target.dead||(a.stun>0&&!guaranteedRapidGrab)||a.activeGrabTarget||(target.grabbedBy&&!guaranteedRapidGrab)||(Number(a.skillLockUntil)>now&&/m1(?:_|$)/i.test(move)))return;
  if(!isCombatHitAuthorized(a.character,move,a.lastActionKind,now-(Number(a.lastActionAt)||0),a.awakened,a.domainType,a.domainTimer,a.jackpot))return;
  const hitFamily=move.replace(/[0-9]+/g,"#"),hitKey=client.sessionId+":"+id+":"+hitFamily;
  if(now-(this.lastHitAt.get(hitKey)||0)<75)return;
  this.lastHitAt.set(hitKey,now);
  const profile=combatProfile(a.character,move,a.awakened),damageLimit=combatHitDamageLimit(a.character,move,a.awakened);
  const incomingType=String(payload.damageType||"melee").slice(0,24);
  const amountValue=Number(payload.amount);let amount=Number.isFinite(amountValue)?clamp(amountValue,0,damageLimit):profile.damage;
  const stunLimit=combatHitStunLimit(a.character,move,a.awakened),stunValue=Number(payload.stun);
  const stun=Number.isFinite(stunValue)?clamp(stunValue,0,stunLimit):profile.stun;
  const invulnValue=Number(payload.invuln),invuln=Number.isFinite(invulnValue)?clamp(invulnValue,0,5):.12;
  const knockbackLimit=combatHitKnockbackLimit(a.character,move,a.awakened),kxValue=Number(payload.kx),kyValue=Number(payload.ky);
  let kx=Number.isFinite(kxValue)?clamp(kxValue,-knockbackLimit,knockbackLimit):0;
  let ky=Number.isFinite(kyValue)?clamp(kyValue,-knockbackLimit,knockbackLimit):0;
  const knockbackLength=Math.hypot(kx,ky);
  if(knockbackLength>knockbackLimit){kx=kx/knockbackLength*knockbackLimit;ky=ky/knockbackLength*knockbackLimit}
  const isSkillAction=a.lastActionKind!=="m1";
  const ignoreInvuln=isSkillAction&&payload.ignoreInvuln===true,unblockable=isSkillAction&&payload.unblockable===true;
  const hakariDoorCapture=a.character==="restless"&&(move==="hakariDoors"||move==="hakariFeverGrab")&&this.hakariDoorTraps.get(id)?.ownerId===client.sessionId&&Number(this.hakariDoorTraps.get(id)?.expiresAt)>now;
  const blockAllSides=isSkillAction&&payload.blockAllSides===true,blockedValue=Number(payload.blockedDamage);
  let blockedDamage=Number.isFinite(blockedValue)?clamp(blockedValue,0,damageLimit*.5):amount*.12;
  if(!guaranteedRapidGrab&&!hakariDoorCapture&&this.resolveCounter(a,target,incomingType,client.sessionId,id))return;
  if(target.invuln>0&&!ignoreInvuln&&!guaranteedRapidGrab)return;
  if(!hakariDoorCapture&&this.breakHakariDoorTrap(target,id,Date.now())){
   amount=clamp(amount*1.5,0,250);blockedDamage=clamp(blockedDamage*1.5,0,250);
  }
  // A successful Lapse Blue slap must break the suction hold before applying knockback.
  // Otherwise tick() keeps resetting the victim's velocity to zero until the old grab timer expires.
  if(a.character==="honored"&&!a.awakened&&move==="gojoBlueSlap"&&target.blueSuckedBy===client.sessionId){
   target.blueSuckedBy="";target.blueSuctionRemaining=0;target.stun=Math.max(target.stun,stun);
   target.motionName="";target.motionProgress=0;target.motionDuration=1;target.motionStartedAt=Date.now();
  }
  if(target.tenDogActive){target.tenDogActive=false;target.tenDogCharges=0;target.tenDogTimer=0;}
  if(target.tenGardenTimer>0)target.tenGardenTimer=0;
  const fireArmor=Number(target.sukunaFireCast)>0;
  const grab=grabSettings(a.character,move);
  if(grab){
   if(grab.kind==="yujiDrag"&&target.block&&!guaranteedRapidGrab)return;
   if(target.vehicleId&&!guaranteedRapidGrab)return;
   if(guaranteedRapidGrab){
    if(target.grabbedBy){const previousOwner=this.state.players.get(target.grabbedBy);if(previousOwner)previousOwner.activeGrabTarget="";target.grabbedBy="";target.grabKind="";target.grabRemaining=0}
    if(target.vehicleId){const car=this.state.world.cars.get(target.vehicleId);if(car&&car.occupiedBy===id){car.occupiedBy="";car.speed=0;car.vx=0;car.vy=0}target.vehicleId=""}
    a.stun=0;a.vx=0;a.vy=0;
   }
   const grabDuration=grab.duration,grabTickInterval=grab.tickInterval,grabTickDamage=grab.tickDamage;
   const grabFinishDamage=grab.finishDamage,grabKnockback=grab.knockback;
   target.grabbedBy=client.sessionId;target.grabKind=grab.kind;target.grabRemaining=grabDuration;target.grabDuration=grabDuration;target.grabTick=(grab.kind==="gojoBlueRapid"||grab.kind==="yujiDrag")?.08:grabTickInterval;target.grabTickInterval=grabTickInterval;target.grabTickDamage=grabTickDamage;target.grabFinishDamage=grabFinishDamage;target.grabKnockback=grabKnockback;
   const grabStartedAt=Date.now();
   target.motionName="captured_"+grab.kind;target.motionProgress=0;target.motionDuration=grabDuration;target.motionStartedAt=grabStartedAt;target.attackAnim=grabDuration;target.attackType="grab";target.block=false;target.invuln=0;target.stun=grabDuration+.2;target.vx=0;target.vy=0;target.jump=0;a.activeGrabTarget=id;a.grabKind=grab.kind;
   // Replicate the attacker's grab pose for every supported grab, not only Gojo Rapid Punches.
   a.motionName=grab.kind==="gojoBlueRapid"?"gojoRapidFlurry":move;a.motionProgress=0;a.motionDuration=grabDuration;a.motionStartedAt=Date.now();a.attackAnim=grabDuration;a.attackType="grab";
   return;
  }
  const jackpotProtected=this.consumeJackpotFuel(target,amount);
  const incoming=Math.atan2(a.y-target.y,a.x-target.x),guard=Math.atan2(Math.sin(incoming-target.face),Math.cos(incoming-target.face));
  const frontGuard=target.block&&Math.abs(guard)<=1.18;
  if((frontGuard||blockAllSides)&&!unblockable){
   if(!jackpotProtected){const hpBefore=target.hp;target.hp=Math.max(0,target.hp-blockedDamage);if(target.hp<hpBefore)target.hpRegenWait=4.5}
   if(!target.awakened)target.meter=clamp(target.meter+amount*.12*AWAKEN_METER_GAIN_SCALE,0,100);
   target.invuln=.08;
   if(target.hp<=0)this.killPlayer(target,a);
   return;
  }
  if(!jackpotProtected){const hpBefore=target.hp;target.hp=Math.max(0,target.hp-amount);if(target.hp<hpBefore)target.hpRegenWait=4.5}
  if(!fireArmor){
   target.stun=Math.max(target.stun,stun);
   // A real hit interrupts an active skill cast; a guarded hit returned above.
   if(target.attackType==="skill"){
    target.attackAnim=0;target.attackType="";
    target.motionName="";target.motionProgress=0;target.motionDuration=1;target.motionStartedAt=Date.now();
   }
  }
  target.invuln=invuln;
  if(!fireArmor){
   if(a.character==="honored"&&!a.awakened&&move==="gojoBlueSlap"){
    // Use the slap's contact vector as the full launch velocity, not a weak additive nudge.
    target.vx=clamp(kx,-60,60);target.vy=clamp(ky,-60,60);
   }else{
    target.vx=clamp((Number(target.vx)||0)+kx,-60,60);target.vy=clamp((Number(target.vy)||0)+ky,-60,60);
   }
  }
  if(!target.awakened)target.meter=clamp(target.meter+amount*.42*AWAKEN_METER_GAIN_SCALE,0,100);
  if(!a.awakened)a.meter=clamp(a.meter+amount*.58*AWAKEN_METER_GAIN_SCALE,0,100);
  if(hakariDoorCapture&&!target.dead)this.hakariDoorTraps.set(id,{ownerId:client.sessionId,expiresAt:Date.now()+3000});
  if(target.hp<=0)this.killPlayer(target,a);
 }
killPlayer(p,killer=null){
  if(p.dead)return;
  p.hakariThrowRemaining=0;
  if(killer&&killer!==p){
   for(const [killerId,candidate] of this.state.players){
    if(candidate===killer){candidate.kills=Math.max(0,Number(candidate.kills)||0)+1;candidate.lastKillAt=Date.now();break}
   }
   this.updateKingAnnouncement();
  }
  if(p.grabbedBy){const owner=this.state.players.get(p.grabbedBy);if(owner)owner.activeGrabTarget=""}
  if(p.activeGrabTarget){const target=this.state.players.get(p.activeGrabTarget);if(target){target.grabbedBy="";target.grabKind="";target.grabRemaining=0;target.stun=Math.max(target.stun,.3)}}
  p.grabbedBy="";p.activeGrabTarget="";p.grabKind="";p.grabRemaining=0;p.blueSuckedBy="";p.blueSuctionRemaining=0;p.counterKind="";p.counterWindow=0;this.sukunaFireArrowCasts.delete(Array.from(this.state.players.entries()).find(([,candidate])=>candidate===p)?.[0]||"");
  p.hp=0;p.hpRegenWait=0;p.dead=true;p.respawnTimer=2.5;p.stun=0;p.invuln=0;p.block=false;p.domainType="";p.domainRequestType="";p.domainTimer=0;p.domainWindup=0;p.domainRadius=0;
  if(p.vehicleId){const c=this.state.world.cars.get(p.vehicleId);if(c){c.destroyed=true;c.occupiedBy="";c.speed=0;c.vx=0;c.vy=0;c.respawnTimer=15}p.vehicleId=""}
 }
 hitBuilding(client,payload={}){
  const p=this.state.players.get(client.sessionId),id=Number(payload.buildingId),move=String(payload.move||p?.motionName||"").slice(0,48);
  if(!p||p.dead||p.vehicleId||!Number.isInteger(id)||id<0||id>=BUILDING_LAYOUT.length)return;
  const b=BUILDING_LAYOUT[id],state=this.state.world.buildings.get(String(id));
  if(!state||state.collapsed||!rayHitsRect(p,p.face,b,1100))return;
  const key=client.sessionId+":"+id,now=Date.now();
  if(now-(this.lastBuildingAt.get(key)||0)<350)return;
  this.lastBuildingAt.set(key,now);
  state.stage=Math.min(3,state.stage+1);
  if(state.stage>=3){state.collapsed=true;state.respawnTimer=60;this.refreshActiveBuildings()}
 }
 hitProp(client,payload={}){
  const p=this.state.players.get(client.sessionId),id=Number(payload.propId),state=this.state.world.props.get(String(id)),source=PROP_SPAWNS.find(x=>x.id===id);
  if(!p||p.dead||p.vehicleId||!state||!state.alive||!source)return;
  const now=Date.now();
  const center={x:source.x+source.w/2,y:source.y+source.h/2};
  const dx=center.x-p.x,dy=center.y-p.y,angle=Math.atan2(dy,dx),faceDelta=Math.atan2(Math.sin(angle-p.face),Math.cos(angle-p.face));
  if(p.attackAnim<=0||Math.hypot(dx,dy)>58||Math.abs(faceDelta)>1.2)return;
  const key=client.sessionId+":"+id;
  if(now-(this.lastPropHitAt.get(key)||0)<240)return;
  this.lastPropHitAt.set(key,now);state.hp=Math.max(0,state.hp-1);
  if(state.hp<=0){state.alive=false;state.respawnTimer=15}
 }
 enterCar(client,payload={}){const p=this.state.players.get(client.sessionId),id=String(payload.carId??""),c=this.state.world.cars.get(id);if(!p||p.dead||p.vehicleId||!c||c.destroyed||c.occupiedBy||distance(p,c)>110)return;c.occupiedBy=client.sessionId;c.speed=0;c.vx=0;c.vy=0;p.vehicleId=id;p.x=c.x;p.y=c.y;p.block=false;p.attackAnim=0;p.motionName=""}
 exitCar(client){const p=this.state.players.get(client.sessionId);if(!p||!p.vehicleId)return;const c=this.state.world.cars.get(p.vehicleId);if(c&&c.occupiedBy===client.sessionId){c.occupiedBy="";c.speed=0;c.vx=0;c.vy=0;p.x=clamp(c.x+Math.cos(c.angle)*35,45,WORLD_WIDTH-45);p.y=clamp(c.y+Math.sin(c.angle)*35,45,WORLD_HEIGHT-45)}p.vehicleId=""}
 driveCar(client,payload={}){
  const p=this.state.players.get(client.sessionId);
  if(!p||p.dead||!p.vehicleId)return;
  const c=this.state.world.cars.get(p.vehicleId);
  if(!c||c.destroyed||c.occupiedBy!==client.sessionId)return;
  const now=Date.now(),prev=this.lastCarControlAt.get(client.sessionId)||now-50,dt=clamp((now-prev)/1000,.02,.12);
  this.lastCarControlAt.set(client.sessionId,now);
  const steer=clamp(Number(payload.steer)||0,-1,1),throttle=clamp(Number(payload.throttle)||0,-1,1);
  const drift=payload.drift===true&&Math.abs(c.speed)>80&&Math.abs(steer)>.05;
  if(throttle>0){if(c.speed<0)c.speed=Math.min(0,c.speed+620*dt);else c.speed=Math.min(680,c.speed+340*dt)}
  else if(throttle<0){if(c.speed>0)c.speed=Math.max(0,c.speed-560*dt);else c.speed=Math.max(-210,c.speed-230*dt)}
  else c.speed*=Math.exp(-.34*dt);
  if(Math.abs(steer)>.01&&Math.abs(c.speed)>10)c.angle+=steer*(.75+Math.min(1,Math.abs(c.speed)/320)*1.15)*dt*(c.speed>=0?1:-1);
  if(drift)c.speed=Math.min(680,c.speed+78*dt);
  const hx=Math.sin(c.angle),hy=-Math.cos(c.angle),grip=drift?1.25:8.5,blend=clamp(grip*dt,0,1);
  c.vx+=(hx*c.speed-c.vx)*blend;c.vy+=(hy*c.speed-c.vy)*blend;
  const oldX=c.x,oldY=c.y,nextX=clamp(c.x+c.vx*dt,38,WORLD_WIDTH-38),nextY=clamp(c.y+c.vy*dt,38,WORLD_HEIGHT-38);
  const box={x:nextX-38,y:nextY-21,w:76,h:42},impactSpeed=Math.abs(c.speed);
  let hitBuilding=false;
  for(let index=0;index<BUILDING_LAYOUT.length;index++){
   const b=BUILDING_LAYOUT[index],state=this.state.world.buildings.get(String(index));
   if(!state||state.collapsed)continue;
   const px=clamp(nextX,b.x,b.x+b.w),py=clamp(nextY,b.y,b.y+b.h),dx=nextX-px,dy=nextY-py;
   if(dx*dx+dy*dy>=38*38)continue;
   if(impactSpeed>=95){
    const key="car:"+p.vehicleId+":"+index,lastHit=this.lastBuildingAt.get(key)||0;
    if(now-lastHit>=720){
     this.lastBuildingAt.set(key,now);
     const stages=impactSpeed>=370?3:impactSpeed>=245?2:1;
     state.stage=Math.min(3,state.stage+stages);
     if(state.stage>=3){state.collapsed=true;state.respawnTimer=60;this.refreshActiveBuildings();}
    }
   }
   if(!state.collapsed){hitBuilding=true;break}
  }
  if(impactSpeed>=95){
   for(const source of PROP_SPAWNS){
    const state=this.state.world.props.get(String(source.id));
    if(!state||!state.alive||box.x>=source.x+source.w||box.x+box.w<=source.x||box.y>=source.y+source.h||box.y+box.h<=source.y)continue;
    const key="car:"+p.vehicleId+":"+source.id,lastHit=this.lastPropHitAt.get(key)||0;
    if(now-lastHit>=350){this.lastPropHitAt.set(key,now);state.hp=0;state.alive=false;state.respawnTimer=15}
   }
  }
  const hitCar=Array.from(this.state.world.cars.entries()).some(([otherId,other])=>otherId!==p.vehicleId&&!other.destroyed&&Math.hypot(nextX-other.x,nextY-other.y)<43);
  if(hitBuilding){c.x=oldX;c.y=oldY;c.speed*=-.32;c.vx*=-.24;c.vy*=-.24}
  else if(hitCar){c.x=oldX;c.y=oldY;c.speed*=.25;c.vx*=.15;c.vy*=.15}
  else{c.x=nextX;c.y=nextY}
  p.x=c.x;p.y=c.y;p.face=Math.atan2(hy,hx);
  if(impactSpeed>95){
   const speedRatio=clamp((impactSpeed-95)/(680-95),0,1),push=5+speedRatio*7,angle=Math.atan2(hy,hx);let hitDamage=Math.round(10+22*speedRatio);
   for(const [id,target] of this.state.players){
    if(id===client.sessionId||target.dead||target.vehicleId||distance(c,target)>52)continue;
    const key="car:"+p.vehicleId+":"+id;
    if(now-(this.lastHitAt.get(key)||0)<680)continue;
    this.lastHitAt.set(key,now);
    if(this.resolveCounter(p,target,"vehicle"))continue;
    if(this.breakHakariDoorTrap(target,id,now))hitDamage=clamp(hitDamage*1.5,0,250);
    if(!this.consumeJackpotFuel(target,hitDamage)){const hpBefore=target.hp;target.hp=Math.max(0,target.hp-hitDamage);if(target.hp<hpBefore)target.hpRegenWait=4.5}
    target.stun=Math.max(target.stun,.5+speedRatio*.45);target.invuln=.12;
    target.vx=clamp((Number(target.vx)||0)+hx*push,-60,60);
    target.vy=clamp((Number(target.vy)||0)+hy*push,-60,60);
    if(!target.awakened)target.meter=clamp(target.meter+hitDamage*.42*AWAKEN_METER_GAIN_SCALE,0,100);
    if(!p.awakened)p.meter=clamp(p.meter+hitDamage*.58*AWAKEN_METER_GAIN_SCALE,0,100);
    if(target.hp<=0)this.killPlayer(target,p);
   }
  }
 }

 tickHakariDoorClosures(now=Date.now()){
  if(!this.hakariDoorClosures.length)return;
  const pending=this.hakariDoorClosures;this.hakariDoorClosures=[];
  const doorWidth=34.23*1.5,doorHeight=54.45*1.5;
  for(const closure of pending){
   if(now<closure.closeAt){this.hakariDoorClosures.push(closure);continue}
   const owner=this.state.players.get(closure.ownerId);
   if(!owner||owner.dead)continue;
   const halfWidth=doorWidth*.49+doorWidth*.5+18,halfHeight=doorHeight*.5+18;
   const cos=Math.cos(closure.rotation),sin=Math.sin(closure.rotation);
   for(const [targetId,target] of this.state.players){
    if(targetId===closure.ownerId||target.dead||target.vehicleId||target.grabbedBy||target.activeGrabTarget||target.blueSuckedBy||target.blueMaxSuckedBy)continue;
    const currentTrap=this.hakariDoorTraps.get(targetId);
    if(currentTrap&&Number(currentTrap.expiresAt)>now)continue;
    if(currentTrap)this.hakariDoorTraps.delete(targetId);
    const dx=target.x-closure.x,dy=target.y-closure.y;
    const localX=dx*cos+dy*sin,localY=-dx*sin+dy*cos;
    if(Math.abs(localX)>halfWidth||Math.abs(localY)>halfHeight)continue;
    const captureDuration=clamp(Number(closure.captureDuration)||3000,650,4000),expiresAt=now+captureDuration;
    this.hakariDoorTraps.set(targetId,{ownerId:closure.ownerId,expiresAt,doorX:closure.x,doorY:closure.y});
    target.stun=Math.max(target.stun,captureDuration/1000);target.invuln=0;target.vx=0;target.vy=0;target.jump=0;target.moveX=0;target.moveY=0;target.block=false;
    this.broadcast("combat:hakari-door-captured",{targetId,ownerId:closure.ownerId,x:closure.x,y:closure.y,expiresAt,serverTime:now});
   }
  }
 }
 tick(dt){const w=this.state.world;w.worldSeconds+=dt;const since=w.worldSeconds-18;if(since<0){w.trainWarning=false;w.trainX=-9999}else{const cycle=since%62,elapsed=cycle-2.2;w.trainWarning=cycle<9.5;w.trainX=elapsed>=0&&elapsed<6.3?-80+elapsed*620:-9999}const now=Date.now();this.tickHakariDoorClosures(now);this.blueMaxProjectilesByOwner.clear();for(const projectile of this.projectiles.values())if(projectile&&projectile.kind==="blueMax")this.blueMaxProjectilesByOwner.set(projectile.ownerId,projectile);for(const [playerId,lastActive] of this.lastActivityAt){const inactivePlayer=this.state.players.get(playerId);if(!inactivePlayer){this.lastActivityAt.delete(playerId);continue}if(!inactivePlayer.connected||now-lastActive<300000)continue;const inactiveClient=this.clients.find(c=>c.sessionId===playerId);if(inactiveClient){this.lastActivityAt.set(playerId,now);inactiveClient.leave(4008,"AFK_TIMEOUT")}}let activeBuildingsChanged=false;for(const [id,building] of this.state.world.buildings){if(building.collapsed){building.respawnTimer=Math.max(0,building.respawnTimer-dt);if(building.respawnTimer===0){building.stage=0;building.collapsed=false;activeBuildingsChanged=true}}}if(activeBuildingsChanged)this.refreshActiveBuildings();for(const prop of this.state.world.props.values()){if(!prop.alive){prop.respawnTimer=Math.max(0,prop.respawnTimer-dt);if(prop.respawnTimer===0){prop.alive=true;prop.hp=3}}}for(const [id,car] of this.state.world.cars){if(car.destroyed){car.respawnTimer=Math.max(0,car.respawnTimer-dt);if(car.respawnTimer===0){const spawn=CAR_SPAWNS.find(x=>String(x.id)===id);if(spawn){car.x=spawn.x;car.y=spawn.y;car.angle=0;car.vx=0;car.vy=0;car.speed=0;car.destroyed=false;car.occupiedBy=""}}}}for(const [id,p] of this.state.players){if(p.hakariThrowRemaining>0&&!p.dead){const throwStep=Math.min(dt,p.hakariThrowRemaining),nx=clamp(p.x+p.vx*60*throwStep,45,WORLD_WIDTH-45),ny=clamp(p.y+p.vy*60*throwStep,45,WORLD_HEIGHT-45);if(!isBlockedByBuilding({x:nx,y:ny},this.activeBuildings,29)){p.x=nx;p.y=ny}else{p.vx*=.24;p.vy*=.24}p.vx*=Math.pow(.94,throwStep*60);p.vy*=Math.pow(.94,throwStep*60);p.hakariThrowRemaining=Math.max(0,p.hakariThrowRemaining-throwStep);p.moveX=0;p.moveY=0;p.block=false}p.stun=Math.max(0,p.stun-dt);p.invuln=Math.max(0,p.invuln-dt);const gojoCounterExpired=p.counterKind==="gojoTwofoldCounter"&&p.counterWindow>0&&p.counterWindow<=dt;p.counterWindow=Math.max(0,p.counterWindow-dt);if(p.counterWindow===0){if(gojoCounterExpired)this.broadcast("combat:counter-miss",{kind:"gojoCounterMiss",sessionId:id});p.counterKind=""}p.attackAnim=Math.max(0,p.attackAnim-dt);p.hpRegenWait=Math.max(0,p.hpRegenWait-dt);if(!p.dead&&!p.jackpot&&!p.domainClashId&&p.hp<p.maxHp&&p.hpRegenWait<=0)p.hp=Math.min(p.maxHp,p.hp+p.maxHp*.012*dt);if(p.jackpot&&!p.dead&&!p.domainClashId)p.hp=Math.min(p.maxHp,p.hp+4*dt);if(p.domainWindup>0){if(p.stun>0){p.domainType="";p.domainRequestType="";p.domainWindup=0;p.domainTimer=0;p.domainDuration=0;p.domainRadius=0;p.domainStunGuaranteed=false}else{p.domainWindup=Math.max(0,p.domainWindup-dt);if(p.domainWindup===0){p.domainTimer=p.domainDuration||0;if(p.character==="restless"&&p.domainType==="hakari"&&p.domainStunGuaranteed){let nearest=null,best=Infinity;for(const [otherId,other] of this.state.players){if(otherId===id||other.dead)continue;const d=distance(p,other);if(d<best){best=d;nearest=other}}if(nearest&&best<600){nearest.stun=Math.max(nearest.stun,.7);nearest.invuln=0}p.domainStunGuaranteed=false}}}}if(p.domainTimer>0){p.domainTimer=Math.max(0,p.domainTimer-dt);if(p.domainTimer===0){p.domainType="";p.domainRequestType="";p.domainWindupStart=0;p.domainRadius=0;p.domainCastAt=0;p.domainStunGuaranteed=false}}if(p.dead){p.respawnTimer=Math.max(0,p.respawnTimer-dt);if(p.respawnTimer===0){p.x=PLAYER_RESPAWN_POINT.x;p.y=PLAYER_RESPAWN_POINT.y;p.vx=0;p.vy=0;p.moveX=0;p.moveY=0;p.moveScale=1;p.aimX=p.x;p.aimY=p.y;p.walk=0;p.jump=0;p.attackAnim=0;p.attackType="";p.motionName="";p.motionProgress=0;p.motionDuration=1;p.hp=p.maxHp;p.hpRegenWait=0;p.dead=false;p.invuln=1.25;p.stun=0;p.awakened=false;p.awakeMode="";p.awakeFuel=0;p.awakeFuelDrainRate=0;p.jackpot=false;p.domainStunGuaranteed=false;p.block=false;p.domainType="";p.domainTimer=0;p.domainRadius=0}}if(!p.dead&&p.attackAnim>0){for(const src of PROP_SPAWNS){const prop=w.props.get(String(src.id));if(!prop||!prop.alive)continue;const center={x:src.x+src.w/2,y:src.y+src.h/2},dx=center.x-p.x,dy=center.y-p.y,a=Math.atan2(dy,dx),faceDelta=Math.atan2(Math.sin(a-p.face),Math.cos(a-p.face));if(Math.hypot(dx,dy)>58||Math.abs(faceDelta)>1.2)continue;const key=id+":"+src.id;if(now-(this.lastPropHitAt.get(key)||0)<300)continue;this.lastPropHitAt.set(key,now);prop.hp=Math.max(0,prop.hp-1);if(prop.hp<=0){prop.alive=false;prop.respawnTimer=15}}}}for(const [targetId,target] of this.state.players){
  if(!target.blueSuckedBy)continue;
  const owner=this.state.players.get(target.blueSuckedBy);
  if(!owner||owner.dead||target.dead){
   target.blueSuckedBy="";target.blueSuctionRemaining=0;target.stun=Math.min(target.stun,.22);continue;
  }
  const dx=target.blueSuctionX-target.x,dy=target.blueSuctionY-target.y,d=Math.hypot(dx,dy)||1,step=Math.min(d,680*dt);
  if(d>7){
   const nx=clamp(target.x+dx/d*step,45,WORLD_WIDTH-45),ny=clamp(target.y+dy/d*step,45,WORLD_HEIGHT-45);
   if(!isBlockedByBuilding({x:nx,y:ny},this.activeBuildings,29)){target.x=nx;target.y=ny}
  }
  target.vx=0;target.vy=0;target.moveX=0;target.moveY=0;target.block=false;target.stun=Math.max(target.stun,.12);
  target.blueSuctionRemaining=Math.max(0,target.blueSuctionRemaining-dt);
  const suctionElapsed=1.95-target.blueSuctionRemaining;
  if(suctionElapsed<.85){
   target.motionName="gojoBlueSucked";target.motionProgress=clamp(suctionElapsed/.85,0,1);target.motionDuration=.85;
  }else{
   // Keep the grab lock active through the spin/slap without extending the suction animation.
   target.motionName="";target.motionProgress=0;target.motionDuration=1;
  }
  if(target.blueSuctionRemaining<=0){
   target.blueSuckedBy="";target.blueSuctionRemaining=0;target.stun=Math.max(target.stun,.62);
   target.motionName="gojoBlueSuckedEnd";target.motionProgress=0;target.motionDuration=.22;target.motionStartedAt=Date.now();
  }
 }
 // Blue MAX keeps captured players under server control and eases them toward the moving orb.
 for(const [targetId,target] of this.state.players){
  if(!target.blueMaxSuckedBy)continue;
  const orb=this.blueMaxProjectilesByOwner.get(target.blueMaxSuckedBy);
  if(!orb||orb.phase!=="active"||target.dead){
   target.blueMaxSuckedBy="";target.vx=0;target.vy=0;target.stun=Math.max(target.stun,.12);
   continue;
  }
  const targetCenterY=orb.y+23,dx=orb.x-target.x,dy=targetCenterY-target.y,gap=Math.hypot(dx,dy)||1;
  // Ease targets into the orb: gentle pull at the edge, stronger as they approach center.
  const pullRadius=orb.pullRadius||420,pullSpeed=190+clamp((pullRadius-gap)/pullRadius,0,1)*260;
  const step=Math.min(gap,pullSpeed*dt);
  if(step>0){
   target.x=clamp(target.x+dx/gap*step,45,WORLD_WIDTH-45);
   target.y=clamp(target.y+dy/gap*step,45,WORLD_HEIGHT-45);
  }
  target.vx=0;target.vy=0;target.moveX=0;target.moveY=0;target.block=false;target.stun=Math.max(target.stun,.08);
 }
 for(const [targetId,target] of this.state.players){
  if(!target.grabbedBy)continue;
  const owner=this.state.players.get(target.grabbedBy);
  if(!owner||owner.dead||owner.activeGrabTarget!==targetId){if(owner)owner.activeGrabTarget="";target.grabbedBy="";target.grabKind="";target.grabRemaining=0;target.stun=Math.max(target.stun,.24);continue}
  const angle=owner.face,fx=Math.cos(angle),fy=Math.sin(angle);
  // Yuji Drag and Gojo Rapid Punches are client-predicted by the attacking player.
  // Do not advance their owner a second time here; this used to double their speed
  // and fight the client's position snapshots. The server still owns the captured target.
  if(["gojoFaceGrater","bloodEdge","sukunaCleave"].includes(target.grabKind)){
   const gap=target.grabKind==="gojoFaceGrater"?Math.max(0,distance(owner,target)-56):target.grabKind==="sukunaCleave"?Math.max(0,distance(owner,target)-54):Infinity;
   const speed=target.grabKind==="gojoFaceGrater"?760:target.grabKind==="sukunaCleave"?440:35;
   const step=Number.isFinite(gap)?Math.min(gap,speed*dt):speed*dt;
   const nx=clamp(owner.x+fx*step,45,WORLD_WIDTH-45),ny=clamp(owner.y+fy*step,45,WORLD_HEIGHT-45);
   if(!isBlockedByBuilding({x:nx,y:ny},this.activeBuildings,29)){owner.x=nx;owner.y=ny}
  }
  const progress=target.grabDuration>0?1-target.grabRemaining/target.grabDuration:1;
  if(target.grabKind==="todoThrow"){const spin=progress*Math.PI*3.2;target.x=clamp(owner.x+Math.cos(angle+spin)*48,45,WORLD_WIDTH-45);target.y=clamp(owner.y+Math.sin(angle+spin)*34,45,WORLD_HEIGHT-45)}
  else if(target.grabKind==="rikaThrow"||target.grabKind==="yutaSecondWind"){const orbit=angle+progress*Math.PI*2;target.x=clamp(owner.x+Math.cos(orbit)*43,45,WORLD_WIDTH-45);target.y=clamp(owner.y+Math.sin(orbit)*28,45,WORLD_HEIGHT-45)}
  else if(target.grabKind==="toadPull"){target.x=clamp(owner.x+fx*50,45,WORLD_WIDTH-45);target.y=clamp(owner.y+fy*50,45,WORLD_HEIGHT-45)}
  else{const offset=(target.grabKind==="yujiDrag"||target.grabKind==="gojoBlueRapid")?46:target.grabKind==="gojoFaceGrater"?48:target.grabKind==="sukunaCleave"?47:target.grabKind==="mahitoTransfigure"?43:target.grabKind==="bloodEdge"?42:52;target.x=clamp(owner.x+fx*offset,45,WORLD_WIDTH-45);target.y=clamp(owner.y+fy*offset,45,WORLD_HEIGHT-45)}
  if(target.grabKind==="sukunaHeadCarry"){
   const elapsed=progress*target.grabDuration,sideX=-fy,sideY=fx;
   if(elapsed<.84){
    target.x=clamp(owner.x-fx*72+sideX*9,45,WORLD_WIDTH-45);target.y=clamp(owner.y-fy*72+sideY*9,45,WORLD_HEIGHT-45);
    target.jump=0;target.motionName="captured_sukunaHeadCarry";target.motionProgress=clamp(elapsed/.84,0,1);
   }else if(elapsed<1.02){
    const q=clamp((elapsed-.84)/.18,0,1),ease=q*q*(3-2*q),behind=72-124*ease;
    target.x=clamp(owner.x-fx*behind,45,WORLD_WIDTH-45);target.y=clamp(owner.y-fy*behind,45,WORLD_HEIGHT-45);
    target.jump=.2+Math.sin(q*Math.PI)*4.6;target.motionName="captured_sukunaHeadCarryThrown";target.motionProgress=q;
   }else if(elapsed<1.34){
    const q=clamp((elapsed-1.02)/.32,0,1);
    target.x=clamp(owner.x+fx*38,45,WORLD_WIDTH-45);target.y=clamp(owner.y+fy*38,45,WORLD_HEIGHT-45);
    target.jump=2.2+Math.sin(q*Math.PI)*2.7;target.motionName="captured_sukunaHeadCarryThrown";target.motionProgress=q;
   }else{
    const q=clamp((elapsed-1.34)/.32,0,1);
    target.x=clamp(owner.x+fx*36,45,WORLD_WIDTH-45);target.y=clamp(owner.y+fy*36,45,WORLD_HEIGHT-45);
    target.jump=4.5*(1-q);target.motionName="captured_sukunaHeadCarryThrown";target.motionProgress=q;
   }
  }
  target.face=angle+Math.PI;target.block=false;target.stun=Math.max(target.stun,.08);
  target.grabRemaining=Math.max(0,target.grabRemaining-dt);target.grabTick=Math.max(0,target.grabTick-dt);if(target.grabKind!=="sukunaHeadCarry")target.motionName="captured_"+target.grabKind;target.motionProgress=progress;
  if(target.grabTick===0&&target.grabRemaining>0){target.grabTick=target.grabTickInterval||.2;if(!this.consumeJackpotFuel(target,target.grabTickDamage)){const hpBefore=target.hp;target.hp=Math.max(0,target.hp-target.grabTickDamage);if(target.hp<hpBefore)target.hpRegenWait=4.5}target.meter=clamp(target.meter+target.grabTickDamage*.25*AWAKEN_METER_GAIN_SCALE,0,100);owner.meter=clamp(owner.meter+target.grabTickDamage*.35*AWAKEN_METER_GAIN_SCALE,0,100)}
  if(target.hp<=0){this.killPlayer(target,owner);continue}
  if(target.grabRemaining<=0){
   const finishedKind=target.grabKind,finish=finishedKind==="sukunaCleave"?Math.max(10,target.hp*.4):target.grabFinishDamage,push=target.grabKnockback,feverExplosionX=target.x,feverExplosionY=target.y,ownerId=target.grabbedBy;target.grabbedBy="";target.grabKind="";owner.activeGrabTarget="";owner.grabKind="";
   if(finishedKind==="hakariFeverGrab"){
    owner.motionName="hakariFeverGrabEnd";owner.motionProgress=0;owner.motionDuration=.42;owner.motionStartedAt=now;
    owner.attackAnim=owner.motionDuration;owner.attackType="skill";
   }else if(finishedKind==="yujiDrag"||finishedKind==="gojoBlueRapid"){
    owner.motionName=finishedKind==="yujiDrag"?"yujiCursedDragEnd":"gojoBlueRapidEnd";
    owner.motionProgress=0;owner.motionDuration=finishedKind==="yujiDrag"?.42:.1;owner.motionStartedAt=now;
    owner.attackAnim=owner.motionDuration;owner.attackType="skill";
   }
   const hpBefore=target.hp;target.hp=Math.max(0,target.hp-finish);if(target.hp<hpBefore)target.hpRegenWait=4.5;target.stun=Math.max(target.stun,finishedKind==="sukunaHeadCarry"?1.05:.82);target.invuln=Math.max(target.invuln,.16);
   if(finishedKind==="sukunaHeadCarry"){target.motionName="captured_sukunaHeadCarryImpact";target.motionProgress=0;target.motionDuration=.42;target.motionStartedAt=now;target.jump=.5;}
   target.x=clamp(target.x+fx*push,45,WORLD_WIDTH-45);target.y=clamp(target.y+fy*push,45,WORLD_HEIGHT-45);
   if(finishedKind==="hakariFeverGrab"){target.vx=clamp(fx*34,-60,60);target.vy=clamp(fy*34,-60,60);target.jump=.68;target.hakariThrowRemaining=.58;target.moveX=0;target.moveY=0;target.block=false;this.broadcast("combat:hakari-fever-explosion",{ownerId,targetId,impactX:feverExplosionX,impactY:feverExplosionY,x:target.x,y:target.y,vx:target.vx,vy:target.vy,jump:target.jump,throwRemaining:target.hakariThrowRemaining,angle,serverTime:now})}
   if(finishedKind==="sukunaHeadCarry"){target.motionName="captured_sukunaHeadCarryImpact";target.motionProgress=0;target.motionDuration=.42;target.motionStartedAt=now}
   else if(finishedKind==="yujiDrag"||finishedKind==="gojoBlueRapid"){target.motionName="";target.motionProgress=0;target.motionDuration=1;target.motionStartedAt=now;target.attackType=""}
   else{target.motionName="grabRelease";target.motionProgress=1}target.attackAnim=0;target.grabDuration=0;target.grabTick=0;target.grabTickInterval=0;target.grabTickDamage=0;target.grabFinishDamage=0;target.grabKnockback=0;
   if(target.hp<=0)this.killPlayer(target,owner);
  }
 }
this.tickSukunaFireArrowCasts(now);this.tickProjectiles(dt,now);this.tickFireZones(dt,now);this.tickDomainClashes(dt,now);if(w.trainX!==-9999){const centers=[w.trainX-380,w.trainX-190,w.trainX];for(const p of this.state.players.values()){if(p.dead||Math.abs(p.y-TRAIN_TRACK_Y)>(p.vehicleId?100:54)||!centers.some(x=>Math.abs(p.x-x)<=(p.vehicleId?130:110)))continue;this.killPlayer(p)}for(const c of w.cars.values()){if(c.destroyed||Math.abs(c.y-TRAIN_TRACK_Y)>90)continue;if(centers.some(x=>Math.abs(c.x-x)<130)){c.destroyed=true;c.occupiedBy="";c.speed=0;c.vx=0;c.vy=0;c.respawnTimer=15}}}const shrinePulse=domainPulseSettings("shrine");if(shrinePulse&&now-this.shrineTickAt>=shrinePulse.interval*1000){this.shrineTickAt=now;const players=Array.from(this.state.players.entries());for(const [oid,o] of players){if(o.dead||o.domainType!=="shrine"||o.domainTimer<=0||o.domainClashId)continue;const cx=Number.isFinite(o.domainX)?o.domainX:o.x,cy=Number.isFinite(o.domainY)?o.domainY:o.y,r=clamp(o.domainRadius||Math.hypot(WORLD_WIDTH,WORLD_HEIGHT),120,Math.hypot(WORLD_WIDTH,WORLD_HEIGHT));for(const [tid,t] of players){if(tid===oid||t.dead||distance({x:cx,y:cy},t)>r)continue;const angle=Math.atan2(t.y-o.y,t.x-o.x);this.applyProjectileDamage(o,t,shrinePulse.damage,shrinePulse.stun,0,angle,false,shrinePulse.ignoreInvuln,shrinePulse.damageType,shrinePulse.blockedDamage)}}}if(now-this.domainTickAt>=350){this.domainTickAt=now;const players=Array.from(this.state.players.entries());for(const [oid,o] of players){if(o.dead||o.domainType!=="void"||o.domainTimer<=0)continue;const r=clamp(o.domainRadius||Math.hypot(WORLD_WIDTH,WORLD_HEIGHT),120,Math.hypot(WORLD_WIDTH,WORLD_HEIGHT));for(const [tid,t] of players){if(tid===oid||t.dead||o.domainClashId||distance(o,t)>r)continue;t.stun=Math.max(t.stun,.42);t.invuln=0}}}}
}
