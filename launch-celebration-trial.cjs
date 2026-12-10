'use strict';

const Combat = require('./public/cultivation/tactical-rules.js');
const Manuals = require('./public/cultivation/manual-rules.js');
const { WEAPON_ID, TRIALS, fail } = require('./launch-celebration-rules.cjs');

const SKILLS = ['qingyun-cut-cloud', 'qingyun-return-wind', 'qingyun-open-sky'];
const STAGES = [
  { player: [1, 3], enemy: [3, 3], hp: 295, attack: 16, required: 0 },
  { player: [2, 3], enemy: [5, 3], hp: 470, attack: 25, required: 1 },
  { player: [1, 3], enemy: [6, 3], hp: 1760, attack: 165, required: 2, boss: true }
];
const point = ([x, y]) => ({ x, y });

function start(id, uid, stage, now, permanent) {
  const level = permanent ? 2 : stage;
  const spec = STAGES[level];
  const combat = Combat.create({ id, now, players: [{
    uid, name: '青雲修士', atk: 420, maxHp: 1100, trainingAccessScore: 240,
    manualSkills: SKILLS, manualWeaponMode: true, manualRulesVersion: 4,
    manualWeaponIds: [WEAPON_ID, null], manualSkillLevels: Object.fromEntries(SKILLS.map(skill => [skill, 10])),
    manualBaseAttack: 200, manualBaseMaxHp: 1000, manualEquipmentAttack: 220, manualEquipmentMaxHp: 100
  }] });
  Object.assign(combat, { width: 9, height: 7, blocks: [{ x: 4, y: 1 }, { x: 4, y: 5 }, { x: 7, y: 1 }] });
  const [player] = combat.actors;
  Object.assign(player, point(spec.player), { stamina: Combat.LIMITS.stamina });
  const spawn = point(spec.enemy);
  combat.actors = [player, Combat.actor({
    uid: 'ancestral-guardian', team: 'monster', name: spec.boss ? '祖庭劍靈・守山' : '練劍傀儡', species: spec.boss ? 18 : 0,
    boss: Boolean(spec.boss), level: 1, maxHp: spec.hp, atk: spec.attack, bot: true, role: 'guard', home: spawn
  }, spawn)];
  Combat.prepareIntents(combat);
  return { stage: level, permanent, combat, demonstrated: false };
}

function act(run, uid, input, now) {
  const { type, skillId, x, y, revision } = input;
  if (revision !== run.combat.revision) throw fail('戰場已更新，請重新同步');
  if (run.combat.status !== 'active') throw fail('本場試煉已結束');
  if (!['manual', 'move', 'end'].includes(type)) throw fail('試煉指令無效', 400);
  if (type === 'manual' && !SKILLS.includes(skillId)) throw fail('試煉技能無效', 400);
  if (type !== 'end' && (!Number.isInteger(x) || !Number.isInteger(y) || !Combat.inside(run.combat, { x, y }))) throw fail('試煉目標無效', 400);

  let combat;
  try { combat = Combat.apply(run.combat, uid, { type, skillId, x, y }, now); }
  catch (error) { throw fail(error.message); }
  const [before, priorEnemy] = run.combat.actors, [after, enemy] = combat.actors;
  const observed = type === 'manual' && skillId === SKILLS[STAGES[run.stage].required] &&
    enemy.hp < priorEnemy.hp && (run.stage !== 1 || Combat.dist(before, after) === 1);
  if (type === 'end' && combat.status === 'active') after.stamina = Combat.LIMITS.stamina;
  return { ...run, combat, demonstrated: run.demonstrated || observed };
}

function view(run) {
  if (!run) return null;
  const { combat } = run;
  return {
    id: combat.id, stage: run.stage, permanent: run.permanent, name: TRIALS[run.stage].name,
    hint: TRIALS[run.stage].hint, width: combat.width, height: combat.height, blocks: combat.blocks,
    actors: combat.actors.map(({ uid, name, bot, boss, x, y, hp, maxHp, stamina, footprint, intent }) =>
      ({ uid, name, bot, x, y, hp, maxHp, stamina, ...(boss ? { boss } : {}), ...(footprint ? { footprint } : {}), ...(intent ? { intent } : {}) })),
    turn: combat.turn, revision: combat.revision, status: combat.status, won: combat.winner === 'player' && run.demonstrated,
    demonstrated: run.demonstrated, skills: SKILLS.map(id => {
      const { name, cost, range, description } = Manuals.BY_SKILL[id];
      return { id, name, cost, range, description };
    }),
    events: combat.events.slice(-8).map(({ id, type, actor, text, skill, animation }) => ({ id, type, actor, text, skill, animation }))
  };
}
module.exports = { start, act, view };
