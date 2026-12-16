import { colors, remarkDialect, remarkDirectiveAllowlist } from '@fancyfolio/editor/dialect';
import { parseEntities } from 'parse-entities';
import Markdown, { type Components, type Options } from 'react-markdown';
import rehypeSanitize, { defaultSchema, type Options as Schema } from 'rehype-sanitize';
import { LinkView } from '../components/blocks/link.tsx';
import { CodeBlock, Heading, List, Quote } from '../components/blocks/prose.tsx';
import { safeHref } from './safe-href.ts';

const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'mark'],
  attributes: { ...defaultSchema.attributes, span: [['className', ...Object.values(colors)]] },
  protocols: { ...defaultSchema.protocols, href: ['https', 'mailto'] },
};

type HastNode = { type: string; value?: string; tagName?: string; children?: HastNode[] };

const markup = /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<[a-z/!?][^<>]*>/gi;

function rawToText(node: HastNode): void {
  const flow = node.type === 'root' || node.tagName === 'blockquote';
  node.children = node.children?.flatMap((child) => {
    if (child.type !== 'raw') {
      rawToText(child);
      return [child];
    }
    const text = {
      type: 'text',
      value: parseEntities((child.value ?? '').replace(markup, '')).trim(),
    };
    if (text.value === '') return [];
    return flow ? [{ type: 'element', tagName: 'p', properties: {}, children: [text] }] : [text];
  });
}

const components: Components = {
  a: ({ href, children, node }) =>
    node?.properties.dataFootnoteBackref === undefined ? (
      <LinkView href={href}>{children}</LinkView>
    ) : null,
  blockquote: ({ children }) => <Quote>{children}</Quote>,
  h1: ({ children }) => <Heading level={1}>{children}</Heading>,
  h2: ({ className, children }) =>
    className === 'sr-only' ? (
      <h2 className="sr-only">{children}</h2>
    ) : (
      <Heading level={2}>{children}</Heading>
    ),
  h3: ({ children }) => <Heading level={3}>{children}</Heading>,
  h4: ({ children }) => <Heading level={4}>{children}</Heading>,
  h5: ({ children }) => <Heading level={5}>{children}</Heading>,
  h6: ({ children }) => <Heading level={6}>{children}</Heading>,
  img: ({ alt }) => alt,
  ol: ({ start, children }) => (
    <List ordered start={start}>
      {children}
    </List>
  ),
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
  ul: ({ children }) => <List ordered={false}>{children}</List>,
};

const markdownOptions: Options = {
  remarkPlugins: [remarkDialect, [remarkDirectiveAllowlist, { allow: [] }]],
  remarkRehypeOptions: { clobberPrefix: '' },
  rehypePlugins: [() => rawToText, [rehypeSanitize, sanitizeSchema]],
  urlTransform: safeHref,
  components,
};

export function MarkdownBody({ source }: { source: string }) {
  return (
    <div className="space-y-4 leading-7 break-words">
      <Markdown {...markdownOptions}>{source}</Markdown>
    </div>
  );
}
