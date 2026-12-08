'use strict';
const crypto=require('node:crypto');
const Manuals=require('./public/cultivation/manual-rules.js');
const W=require('./public/cultivation/weapon-dungeon-rules.js');
// Resolve the reward restriction from the authoritative dungeon catalog, not room/client flags.
// Peak is sword-only, Wild keeps its existing totem/bow distribution,
// and Forest awards only released bows of the exact rolled realm.
function poolFor(realm,dungeonId,catalog=Manuals.BOOKS){
  const definition=W.CATALOG.find(d=>d.id===dungeonId);
  if(!definition?.rewardWeaponType)return [];
  return catalog.filter(book=>book.tierRealm===realm&&(book.weaponType===definition.rewardWeaponType||definition.id===W.WILD_ID&&book.weaponType==='bow'));
}
function previewPools(realms,dungeonId=W.ID){
  return Object.fromEntries([...new Set(realms)].map(realm=>[realm,poolFor(realm,dungeonId).map(({id,name,tierRealm})=>({id,name,tierRealm}))]));
}
function roll(room,uid,record,randomInt=crypto.randomInt){
  // Persist both successful and empty rolls; settlement and inventory are atomic.
  if(Object.hasOwn(room.weaponDropReceipts||{},uid))return room.weaponDropReceipts[uid].drop;
  if(room.manualDrops?.[uid])return room.manualDrops[uid];
  const info=room.weaponDungeon;
  const id=info?.id||W.ID;
  // Legacy Peak snapshots may have only the realm, never Forest snapshots.
  const legacy=info?.difficulty==null&&id===W.ID;
  const tier=legacy?W.DIFFICULTIES.find(d=>d.name===info?.realm):W.DIFFICULTIES[info?.difficulty];
  if((!legacy&&!Number.isInteger(info?.difficulty))||!tier||tier.name!==info.realm||!W.CATALOG.some(d=>d.id===id))return null;
  const finish=drop=>{(room.weaponDropReceipts||={})[uid]={drop};return drop;};
  const value=randomInt(100);
  // Exactly one roll: 30% current, 20% lower, 50% no weapon. No pity or reroll.
  if(value>=W.DROP_RATES.current+W.DROP_RATES.lower)return finish(null);
  // Recompute from the current realm, including rooms saved before this rule change.
  const realm=value<W.DROP_RATES.current?tier.name:W.lowerRealm(tier.name);
  const pool=poolFor(realm,id);
  // Never manufacture a different realm version of an existing weapon.
  if(!pool.length)return finish(null);
  const book=pool[randomInt(pool.length)],old=record.books[book.id];
  const previousRefinement=Manuals.refinementFor(old);
  const quantity=old?Manuals.copyCount(old)+1:1;
  const refinement=old?Math.min(Manuals.MAX_REFINEMENT,previousRefinement+1):0;
  record.books[book.id]={...(old||{exp:0}),tierRealm:book.tierRealm,copies:{[book.tierRealm]:quantity},refinement};
  const drop={id:book.id,name:book.name,tierRealm:book.tierRealm,quantity:1,duplicate:!!old,retainedRealm:book.tierRealm,previousRefinement,refinement};
  room.manualDrops||={};room.manualDrops[uid]=drop;
  return finish(drop);
}
module.exports={roll,previewPools,poolFor};
