// Guard malformed math from untrusted AI/bank text before MathJax attempts typesetting.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QAMathGuard = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const escape = text => String(text ?? '').replace(/[&<>"']/g,
    c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function isEscaped(text, at) {
    let count = 0;
    for (let k = at - 1; k >= 0 && text[k] === '\\'; k--) count++;
    return count % 2 === 1;
  }
  function tokenAt(text, at) {
    if (isEscaped(text, at)) return null;
    for (const [mark, kind, open] of [
      ['$$', 'display-dollar', true], ['\\[', 'display-bracket', true],
      ['\\]', 'display-bracket', false], ['\\(', 'inline-bracket', true],
      ['\\)', 'inline-bracket', false], ['$', 'inline-dollar', true]
    ]) if (text.startsWith(mark, at)) return { mark, kind, open };
    return null;
  }
  const symbols = Object.freeze({times:'×',cdot:'·',div:'÷',pm:'±',mp:'∓',le:'≤',leq:'≤',ge:'≥',geq:'≥',ne:'≠',neq:'≠',
    approx:'≈',equiv:'≡',infty:'∞',pi:'π',theta:'θ',alpha:'α',beta:'β',gamma:'γ',delta:'δ',Delta:'Δ',lambda:'λ',mu:'μ',
    sigma:'σ',Sigma:'Σ',omega:'ω',Omega:'Ω',phi:'φ',epsilon:'ε',rho:'ρ',tau:'τ',nu:'ν',eta:'η',degree:'°',
    in:'∈',notin:'∉',subset:'⊂',subseteq:'⊆',cup:'∪',cap:'∩',emptyset:'∅',to:'→',rightarrow:'→',leftarrow:'←',leftrightarrow:'↔',
    Rightarrow:'⇒',Leftrightarrow:'⇔',rightleftharpoons:'⇌',leftrightharpoons:'⇋',rightleftarrows:'⇄',leftrightarrows:'⇆',uparrow:'↑',downarrow:'↓',longrightarrow:'⟶',longleftarrow:'⟵',longleftrightarrow:'⟷',therefore:'∴',because:'∵',ldots:'…',cdots:'⋯',angle:'∠',perp:'⊥',parallel:'∥'});
  const argumentsFor = Object.freeze({frac:2,dfrac:2,tfrac:2,sqrt:1,vec:1,overline:1,bar:1,hat:1,mathrm:1,mathbf:1,text:1,underline:1,binom:2,ce:1,pu:1});
  function decodeEntities(value) {
    const named = {lt:'<',gt:'>',amp:'&',quot:'"',apos:"'",nbsp:' ',times:'×',divide:'÷',plusmn:'±',radic:'√',infin:'∞',
      le:'≤',leq:'≤',ge:'≥',geq:'≥',ne:'≠',neq:'≠',...symbols};
    return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity,key) => {
      if (key[0] !== '#') return named[key] ?? entity;
      const code = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2),16) : Number(key.slice(1));
      return code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : entity;
    });
  }
  function argument(text, at) {
    let start = at;
    while (/\s/.test(text[start] || '') && start < text.length) start++;
    if (text[start] !== '{') return null;
    let depth = 1;
    for (let i = start + 1; i < text.length; i++) {
      if (!isEscaped(text,i)) {
        if (text[i] === '{') depth++;
        if (text[i] === '}' && --depth === 0) return {body:text.slice(start+1,i),end:i+1};
      }
    }
    return null;
  }
  function bareMath(prose, plain = false) {
    let output = '';
    for (let i = 0; i < prose.length;) {
      const command = prose[i] === '\\' && !isEscaped(prose,i) && /^\\([a-zA-Z]+)/.exec(prose.slice(i));
      if (!command) { output += prose[i++]; continue; }
      const name = command[1];
      if (plain && ['left','right'].includes(name)) { i += command[0].length; continue; }
      if (Object.hasOwn(symbols,name)) { output += symbols[name]; i += command[0].length; continue; }
      let end = i + command[0].length;
      const args = [];
      for (let n = 0; n < (argumentsFor[name] || 0); n++) {
        const arg = argument(prose,end);
        if (!arg) break;
        args.push(arg.body); end = arg.end;
      }
      if (argumentsFor[name] && args.length === argumentsFor[name]) {
        // Keep a bare upright element's explicit atom count/charge inside
        // the same math expression, e.g. \mathrm{SO}_4^{2-}.
        if(!plain&&name==='mathrm'){
          for(let k=0;k<2&&/[_^]/.test(prose[end]||'');k++){
            const script=argument(prose,end+1);
            if(script){end=script.end;continue;}
            const single=/^[0-9]/.exec(prose.slice(end+1));
            if(!single)break;
            // Only a single unambiguous digit; do not infer an unbraced charge.
            if(/[0-9+-]/.test(prose[end+2]||''))break;
            end+=2;
          }
        }
        if (!plain) output += '\\(' + prose.slice(i,end) + '\\)';
        else {
          const values = args.map(value => bareMath(value,true));
          if (['frac','dfrac','tfrac'].includes(name)) output += '('+values[0]+')/('+values[1]+')';
          else if (name === 'sqrt') output += '√('+values[0]+')';
          else if (name === 'vec') output += '向量 '+values[0];
          else if (name === 'binom') output += 'C('+values[0]+','+values[1]+')';
          else if (['bar','overline'].includes(name)) output += '上劃線('+values[0]+')';
          else if (name === 'hat') output += '帽號('+values[0]+')';
          else if (name === 'underline') output += '底線('+values[0]+')';
          else output += values[0];
        }
        i = end; continue;
      }
      output += command[0]; i += command[0].length;
    }
    return output;
  }
  // Infer only bounded known commands; ordinary Chinese/English and existing
  // delimited equations remain text and complete equations respectively.
  function normalizeMathText(value) {
    const text = decodeEntities(expandTextEscapes(value));
    const pattern = /(?<!\\)\$\$[\s\S]*?\$\$|(?<!\\)\\\[[\s\S]*?\\\]|(?<!\\)\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])*?\$/g;
    const prose = value => {
      const repaired = value.replace(/\\\\(?=(?:frac|dfrac|tfrac|sqrt|vec|overline|bar|hat|mathrm|mathbf|text|underline|binom|times|div|cdot|leq|geq|neq|pi|theta|alpha|beta|gamma|infty|ce|pu|rightleftharpoons|leftrightharpoons|rightarrow|leftarrow|longrightarrow|uparrow|downarrow)\b|[()[\]])/g, '\\');
      return repaired === value ? bareMath(value) : normalizeMathText(repaired);
    };
    let output = '', start = 0;
    for (const match of text.matchAll(pattern)) {
      output += prose(text.slice(start,match.index)) + match[0];
      start = match.index + match[0].length;
    }
    return output + prose(text.slice(start));
  }
  function readableMath(value) {
    const text = decodeEntities(expandTextEscapes(value));
    if (!inspect(text).valid) return text;
    return bareMath(text.replace(/\$\$|(?<!\\)\$|\\[()[\]]/g,''),true);
  }
  // Interpret serialized prose escapes outside math; never damage TeX commands.
  function expandTextEscapes(value) {
    const input = String(value ?? '');
    let output = '', mode = null;
    for (let i = 0; i < input.length;) {
      const token = tokenAt(input, i);
      const ending = token && mode && (
        (mode === 'inline-dollar' && token.mark === '$') ||
        (mode === 'display-dollar' && token.mark === '$$') ||
        (mode === 'inline-bracket' && token.mark === '\\)') ||
        (mode === 'display-bracket' && token.mark === '\\]')
      );
      if (token && ((!mode && token.open) || ending)) {
        output += token.mark;
        mode = ending ? null : token.kind;
        i += token.mark.length;
        continue;
      }
      if (!mode && input[i] === '\\' && !isEscaped(input, i)) {
        const tail = input.slice(i), pair = tail.slice(0, 2);
        if (tail.startsWith('\\r\\n')) { output += '\n'; i += 4; continue; }
        if (!/[a-z]/.test(input[i + 2] || '')) {
          if (pair === '\\n' || pair === '\\r') { output += '\n'; i += 2; continue; }
          if (pair === '\\t') { output += '\u3000'; i += 2; continue; }
        }
        if (pair === '\\"' || pair === '\\/') { output += input[i + 1]; i += 2; continue; }
        const surrogate = /^\\u([dD][89aAbB][0-9a-fA-F]{2})\\u([dD][c-fC-F][0-9a-fA-F]{2})/.exec(tail);
        if (surrogate) {
          output += String.fromCodePoint(0x10000 + ((parseInt(surrogate[1],16)-0xd800)<<10) + parseInt(surrogate[2],16)-0xdc00);
          i += surrogate[0].length; continue;
        }
        const unicode = /^\\u\{([0-9a-fA-F]{1,6})\}/.exec(tail) ||
          /^\\u([0-9a-fA-F]{4})(?![0-9a-fA-F])/.exec(tail) ||
          /^\\x([0-9a-fA-F]{2})(?![0-9a-fA-F])/.exec(tail);
        if (unicode) {
          const point = parseInt(unicode[1], 16);
          if (point >= 32 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)) {
            output += String.fromCodePoint(point); i += unicode[0].length; continue;
          }
        }
      }
      output += input[i++];
    }
    return output.replace(/\r\n?/g, '\n');
  }
  function validBody(body) {
    let depth = 0;
    const envs = [];
    let left = 0, right = 0;
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\' && !isEscaped(body, i)) {
        const env = /^\\(begin|end)\{([a-zA-Z*]+)\}/.exec(body.slice(i));
        if (env) {
          if (env[1] === 'begin') envs.push(env[2]);
          else if (envs.pop() !== env[2]) return false;
          i += env[0].length - 1;
          continue;
        }
        const delimiter = /^\\(left|right)(?=[^a-zA-Z]|$)/.exec(body.slice(i));
        if (delimiter) {
          if (delimiter[1] === 'left') left++;
          else right++;
          i += delimiter[0].length - 1;
          continue;
        }
      }
      if (body[i] === '{' && !isEscaped(body, i)) depth++;
      else if (body[i] === '}' && !isEscaped(body, i) && --depth < 0) return false;
    }
    return depth === 0 && envs.length === 0 && left === right;
  }
  function inspect(value) {
    const text = String(value ?? '');
    let mode = null, start = 0;
    let checked = 0;
    if (text.length > 12000) return { valid: false, reason: 'too-long' };
    for (let i = 0; i < text.length;) {
      const t = tokenAt(text, i);
      if (!mode) {
        if (t) {
          if (!t.open) return { valid: false, reason: 'unmatched-closing-delimiter' };
          mode = t.kind; start = i + t.mark.length;
          i += t.mark.length; continue;
        }
        i++; continue;
      }
      if (t) {
        const closing = mode === 'inline-dollar' && t.mark === '$' ||
          mode === 'display-dollar' && t.mark === '$$' ||
          mode === 'inline-bracket' && t.mark === '\\)' ||
          mode === 'display-bracket' && t.mark === '\\]';
        if (closing) {
          if (!validBody(text.slice(start, i))) return { valid: false, reason: 'unbalanced-tex' };
          mode = null; checked++;
          i += t.mark.length; continue;
        }
        // An opener embedded in TeX is often a malformed delimiter.
        if (t.open && (t.mark === '$$' || t.mark === '\\(' || t.mark === '\\['))
          return { valid: false, reason: 'mixed-delimiters' };
      }
      i++;
    }
    return mode ? { valid: false, reason: 'unclosed-math' } : { valid: true, expressions: checked };
  }
  // Check the original bytes as well as the exact normalized rendering input.
  // JSON escapes such as \f, \b, \t and \n can consume TeX command prefixes
  // without unbalancing dollar signs or braces. Never guess the missing symbol.
  const badControl=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/u;
  const lostPrefix=/(?:^|[\s=+\-*/(,])(?:rac|rac12|ext|imes|heta|neq|eq|ightarrow|egin|ar|eta|ho|u|abla|ight|loor|oxed)\s*(?=\{)/;
  // JSON can swallow \r at the start of an argument-free TeX arrow.
  // Match before normalization turns a carriage return into an ordinary line break.
  const lostArrow=/\r(?:ightarrow|ightleftharpoons|ightleftarrows|ightharpoon(?:up|down))(?=[^A-Za-z]|$)/;
  const lostEscape=/[\t\n\r](?:rac|ext|imes|heta|au|an|frac|binom|egin|eta|ar|oxed|ight|ho|loor|eq|e|ot|abla|u)(?=[^A-Za-z]|$)/;
  const knownCommands=new Set((
    'frac dfrac tfrac cfrac sqrt binom dbinom tbinom vec overrightarrow overleftarrow overleftrightarrow overline underline bar hat widehat tilde widetilde dot ddot acute grave breve check mathring '+
    'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa varkappa lambda mu nu xi omicron pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega digamma '+
    'times cdot div pm mp ast star circ bullet cap cup uplus sqcap sqcup vee wedge land lor setminus smallsetminus wr oplus ominus otimes oslash odot bigcirc triangleleft triangleright '+
    'le leq ge geq ne neq lneq gneq leqslant geqslant approx sim simeq cong equiv propto asymp doteq coloneqq ll gg lesssim gtrsim in notin ni subset subseteq supset supseteq subsetneq supsetneq nsubseteq nsupseteq parallel nparallel perp mid nmid models vdash dashv prec succ preceq succeq '+
    'to gets mapsto rightarrow leftarrow leftrightarrow Rightarrow Leftarrow Leftrightarrow longrightarrow longleftarrow longleftrightarrow Longrightarrow Longleftarrow Longleftrightarrow uparrow downarrow updownarrow Uparrow Downarrow Updownarrow nearrow searrow nwarrow swarrow hookrightarrow hookleftarrow xrightarrow xleftarrow rightleftharpoons leftrightharpoons rightleftarrows leftrightarrows rightharpoonup rightharpoondown leftharpoonup leftharpoondown longrightleftharpoons longleftrightarrows longLeftrightharpoons longRightleftharpoons xleftrightarrow xrightleftharpoons xLeftrightharpoons xRightleftharpoons tripledash '+
    'sum prod coprod int iint iiint oint oiint lim limsup liminf min max sup inf sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth exp log ln lg det dim ker gcd mod pmod bmod operatorname '+
    'infty partial nabla forall exists nexists neg lnot emptyset varnothing angle measuredangle triangle square Box Diamond top bot hbar ell imath jmath Re Im aleph prime degree therefore because ldots cdots vdots ddots dots dotsb dotsc '+
    'left right middle big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr langle rangle lceil rceil lfloor rfloor lvert rvert lVert rVert vert Vert backslash '+
    'mathrm mathbf mathit mathsf mathtt mathbb mathcal mathscr mathfrak boldsymbol bm text textrm textbf textit textsf texttt mbox hbox textnormal displaystyle textstyle scriptstyle scriptscriptstyle mathop mathord mathrel mathbin mathopen mathclose mathpunct mathinner '+
    'begin end cases matrix pmatrix bmatrix vmatrix Vmatrix array aligned alignedat gathered split equation tag notag nonumber over atop choose boxed overset underset stackrel substack limits nolimits overbrace underbrace phantom hphantom vphantom smash strut mathstrut '+
    'quad qquad enspace thinspace medspace thickspace negthinspace hspace kern mkern color textcolor cancel bcancel xcancel cancelto ce pu unicode percent complement surd checkmark blacksquare blacktriangle blacktriangledown lozenge'
  ).split(/\s+/));
  function tokenArgument(body,at){
    let i=at;while(i<body.length&&/\s/.test(body[i]))i++;
    if(i>=body.length||/[}^_&]/.test(body[i]))return -1;
    if(body[i]==='{'){const a=argument(body,i);return a&&a.body.trim()?a.end:-1;}
    if(body[i]==='\\'){const c=/^\\(?:[a-zA-Z]+|[^a-zA-Z])/.exec(body.slice(i));return c?i+c[0].length:-1;}
    return i+1;
  }
  function strictBody(body){
    if(!body.trim()||badControl.test(body)||lostEscape.test(body)||lostPrefix.test(body))return false;
    let delimiters=0;
    for(let i=0;i<body.length;i++){
      if(body[i]==='\\'&&!isEscaped(body,i)){
        if(body[i+1]==='\\'){
          if(!/\\begin\{(?:aligned|alignedat|gathered|split|cases|array|[pbvBV]?matrix)\*?\}/.test(body))return false;
          i++;continue;
        }
        const c=/^\\([a-zA-Z]+)/.exec(body.slice(i));
        if(!c)continue;
        const name=c[1];let end=i+c[0].length;
        if(!knownCommands.has(name))return false;
        // mhchem commands always require a nonempty braced argument.
        if(name==='ce'||name==='pu'){
          const a=argument(body,end);
          if(!a||!a.body.trim()||badControl.test(a.body)||lostEscape.test(a.body))return false;
          // The mhchem parser accepts its own bond/charge syntax. Do not
          // treat reaction arrows or atom counts as ordinary TeX operands.
        }
        if(name==='left')delimiters++;
        if(name==='right'&&--delimiters<0)return false;
        if(['frac','dfrac','tfrac','cfrac','binom','dbinom','tbinom','sqrt'].includes(name)){
          if(name==='sqrt'){
            while(/\s/.test(body[end]||'')&&end<body.length)end++;
            if(body[end]==='['){const close=body.indexOf(']',end+1);if(close<0||!body.slice(end+1,close).trim())return false;end=close+1;}
          }
          for(let k=0;k<(name==='sqrt'?1:2);k++){end=tokenArgument(body,end);if(end<0)return false;}
        }
        i+=c[0].length-1;continue;
      }
      if((body[i]==='^'||body[i]==='_')&&!isEscaped(body,i)&&tokenArgument(body,i+1)<0)return false;
    }
    return delimiters===0;
  }
  function inspectQuestionField(value){
    if(typeof value!=='string')return {valid:true};
    if(badControl.test(value)||lostArrow.test(value)||/[\t\n\r](?:ext|imes|heta|au|an|rac|egin|ightarrow|ight|ho|eq|abla|u|ot)(?=\{)/.test(value))
      return {valid:false,reason:'damaged-escape'};
    const normalized=normalizeMathText(value),basic=inspect(normalized);
    if(!basic.valid)return basic;
    let mode=null,start=0,prose='';
    for(let i=0;i<normalized.length;){
      const t=tokenAt(normalized,i);
      if(!mode){
        if(t?.open){mode=t.kind;start=i+t.mark.length;i=start;continue;}
        prose+=normalized[i++];continue;
      }
      const close=t&&(mode==='inline-dollar'&&t.mark==='$'||mode==='display-dollar'&&t.mark==='$$'||mode==='inline-bracket'&&t.mark==='\\)'||mode==='display-bracket'&&t.mark==='\\]');
      if(close){
        if(!strictBody(normalized.slice(start,i)))return {valid:false,reason:'invalid-tex-command-or-argument'};
        mode=null;i+=t.mark.length;continue;
      }
      i++;
    }
    // Outside math, reject demonstrably broken structured commands rather
    // than silently display e.g. "\frac{1}" or an unknown "\frca{1}{2}".
    if(/(?<!\\)\\(?:ce|pu)\b/.test(prose)||/(?<!\\)\\[a-zA-Z]{2,}\s*\{/.test(prose)||/(?:^|[\s=+\-*/(,])(?:rac|ext|imes|heta|egin|ightarrow)\s*\{/.test(prose))
      return {valid:false,reason:'bare-damaged-command'};
    return {valid:true,expressions:basic.expressions};
  }
  function fallback(value) {
    return '<span class="tex2jax_ignore quiz-math-fallback" title="原始數學式未能安全排版">' +
      escape(readableMath(value)).replace(/\n/g, '<br>') + '</span>';
  }
  return Object.freeze({ inspect, inspectQuestionField, fallback, escape, expandTextEscapes, normalizeMathText, readableMath });
});
