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
  const SKIN_NAMES = Object.freeze({
    [SKINS.sword]: '青雲・流風',
    [SKINS.totem]: '青雲・玄嶽',
    [SKINS.bow]: '青雲・牽星'
  });
  const SKIN_WEAPONS = Object.freeze({
    [SKINS.sword]: Object.freeze({ id: 'sword-wind', name: '流風靈劍' }),
    [SKINS.totem]: Object.freeze({ id: 'body-rock', name: '玄嶽圖騰' }),
    [SKINS.bow]: Object.freeze({ id: 'bow-star', name: '牽星靈弓' })
  });

  function allowsWeapon(skin, weaponId) {
    return typeof weaponId === 'string' && SKIN_WEAPONS[skin]?.id === weaponId;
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

  return Object.freeze({ SKINS, SKIN_NAMES, SKIN_WEAPONS, allowsWeapon, skinForWeapon, selectedSkin });
});
