// One cancellable timer chain for each line. All input paths share the same
// gate: early presses neither reveal the remaining characters nor advance.
export function createStoryTextGate({write,onStatus=()=>{},schedule=setTimeout,cancel=clearTimeout,
 characterMs=55,punctuationMs=120,holdMs=650,shortHoldMs=950,reduced=false}={}){
 let timer=null,generation=0,phase='waiting';
 const setPhase=value=>{phase=value;onStatus(value);};
 function clear(){generation++;if(timer!==null)cancel(timer);timer=null;}
 function later(fn,ms,token){timer=schedule(()=>{timer=null;if(token===generation)fn();},ms);}
 function waitForLine(){clear();write('');setPhase('waiting');}
 function play(text){
   clear();const token=generation,value=String(text??'');
   const chars=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('zh-Hant',{granularity:'grapheme'}).segment(value),x=>x.segment):Array.from(value);
   write('');setPhase('typing');
   let i=0,shown='';
   function hold(){setPhase('reading');later(()=>setPhase('ready'),chars.length<=3?shortHoldMs:holdMs,token);}
   function step(){const char=chars[i++];shown+=char;write(shown);if(i===chars.length){hold();return;}
     later(step,characterMs+(/[，。！？、；：…,.!?]/u.test(char)?punctuationMs:0),token);}
   if(!chars.length){setPhase('waiting');return;}
   if(reduced){write(value);hold();return;}
   later(step,characterMs,token);
 }
 function consume(){if(phase!=='ready')return false;clear();setPhase('closed');return true;}
 function stop(){clear();setPhase('closed');}
 return {play,waitForLine,consume,stop,get phase(){return phase;}};
}
