import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mathDelimiters, RichText } from "./rich-text";

const inline = (text: string) => renderToStaticMarkup(createElement(RichText, { text }));
const block = (text: string) => renderToStaticMarkup(createElement(RichText, { text, block: true }));

describe("RichText inline", () => {
  it("shows code and bold without the marks", () => {
    expect(inline("After `ug` is **merged**")).toBe('<span class="rt-line">After <code class="rt-code">ug</code> is <strong>merged</strong></span>');
  });

  it("keeps line starts, links and tag-like text as typed", () => {
    for (const text of ["1. Tokenise first", "# of tokens", "- minus", "> quoted", "Use [START] then <END>", "[a](https://x.y)"]) {
      expect(inline(text)).not.toMatch(/<(ol|ul|li|h1|blockquote|a)\b/);
    }
    expect(inline("Use [START] then <END>")).toContain("[START] then &lt;END&gt;");
    expect(inline("1. Tokenise first")).toContain("1. Tokenise first");
  });

  it("only renders spans and inline tags", () => {
    expect(inline("One\n\nTwo\n\n\\[x^2\\]")).not.toMatch(/<(div|p|pre)\b/);
  });

  it("renders formulas but leaves money alone", () => {
    const html = inline("Price $10 · $50 and \\(\\frac{a}{b}\\)");
    expect(html).toContain("$10 · $50");
    expect(html).toContain('class="rt-formula"');
    expect(html).toContain("katex");
  });

  it("shows a broken formula instead of failing", () => {
    expect(() => inline("\\(\\frac{a}\\)")).not.toThrow();
  });

  it("renders nothing for empty text", () => {
    expect(inline("")).toBe("");
  });
});

describe("RichText block", () => {
  it("renders lecture tables, lists and headings", () => {
    const html = block("## Memory\n\n- **context window**\n\n| GPU | Cost |\n|---|---:|\n| V100 | $2,500 |");
    expect(html).toContain('<p class="rt-heading">Memory</p>');
    expect(html).toContain("<li><strong>context window</strong></li>");
    expect(html).toContain('<div class="rt-table"><table>');
    expect(html).toContain("$2,500");
  });

  it("renders a display formula", () => {
    expect(block("Loss:\n\\[ L = -\\sum y \\log p \\]")).toContain('class="rt-formula-block"');
  });

  it("does not load images or raw HTML", () => {
    const html = block('![x](https://example.com/a.png)\n\n<script>alert(1)</script>');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
  });
});

describe("mathDelimiters", () => {
  it("leaves backtick code alone", () => {
    expect(mathDelimiters("`\\(x\\)` and \\(y\\)")).toBe("`\\(x\\)` and $$y$$");
  });
});
