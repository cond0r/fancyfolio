import { expect, it } from 'vitest';
import { LIMITS } from '../../packages/contracts/src/limits.ts';
import { maxBlocks, maxMarks, maxText } from '../../packages/editor/src/core/document.ts';

it('caps a stored document in the editor at the contract limits', () => {
  expect({ blocks: maxBlocks, marks: maxMarks, text: maxText }).toEqual({
    blocks: LIMITS.blocks,
    marks: LIMITS.marks,
    text: LIMITS.bodyMd,
  });
});
