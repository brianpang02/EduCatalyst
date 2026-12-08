import katex from "katex";
import type { ReactNode } from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

// Lecture text and AI-written text are Markdown, and formulas are LaTeX.
// Inline text sits inside a heading, option or sentence, so it keeps to code, bold, italics and
// formulas, and a line that starts with "1." or "#" stays as typed.
// Block text (lecture excerpts) also gets headings, lists, tables and links.
// HTML-like text such as "<START>" always shows as typed, never as markup.

const AS_TYPED = ["htmlFlow", "htmlText", "autolink"];
const BLOCKS = [
  "list",
  "headingAtx",
  "setextUnderline",
  "blockQuote",
  "thematicBreak",
  "codeIndented",
  "codeFenced",
  "labelStartLink",
  "labelStartImage",
];

type PluggableList = NonNullable<Options["remarkPlugins"]>;
type ParserData = { micromarkExtensions?: unknown[] };

// Turns off parts of Markdown so that text shows as typed.
function keepAsTyped(names: string[]) {
  return function (this: { data(): unknown }) {
    const data = this.data() as ParserData;
    data.micromarkExtensions = [...(data.micromarkExtensions ?? []), { disable: { null: names } }];
  };
}

// Models write \( x \) and \[ x \]. remark-math reads $$ x $$, and a lone $ stays money ("$10").
// Text inside backticks is left alone.
export function mathDelimiters(text: string) {
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2
        ? part
        : part
            .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex: string) => `\n\n$$\n${tex.trim()}\n$$\n\n`)
            .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex: string) => `$$${tex.trim()}$$`),
    )
    .join("");
}

function Formula({ tex, display }: { tex: string; display?: boolean }) {
  // KaTeX escapes the input, and commands that link or run anything are off by default.
  const html = katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore" });
  return <span className={display ? "rt-formula-block" : "rt-formula"} dangerouslySetInnerHTML={{ __html: html }} />;
}

const shared: Components = {
  code({ className, children }) {
    const text = String(children).replace(/\n$/, "");
    if (className?.includes("math-display")) return <Formula tex={text} display />;
    if (className?.includes("math-inline")) return <Formula tex={text} />;
    return <code className="rt-code">{children}</code>;
  },
  pre({ node, children }) {
    const child = node?.children[0];
    const formula = child?.type === "element" && String(child.properties.className ?? "").includes("math-display");
    return formula ? <>{children}</> : <pre className="rt-pre">{children}</pre>;
  },
};

const inline: Components = {
  ...shared,
  p: ({ children }) => <span className="rt-line">{children}</span>,
};

const block: Components = {
  ...shared,
  h1: ({ children }) => <p className="rt-heading">{children}</p>,
  h2: ({ children }) => <p className="rt-heading">{children}</p>,
  h3: ({ children }) => <p className="rt-heading">{children}</p>,
  h4: ({ children }) => <p className="rt-heading">{children}</p>,
  h5: ({ children }) => <p className="rt-heading">{children}</p>,
  h6: ({ children }) => <p className="rt-heading">{children}</p>,
  table: ({ children }) => (
    <div className="rt-table">
      <table>{children}</table>
    </div>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

const math: PluggableList[number] = [remarkMath, { singleDollarTextMath: false }];
const inlinePlugins: PluggableList = [math, keepAsTyped([...AS_TYPED, ...BLOCKS])];
const blockPlugins: PluggableList = [remarkGfm, math, keepAsTyped(AS_TYPED)];

// Inline by default: renders only spans, so it can go inside a heading, label, button or <p>.
export function RichText({ text, block: asBlock = false }: { text: string | null | undefined; block?: boolean }): ReactNode {
  if (!text) return null;
  const markdown = (
    <ReactMarkdown
      remarkPlugins={asBlock ? blockPlugins : inlinePlugins}
      components={asBlock ? block : inline}
      disallowedElements={["img"]}
    >
      {mathDelimiters(text)}
    </ReactMarkdown>
  );
  return asBlock ? <div className="rich-text">{markdown}</div> : markdown;
}
