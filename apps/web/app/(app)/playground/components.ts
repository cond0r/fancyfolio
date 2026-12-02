import { codecs as editorCodecs } from '@fancyfolio/editor/markdown';
import { portfolio } from '@fancyfolio/editor/portfolio';
import type { Codecs } from '@fancyfolio/editor/types';

const sample = /^\/playground\/[\w-]+\.webp$/;

export const components = portfolio({ safeSrc: (src) => sample.test(src) });

export const codecs: Codecs<typeof components> = editorCodecs;
