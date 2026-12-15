// Shared permanent entrance gates. Current cultivation still drives realm/rewards.
(function (root) {
  'use strict';
  const REALMS = Object.freeze([0, 20, 80, 120, 240, 480, 840, 1320, 1920]);
  const PLACES = Object.freeze([
    { id: 'meditation', name: '修煉室', threshold: 80, realm: '金丹境', tab: 'core' },
    { id: 'forge', name: '鍛造坊', threshold: 20, realm: '築基初期', tab: 'refinery' },
    { id: 'vault', name: '寶庫', threshold: 20, realm: '築基初期', tab: 'bag' },
    { id: 'secret', name: '秘境', threshold: 20, realm: '築基期', page: 'page-raid' },
    { id: 'status', name: '狀態', threshold: 0, realm: '', tab: 'status' },
    { id: 'rank', name: '仙榜', threshold: 0, realm: '', page: 'page-rank' }
  ].map(Object.freeze));
  const ACTIVITIES = Object.freeze({
    'weapon-dungeon': Object.freeze({threshold:20,realm:'築基',name:'武器副本'}),
    'demon-domain': Object.freeze({threshold:80,realm:'金丹',name:'魔域'}),
    'sandbox': Object.freeze({threshold:80,realm:'金丹',name:'沙盒探索'})
  });
  const number = value => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
  function realmScore(value) {
    const score = number(value);
    return REALMS.findLast(threshold => score >= threshold) || 0;
  }
  function savedScore(player) {
    const access=player?.trainingAccess;
    if(access?.version===2)return realmScore(access.highestRealmScore);
    if(access?.version===1){const legacy=[0,6,28,68,188,428,788,1268,1868];return REALMS[legacy.findLastIndex(t=>number(access.highestRealmScore)>=t)]||0;}
    return 0;
  }
  function legacyScore(player) {
    // A remotely saved core or invested soul branches proves earlier access.
    // Empty default/local preview objects do not unlock a new account.
    const training = player?.cultivationTraining;
    const core = training?.announced === true && (training?.equippedCore?.type || training?.core?.type);
    const soul = Object.values(player?.nascentSoulGrowth?.branches || {}).some(value => number(value) > 0);
    return core ? (soul ? 120 : 80) : 0;
  }
  function score(player) {
    const gate=player?.stats?.realmDungeonGateV1;
    if(gate?.manualPromotion===true){const attained=realmScore(gate.highestScore),next=REALMS.find(v=>v>attained);return Math.max(attained,next===undefined?number(player.stats.totalScore):Math.min(number(player.stats.totalScore),next-1));}
    return Math.max(number(player?.stats?.totalScore), gate?.version===2?realmScore(gate.highestScore):0, savedScore(player), legacyScore(player));
  }
  // Realm breakthroughs permanently add 100 max HP each after Foundation Establishment.
  // Use attained-realm access (including saved highest realm) so correcting an answer
  // cannot remove health already earned. This is a combat projection, not a DB write.
  function hpBonus(player) {
    const attained = score(player);
    return 100 * REALMS.filter(threshold => threshold >= 80 && threshold <= attained).length;
  }
  function record(player, previous = 0) {
    return { version: 2, highestRealmScore: realmScore(player?.stats?.realmDungeonGateV1?.manualPromotion===true?score(player):Math.max(score(player), number(previous))) };
  }
  function allows(player, threshold) { return score(player) >= number(threshold); }
  function activityAllows(player,id){return Object.hasOwn(ACTIVITIES,id)&&!!player?.stats&&allows(player,ACTIVITIES[id].threshold);}
  function activityAllowsAccount(player,uid,id){return !!uid&&(!player?.uid||player.uid===uid)&&activityAllows(player,id);}
  function activityMessage(id){const a=Object.hasOwn(ACTIVITIES,id)?ACTIVITIES[id]:null;return a?a.realm+'期解鎖'+a.name:'玩法尚未開放';}
  const api = Object.freeze({ REALMS, PLACES, ACTIVITIES, number, realmScore, savedScore, legacyScore, score, hpBonus, record, allows, activityAllows, activityAllowsAccount, activityMessage });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QATrainingAccessRules = api;
})(globalThis);
