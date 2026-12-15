/// <reference types="vite/client" />
import { colors } from '@fancyfolio/editor/dialect';
import palette from '@fancyfolio/editor/palette.css?raw';
import { describe, expect, it } from 'vitest';

describe('the package root', () => {
  it('exports ./palette.css with a token for every palette colour', () => {
    for (const name of Object.keys(colors)) expect(palette).toContain(`--ff-color-${name}:`);
  });
});
