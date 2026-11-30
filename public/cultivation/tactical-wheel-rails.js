// Keep storage slots intact when empty weapons disappear from the visible rail.
export function weaponRailOptions(weaponIds,books){
  const weapons=weaponIds.flatMap((id,slot)=>id?[{
    value:'weapon:'+slot,slot,name:books[id]?.name||id
  }]:[]);
  return [{value:'move',name:'移動'},
    ...(weapons.length?weapons:[{value:'attack',name:'攻擊'}])];
}
// Both right-hand rails run from the bottom station to the top station.
export const RAIL_LANES=Object.freeze({
  outer:Object.freeze({inner:79,outer:95}),
  inner:Object.freeze({inner:54,outer:70})
});
export function railAngle(index,count){return -180+90*(index+.5)/Math.max(1,count);}
export function railIndex(angle,count){
  return Math.max(0,Math.min(count-1,Math.floor((angle+180)*count/90)));
}
export function railSlicePath(kind,count){
  const {inner,outer}=RAIL_LANES[kind];
  const half=Math.min(38,90/Math.max(1,count)*.7)/2;
  const point=(angle,radius)=>{
    const rad=angle*Math.PI/180;
    return (100+radius*Math.cos(rad)).toFixed(4)+' '+(100+radius*Math.sin(rad)).toFixed(4);
  };
  return 'M '+point(-135-half,outer)+' A '+outer+' '+outer+' 0 0 1 '+point(-135+half,outer)+
    ' L '+point(-135+half,inner)+' A '+inner+' '+inner+' 0 0 0 '+point(-135-half,inner)+' Z';
}
export function syncRail(slider,index,count){
  slider.toggleAttribute('hidden',index<0||!count);
  if(slider.dataset.count!==String(count)){
    slider.querySelector('path').setAttribute('d',railSlicePath(slider.dataset.rail,count));
    slider.dataset.count=String(count);
  }
  if(!slider.classList.contains('is-dragging')){
    slider.querySelector('g').style.transform='rotate('+(railAngle(index,count)+135)+'deg)';
  }
}

// Hit sectors stay clipped to their own rail. Their readable labels live in a
// separate, non-interactive layer so small screens cannot clip Chinese glyphs.
export function syncRailLabels(wheel,kind){
  let layer=wheel.querySelector('[data-rail-labels="'+kind+'"]');
  if(!layer){
    layer=document.createElement('div');
    layer.className='tc-rw-label-layer tc-rw-label-layer--'+kind;
    layer.dataset.railLabels=kind;layer.setAttribute('aria-hidden','true');
    wheel.append(layer);
  }
  const buttons=[...wheel.querySelectorAll('.tc-rw-'+kind+' > button')];
  while(layer.childElementCount>buttons.length)layer.lastElementChild.remove();
  buttons.forEach((button,index)=>{
    const source=button.querySelector('.tc-rw-sector-label');
    let label=layer.children[index];
    if(!label){label=source.cloneNode(true);layer.append(label);}
    if(label.innerHTML!==source.innerHTML)label.innerHTML=source.innerHTML;
    label.style.cssText=source.style.cssText;
    label.classList.toggle('is-selected',button.getAttribute('aria-pressed')==='true');
    label.classList.toggle('is-disabled',button.disabled);
    label.classList.toggle('is-unavailable',button.classList.contains('is-unavailable'));
  });
}

export function installWheelRails(wheel,{select,restore,isLocked,suppressClick,allowClick=()=>{}}){
  let pointer=null;
  const groupFor=button=>button.closest('.tc-rw-outer,.tc-rw-inner');
  const buttonsFor=group=>[...group.querySelectorAll('button.tc-rw-sector')];
  const valueFor=button=>button.dataset.weaponChoice!==undefined?
    'weapon:'+button.dataset.weaponChoice:button.dataset.wheelChoice||button.dataset.wheelAction||button.dataset.skillId;
  const finish=(event,cancel=false)=>{
    if(!pointer||pointer.id!==event.pointerId)return;
    const gesture=pointer;pointer=null;
    gesture.slider.classList.remove('is-dragging');
    wheel.classList.remove('is-dragging');
    if(wheel.hasPointerCapture?.(event.pointerId))wheel.releasePointerCapture(event.pointerId);
    if(gesture.moved){
      suppressClick();
      const buttons=buttonsFor(gesture.group);
      const button=buttons[railIndex(gesture.angle,buttons.length)];
      // A poll, loadout edit or disappearing flying sword can replace a lane
      // during a gesture. Never select an option from the previous lane.
      if(!cancel&&!isLocked()&&gesture.start.isConnected&&button&&!button.disabled)
        select(valueFor(button));
    }
    restore();
  };
  wheel.addEventListener('pointerdown',event=>{
    if(pointer||isLocked()||event.isPrimary===false||event.button!==0)return;
    const button=event.target.closest('button.tc-rw-sector');
    if(!button||button.disabled)return;
    // Suppress only the synthetic click from the completed drag. A distinct
    // physical tap must remain usable even inside the 350 ms suppression window.
    allowClick();
    const group=groupFor(button),kind=group.classList.contains('tc-rw-outer')?'outer':'inner';
    pointer={id:event.pointerId,x:event.clientX,y:event.clientY,start:button,group,
      slider:wheel.querySelector('[data-rail="'+kind+'"]'),moved:false,angle:0};
  });
  wheel.addEventListener('pointermove',event=>{
    if(!pointer||pointer.id!==event.pointerId)return;
    if(isLocked()||!pointer.start.isConnected){finish(event,true);return;}
    if(!pointer.moved&&Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)<7)return;
    if(!pointer.moved){
      pointer.moved=true;
      try{wheel.setPointerCapture(event.pointerId);}catch(_){}
      pointer.slider.classList.add('is-dragging');wheel.classList.add('is-dragging');
    }
    const bounds=wheel.getBoundingClientRect(),count=buttonsFor(pointer.group).length;
    const angle=Math.atan2(event.clientY-bounds.bottom,event.clientX-bounds.right)*180/Math.PI;
    pointer.angle=Math.max(railAngle(0,count),Math.min(railAngle(count-1,count),angle));
    pointer.slider.querySelector('g').style.transform='rotate('+(pointer.angle+135)+'deg)';
    event.preventDefault();
  });
  wheel.addEventListener('pointerup',event=>finish(event));
  wheel.addEventListener('pointercancel',event=>finish(event,true));
  wheel.addEventListener('lostpointercapture',event=>finish(event,true));
  wheel.addEventListener('keydown',event=>{
    const direction={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1}[event.key];
    if(!direction&&!['Home','End'].includes(event.key))return;
    const button=event.target.closest('button.tc-rw-sector');
    if(!button||button.disabled||isLocked())return;
    const buttons=buttonsFor(groupFor(button)).filter(item=>!item.disabled);
    let index=buttons.indexOf(button);
    index=event.key==='Home'?0:event.key==='End'?buttons.length-1:
      Math.max(0,Math.min(buttons.length-1,index+direction));
    event.preventDefault();event.stopPropagation();
    select(valueFor(buttons[index]));buttons[index].focus({preventScroll:true});
  });
}

