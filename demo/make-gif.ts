import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const clips = join(root, 'test-results', 'demo', 'clips');
const gif = join(root, '.github', 'assets', 'editor.gif');

const filter = [
  '[0:v]fps=10,scale=800:-2:flags=lanczos,setsar=1[solo]',
  '[1:v][2:v]hstack=inputs=2,fps=10,scale=800:-2:flags=lanczos,setsar=1[pair]',
  '[solo][pair]concat=n=2:v=1:a=0,split[frames][sample]',
  '[sample]palettegen=max_colors=64:stats_mode=diff[palette]',
  '[frames][palette]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
].join(';');

execFileSync(
  'ffmpeg',
  [
    '-y',
    '-loglevel',
    'error',
    ...['solo', 'left', 'right'].flatMap((clip) => ['-i', join(clips, `${clip}.webm`)]),
    '-filter_complex',
    filter,
    '-loop',
    '0',
    gif,
  ],
  { stdio: 'inherit' },
);
console.log(`${gif}: ${(statSync(gif).size / 1024 / 1024).toFixed(1)} MB`);
