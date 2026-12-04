(function (root) {
  'use strict';
  // Keep the stage API for keyboard positioning; coordinates are CSS pixels.
  function fit({width,height,left=0,top=0,mode}={}) {
    width = Math.max(1,Number(width)||1); height = Math.max(1,Number(height)||1);
    left = Number(left)||0; top = Number(top)||0;
    mode = mode === 'landscape' || mode === 'portrait' ? mode : width >= height ? 'landscape' : 'portrait';
    return {mode,ratio:width/height,designWidth:width,designHeight:height,
      scale:1,width,height,left,top};
  }
  const api = Object.freeze({fit});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QAGameStageRules = api;
})(globalThis);
