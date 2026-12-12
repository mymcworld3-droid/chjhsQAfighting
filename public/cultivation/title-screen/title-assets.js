const local = '/assets/title-screen/';
const training = '/assets/training/layers/';

export const titleArt = {
  wordmark: `${local}wordmark.svg`,
  sword: `${local}sword.webp`,
  layers: [
    ['far', `${training}landscape-far.webp`, `${training}portrait-far.webp`],
    ['middle', `${training}landscape-mountains-middle.webp`, `${training}portrait-mountains-middle.webp`],
    ['sea', `${training}landscape-cloud-far.webp`, `${training}portrait-cloud-far.webp`],
    ['palace', `${local}palace.webp`],
    ['mist-back', `${training}landscape-cloud-middle.webp`, `${training}portrait-cloud-middle.webp`],
    ['cliff-left', `${local}cliff-left.webp`],
    ['cliff-right', `${local}cliff-right.webp`],
    ['altar', `${local}altar.webp`]
  ],
  frontMist: ['mist-front', `${training}landscape-cloud-near.webp`, `${training}portrait-cloud-near.webp`]
};
