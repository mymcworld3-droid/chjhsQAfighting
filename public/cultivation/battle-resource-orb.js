import {dungeonEnergySegments} from './dungeon-quarter-controls.js';
// Shared presentation; the adapters own eligibility, rules and server snapshots.
export function resourceOrbValues(value,maximum){
  const max=Number.isSafeInteger(maximum)&&maximum>0?maximum:1;
  const amount=Number.isFinite(Number(value))?Math.max(0,Math.min(max,Number(value))):0;
  return {amount,max,filled:Math.floor(amount)};
}
function ringMarkup(max){
  return '<svg class="tc-energy-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">'+
    '<path class="tc-energy-track" d="M 0 10 A 90 90 0 0 1 90 100"></path>'+
    dungeonEnergySegments(max).replace(/data-dm-energy-segment="(\d+)"/g,'data-energy-segment="$1" data-dm-energy-segment="$1"')+'</svg>';
}
export function mountResourceOrb(orb,button,{number=null,maximum=10,label='答題充能'}={}){
  orb.classList.add('qa-resource-orb');
  const doc=orb.ownerDocument;
  const oldRing=orb.querySelector('.tc-energy-ring');
  if(oldRing)oldRing.remove();
  orb.insertAdjacentHTML('afterbegin',ringMarkup(maximum));
  orb.dataset.resourceMax=String(maximum);
  const amount=number||doc.createElement('span');
  amount.className='tc-energy-number';amount.setAttribute('data-energy-number','');amount.setAttribute('aria-hidden','true');
  if(!number)amount.textContent='0';
  const value=doc.createElement('span');value.className='qa-resource-value';value.setAttribute('aria-hidden','true');
  const title=doc.createElement('span');title.className='qa-resource-title';title.textContent='體力';
  const limit=doc.createElement('span');limit.className='qa-resource-limit';limit.textContent='/ '+maximum;
  const line=doc.createElement('span');line.className='qa-resource-line';line.append(amount,limit);
  value.append(title,line);
  const caption=doc.createElement('span');caption.className='tc-charge-label';caption.setAttribute('data-charge-label','');caption.setAttribute('aria-hidden','true');caption.textContent=label;
  button.replaceChildren(value,caption);
  orb.append(button);
}
export function updateResourceOrb(orb,{value,maximum=10,label}){
  if(!orb)return;
  const {amount,max,filled}=resourceOrbValues(value,maximum);
  if(orb.dataset.resourceMax!==String(max)){
    orb.querySelector('.tc-energy-ring')?.remove();orb.insertAdjacentHTML('afterbegin',ringMarkup(max));
    orb.dataset.resourceMax=String(max);
  }
  const number=orb.querySelector('[data-energy-number]'),limit=orb.querySelector('.qa-resource-limit'),caption=orb.querySelector('[data-charge-label]');
  if(number&&number.textContent!==String(amount))number.textContent=String(amount);
  if(limit&&limit.textContent!=='/ '+max)limit.textContent='/ '+max;
  if(caption&&typeof label==='string'&&caption.textContent!==label)caption.textContent=label;
  orb.querySelectorAll('[data-energy-segment]').forEach(segment=>segment.classList.toggle('is-filled',Number(segment.dataset.energySegment)<filled));
}
