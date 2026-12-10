import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { JsonLd } from '../lib/json-ld.tsx';
import { serializeJsonLd } from '../lib/serialize-json-ld.ts';

describe('serializeJsonLd', () => {
  it('escapes <, >, &, U+2028 and U+2029 as JSON unicode escapes', () => {
    const value = { name: '</script><b>&\u2028\u2029' };
    expect(serializeJsonLd(value)).toBe(
      '{"name":"\\u003c/script\\u003e\\u003cb\\u003e\\u0026\\u2028\\u2029"}',
    );
    expect(JSON.parse(serializeJsonLd(value))).toEqual(value);
  });
});

describe('JsonLd', () => {
  it('renders one ld+json script that a name holding </script> cannot close', () => {
    const html = renderToStaticMarkup(
      createElement(JsonLd, {
        data: { '@type': 'Person', name: '</script><script>alert(1)</script>' },
      }),
    );
    expect(html).toBe(
      '<script type="application/ld+json">{"@type":"Person","name":"\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e"}</script>',
    );
    expect(html.match(/<\/script/gi)).toHaveLength(1);
  });
});
