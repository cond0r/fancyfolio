import { isRecord } from '../core/model.ts';
import type { BlockId, Editor, Picked, UploadImage } from '../core/types.ts';
import { blockElement } from './overlay.ts';
import { place } from './selection.ts';

async function uploaded(uploadImage: UploadImage, file: File): Promise<string | undefined> {
  try {
    return await uploadImage(file);
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

export function imagePicks(editor: Editor, uploadImage: UploadImage) {
  const latest = new Map<BlockId, object>();
  return async function pick(blockId: BlockId, file: File): Promise<Picked> {
    const id = {};
    latest.set(blockId, id);
    const src = await uploaded(uploadImage, file);
    if (latest.get(blockId) !== id) return 'dropped';
    latest.delete(blockId);
    const block = editor.view.blocks.get(blockId);
    if (block?.type !== 'image' || !isRecord(block.props) || block.props.src !== '') {
      return 'dropped';
    }
    if (src === undefined) return 'failed';
    try {
      editor.dispatch({ kind: 'setProps', blockId, props: { src } });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return 'failed';
    }
    return 'applied';
  };
}

export function bindImages(root: HTMLElement, editor: Editor, uploadImage: UploadImage) {
  const pick = imagePicks(editor, uploadImage);
  const controller = new AbortController();
  const show = (blockId: BlockId, text: string) => {
    const status = blockElement(root, blockId)?.querySelector('[data-ff-upload]');
    if (status) status.textContent = text;
  };
  const onClick = (event: MouseEvent) => {
    const button =
      event.target instanceof Element ? event.target.closest('[data-ff-choose]') : null;
    const blockId = button?.closest<HTMLElement>('[data-block-id]')?.dataset.blockId;
    if (blockId === undefined) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    const onChange = () => {
      const file = input.files?.[0];
      if (file === undefined) return;
      show(blockId, '');
      pick(blockId, file).then(
        (picked) => {
          if (picked === 'failed') show(blockId, 'Upload failed');
          if (picked === 'applied' && document.activeElement === button) {
            place(root, { kind: 'text', blockId, field: 'caption', from: 0, to: 0 });
          }
        },
        (error: unknown) => {
          console.error(error);
          show(blockId, 'Upload failed');
        },
      );
    };
    input.addEventListener('change', onChange, { once: true, signal: controller.signal });
    input.click();
  };
  root.addEventListener('click', onClick, { signal: controller.signal });
  return () => controller.abort();
}
