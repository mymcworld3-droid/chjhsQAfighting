(function (root, build) {
  const rules = build();
  if (typeof module === 'object' && module.exports) module.exports = rules;
  else root.QALaunchWeaponSkins = rules;
})(globalThis, () => {
  'use strict';

  // Keep existing collection slots so older selections remain usable.
  const SKINS = Object.freeze({
    sword: 'qingyun-liuguang',
    totem: 'qingyun-zhenyue',
    bow: 'qingyun-zhuxing'
  });

  function allowsWeapon(skin, weaponId) {
    return skin === SKINS.sword ? weaponId === 'sword-wind' : skin === SKINS.totem || skin === SKINS.bow;
  }

  function skinForWeapon(book) {
    const slot = book?.weaponType;
    const skin = Object.hasOwn(SKINS, slot) ? SKINS[slot] : '';
    return allowsWeapon(skin, book?.id) ? skin : '';
  }

  function selectedSkin(book, selected, collection) {
    const skin = skinForWeapon(book);
    return skin && selected?.[book.weaponType] === skin && collection?.[skin]?.category === 'skin' ? skin : '';
  }

  return Object.freeze({ SKINS, allowsWeapon, skinForWeapon, selectedSkin });
});
