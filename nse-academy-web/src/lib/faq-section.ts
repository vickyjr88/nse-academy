// Pulls the "Frequently asked questions" section out of an article, so it can also be published as FAQPage data. The
// text stays in the article body: structured data must match what the reader can see.

const plain = (s: string) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export function faqFromMarkdown(body: string): { q: string; a: string }[] {
  const section = body.split(/^##\s+Frequently asked questions\s*$/im)[1]?.split(/^##\s+(?!#)/m)[0];
  if (!section) return [];
  return section
    .split(/^###\s+/m)
    .slice(1)
    .map((block) => {
      const [question, ...rest] = block.split("\n");
      return { q: plain(question), a: plain(rest.join(" ")) };
    })
    .filter((f) => f.q && f.a);
}
