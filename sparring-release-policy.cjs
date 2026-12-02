'use strict';
// Public fair 1v1 on D1 only. Keep the explicit pilot and emergency off modes.
// No automatic trust migration from legacy browser-writable account statistics.
const validUid=v=>typeof v==='string'&&/^[^/\x00-\x20\x7f,]{1,128}$/.test(v)&&!['.','..'].includes(v);
function config(env=process.env){
  const uids=String(env.SPARRING_PILOT_UIDS||'').split(',').map(v=>v.trim()).filter(Boolean);
  const mode=env.SPARRING_RELEASE_MODE===undefined?'public':env.SPARRING_RELEASE_MODE;
  const pilot=mode==='pilot'&&uids.length>=2&&uids.length<=20&&uids.every(validUid)&&new Set(uids).size===uids.length;
  const enabled=env.GAME_DATA_BACKEND==='d1'&&(mode==='public'||pilot);
  return Object.freeze({enabled,pilot:enabled&&pilot,uids:Object.freeze(enabled&&pilot?uids:[])});
}
const ACTIVE=config();
const fail=(message,status=403)=>{throw Object.assign(Error(message),{status});};
function createPolicy(c){
  const allows=uid=>!c.enabled||validUid(uid)&&(!c.pilot||c.uids.includes(uid));
  const allowedSettings=s=>!c.enabled||s?.powerMode==='fair'&&s.format==='1v1';
  const allowedRoom=r=>!c.enabled||Boolean(r&&allowedSettings(r.settings)&&Array.isArray(r.members)&&r.members.length>=1&&r.members.length<=2&&r.members.every(m=>allows(m.uid)));
  const allowedMatch=m=>!c.enabled||Boolean(m&&allowedSettings(m.settings)&&Array.isArray(m.teams)&&m.teams.length===2&&m.teams.every(t=>allows(t.uid)));
  return Object.freeze({allows,allowedSettings,allowedRoom,allowedMatch,
    guard(db,uid){
      if(!c.enabled)return;
      if(!allows(uid))fail('玩家切磋尚未對此帳號開放');
      if(db?.isD1!==true||db.role!=='A')fail('切磋資料庫尚未通過安全驗證',503);
    },
    settings(s){if(!allowedSettings(s))fail('自由切磋須完成戰力來源驗證，目前僅開放公平切磋',409);},
    room(r){if(!allowedRoom(r))fail('此切磋房間尚未通過發布權限驗證');},
    match(m){if(!allowedMatch(m))fail('此切磋場次尚未通過發布權限驗證');},
    peer(uid){if(!allows(uid))fail('此玩家尚未取得切磋測試資格');}
  });
}
module.exports=Object.freeze({config,createPolicy,ACTIVE,policy:createPolicy(ACTIVE)});
