// Canonical filenames for stamina-battle manual and skill artwork.
// Shared techniques reuse the base move's art; released weapons use approved paintings.
const BOOK_ART=Object.freeze({
  'bow-cloud':'/assets/weapons/bow-cloud-hd.webp',
  'bow-mountain':'/assets/weapons/bow-mountain-hd.webp',
  'bow-volley':'/assets/weapons/bow-volley-hd.webp',
  'bow-star':'/assets/weapons/bow-star-hd.webp',
  'bow-trap':'/assets/weapons/bow-trap-hd.webp',
  'bow-moon':'/assets/weapons/bow-moon-hd.webp',
  'sword-wind':'/assets/books/sword-wind.png',
  'sword-flight':'/assets/books/sword-flight.png',
  'sword-sky':'/assets/books/sword-sky.png',
  'body-rock':'/assets/books/body-rock.png',
  'body-dragon':'/assets/books/body-dragon.png',
  'body-tiger':'/assets/books/body-tiger.png',
  'sword-prism':'/assets/weapons/sword-prism-hd.webp',
  'body-bell':'/assets/weapons/body-bell-hd.webp',
  'sword-weave':'/assets/weapons/sword-weave-hd.webp',
  'body-mirror':'/assets/weapons/body-mirror-hd.webp',
  'sword-time':'/assets/weapons/sword-time-hd.webp',
  'body-gravity':'/assets/weapons/body-gravity-hd.webp'
});
const MOVE_ART=Object.freeze({
  'bow-cloud-pierce':'/assets/skills/bow-cloud-pierce.webp',
  'bow-cloud-rain':'/assets/skills/bow-cloud-rain.webp',
  'bow-cloud-retreat':'/assets/skills/bow-cloud-retreat.webp',
  'bow-moon-distance':'/assets/skills/bow-moon-distance.webp',
  'bow-moon-guard':'/assets/skills/bow-moon-guard.webp',
  'bow-moon-mark':'/assets/skills/bow-moon-mark.webp',
  'bow-mountain-push':'/assets/skills/bow-mountain-push.webp',
  'bow-mountain-screen':'/assets/skills/bow-mountain-screen.webp',
  'bow-mountain-storm':'/assets/skills/bow-mountain-storm.webp',
  'bow-star-core':'/assets/skills/bow-star-core.webp',
  'bow-star-pull':'/assets/skills/bow-star-pull.webp',
  'bow-trap-field':'/assets/skills/bow-trap-field.webp',
  'bow-trap-line':'/assets/skills/bow-trap-line.webp',
  'bow-trap-single':'/assets/skills/bow-trap-single.webp',
  'bow-volley-first':'/assets/skills/bow-volley-first.webp',
  'bow-volley-second':'/assets/skills/bow-volley-second.webp',
  'bow-volley-ten':'/assets/skills/bow-volley-ten.webp',
  'wind-slash':'/assets/skills/wind-slash.png',
  'wind-step':'/assets/skills/wind-step.png',
  'wind-thousand':'/assets/skills/wind-thousand.png',
  'flight-summon':'/assets/skills/flight-summon.png',
  'sky-cloud':'/assets/skills/sky-cloud.png',
  'sky-sever':'/assets/skills/sky-sever.png',
  'rock-fist':'/assets/skills/rock-fist.png',
  'rock-quake':'/assets/skills/rock-quake.png',
  'rock-break':'/assets/skills/rock-break.png',
  'dragon-guard':'/assets/skills/dragon-guard.png',
  'dragon-roar':'/assets/skills/dragon-roar.png',
  'tiger-step':'/assets/skills/tiger-step.png',
  'tiger-throw':'/assets/skills/tiger-throw.png',
  'prism-reflect':'/assets/skills/prism-reflect.webp',
  'prism-scatter':'/assets/skills/prism-scatter.webp',
  'bell-strike':'/assets/skills/bell-strike.webp',
  'bell-shock':'/assets/skills/bell-shock.webp',
  'bell-echo':'/assets/skills/bell-echo.webp',
  'weave-mark':'/assets/skills/weave-mark.webp',
  'weave-thread':'/assets/skills/weave-thread.webp',
  'weave-domain':'/assets/skills/weave-domain.webp',
  'mirror-strike':'/assets/skills/mirror-strike.webp',
  'mirror-summon':'/assets/skills/mirror-summon.webp',
  'mirror-swap':'/assets/skills/mirror-swap.webp',
  'time-slash':'/assets/skills/time-slash.webp',
  'time-double':'/assets/skills/time-double.webp',
  'time-union':'/assets/skills/time-union.webp',
  'gravity-strike':'/assets/skills/gravity-strike.webp',
  'gravity-core':'/assets/skills/gravity-core.webp',
  'bow-star-side':'/assets/skills/gravity-core.webp',
  'gravity-crash':'/assets/skills/gravity-crash.webp'
});
const SHARED_MOVES=Object.freeze({
  'flight-slash':'wind-slash', 'sky-pierce':'wind-slash', 'prism-slash':'wind-slash',
  'flight-break':'wind-thousand', 'dragon-strike':'rock-fist',
  'tiger-fist':'rock-fist'
});
export const bookArt=id=>(id==='sword-qingyun-founder'?'/assets/launch-celebration/founder-sword-icon.webp':BOOK_ART[id])||'';
export const skillArt=skill=>{
  const id=typeof skill==='string'?skill:(skill?.moveId||skill?.id);
  if(typeof id==='string'&&/^qingyun-(cut-cloud|return-wind|open-sky)$/.test(id))return '/assets/launch-celebration/'+id+'.webp';
  return MOVE_ART[id]||MOVE_ART[SHARED_MOVES[id]]||((typeof id==='string'&&id.startsWith('bow-'))?BOOK_ART[id.split('-').slice(0,2).join('-')]:'')||'';
};