// The shared ActionWheel uses independent physical buttons, not annular hit areas.
// Legacy rail helpers above are retained for compatibility, never mounted here.
export function actionStationPosition(index,count,kind){
  const angle=railAngle(index,count)*Math.PI/180;
  const radius=kind==='outer'?87:57;
  return {x:100+radius*Math.cos(angle),y:100+radius*Math.sin(angle)};
}
export function placeActionStation(button,label,index,count,kind){
  const {x,y}=actionStationPosition(index,count,kind);
  button.style.left=x.toFixed(3)+'%';button.style.top=y.toFixed(3)+'%';
  button.dataset.stationKind=kind;
  label.style.left='50%';label.style.top='50%';
}
export function actionStationGlyph(entry){
  if(entry.value==='move')return '↗';
  if(entry.value==='attack')return '攻';
  const name=String(entry.name||'').replace(/(?:圖騰|靈劍|長劍|法杖|拳套|雙刃)$/,'');
  return Array.from(name).pop()||'武';
}
// Only equipped weapon stations use the canonical artwork. Movement and
// unarmed attacks retain their existing readable action glyphs.
export function renderWeaponStationLabel(button,label,entry,weaponId,art){
  const doc=label.ownerDocument;
  const glyph=doc.createElement('span');glyph.className='qa-weapon-glyph';
  glyph.textContent=actionStationGlyph(entry);glyph.setAttribute('aria-hidden','true');
  if(weaponId){
    button.dataset.weaponArtStation=weaponId;
    const url=art(weaponId);
    if(url){
      const image=doc.createElement('img');image.className='qa-wheel-weapon-art';
      image.alt='';image.draggable=false;image.decoding='async';
      glyph.hidden=true;
      image.addEventListener('error',()=>{image.hidden=true;glyph.hidden=false;},{once:true});
      image.src=url;label.append(image);
    }
  }
  const title=doc.createElement('strong');title.textContent=entry.name;
  label.append(glyph,title);
}
export function setActionStationCost(button,price){
  const fee=button.querySelector('.tc-rw-price');
  const match=String(price).match(/^(\d+) 體力$/);
  fee.textContent=match?match[1]:price;
  fee.classList.toggle('qa-numeric-cost',!!match);
}
export function installActionStations(wheel,{select,isLocked}){
  // Native click remains the single pointer action; keyboard navigation uses
  // the same selection callback. No pointer capture, drag or slider.
  wheel.addEventListener('keydown',event=>{
    const direction={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1}[event.key];
    if(!direction&&!['Home','End'].includes(event.key))return;
    const button=event.target.closest('button[data-station-kind]');
    if(!button||button.disabled||isLocked())return;
    const group=button.closest('.tc-rw-outer,.tc-rw-inner');
    const buttons=[...group.querySelectorAll('button[data-station-kind]')].filter(n=>!n.disabled);
    const index=event.key==='Home'?0:event.key==='End'?buttons.length-1:
      Math.max(0,Math.min(buttons.length-1,buttons.indexOf(button)+direction));
    const next=buttons[index];if(!next)return;
    event.preventDefault();event.stopPropagation();
    select(next.dataset.weaponChoice!==undefined?'weapon:'+next.dataset.weaponChoice:
      next.dataset.wheelChoice||next.dataset.wheelAction||next.dataset.skillId);
    next.focus({preventScroll:true});
  });
}
export function createActionWheel(ring){
  const wheel=ring.ownerDocument.createElement('div');
  wheel.className='tc-rightwheel-v3 qa-action-stations';
  ring.dataset.interaction='direct-stations';
  wheel.innerHTML='<svg class="tc-rw-guides" viewBox="0 0 100 100" aria-hidden="true" focusable="false">'+
    '<path d="M 100 1 A 99 99 0 0 0 1 100"/>'+
    '<path d="M 100 16 A 84 84 0 0 0 16 100"/>'+
    '<path d="M 100 43 A 57 57 0 0 0 43 100"/>'+
    '</svg>'+
    '<div class="tc-rw-outer" role="group" aria-label="武器與移動"></div>'+
    '<div class="tc-rw-inner" role="group" aria-label="技能與移動對象"></div>'+
    '<span class="tc-rw-empty" role="status" hidden></span>';
  ring.append(wheel);return wheel;
}
