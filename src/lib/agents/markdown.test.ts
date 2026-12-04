import { describe, expect, it } from "vitest";
import { sanitizeRichText } from "@/lib/domain/sanitize";
import { htmlToMarkdown, markdownToHtml, truncateMarkdown } from "./markdown";

describe("markdownToHtml", () => {
  it("convertit titres, paragraphes et mise en forme", () => {
    expect(markdownToHtml("## Cette semaine\n\nOn a **fini** le *saut* et le `dash`.\nDeuxième ligne."))
      .toBe("<h2>Cette semaine</h2><p>On a <strong>fini</strong> le <em>saut</em> et le <code>dash</code>.<br>Deuxième ligne.</p>");
  });

  it("convertit les listes et les citations", () => {
    expect(markdownToHtml("- un\n- deux\n\n1. premier\n2. second\n\n> retour testeur"))
      .toBe("<ul><li><p>un</p></li><li><p>deux</p></li></ul><ol><li><p>premier</p></li><li><p>second</p></li></ol><blockquote><p>retour testeur</p></blockquote>");
  });

  it("garde les liens http(s) et neutralise le HTML et les liens javascript", () => {
    const html = sanitizeRichText(markdownToHtml("[démo](https://exemple.fr) <script>alert(1)</script> [x](javascript:alert(1))"));
    expect(html).toContain('<a href="https://exemple.fr" rel="noopener noreferrer nofollow" target="_blank">démo</a>');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('href="javascript');
  });

  it("n'interprète pas la mise en forme dans le code", () => {
    expect(markdownToHtml("`**pas gras**`")).toBe("<p><code>**pas gras**</code></p>");
  });
});

describe("markdownToHtml : contenu riche", () => {
  it("transforme une adresse YouTube ou Vimeo seule sur sa ligne en vidéo, pas un lien", () => {
    const html = sanitizeRichText(markdownToHtml("Le trailer :\n\nhttps://youtu.be/216_5nu4aVQ\n\n<https://vimeo.com/123456789>\n\n[Teaser](https://www.youtube.com/watch?v=216_5nu4aVQ)"));
    expect(html).toContain('<iframe src="https://www.youtube-nocookie.com/embed/216_5nu4aVQ"');
    expect(html).toContain('<iframe src="https://player.vimeo.com/video/123456789"');
    expect(html).toContain('<a href="https://www.youtube.com/watch?v=216_5nu4aVQ"');
    expect(html.match(/<iframe/g)).toHaveLength(2);
  });

  it("ignore une adresse qui n'est pas une vidéo", () => {
    expect(markdownToHtml("https://exemple.fr/page")).toBe("<p>https://exemple.fr/page</p>");
  });

  it("convertit un tableau, avec ou sans ligne d'en-tête", () => {
    expect(markdownToHtml("| Niveau | Temps |\n|---|:-:|\n| 1 | **42 s** |\n| 2 | 1 min \\| 3 s |")).toBe(
      "<table><tbody><tr><th><p>Niveau</p></th><th><p>Temps</p></th></tr>" +
        "<tr><td><p>1</p></td><td><p><strong>42 s</strong></p></td></tr>" +
        "<tr><td><p>2</p></td><td><p>1 min | 3 s</p></td></tr></tbody></table>",
    );
    expect(markdownToHtml("| | |\n|---|---|\n| a | b |")).toBe("<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr></tbody></table>");
  });

  it("garde en texte des lignes à barres qui ne forment pas un tableau", () => {
    expect(markdownToHtml("| pas un tableau |")).toBe("<p>| pas un tableau |</p>");
  });

  it("convertit images et blocs de code", () => {
    expect(markdownToHtml("![Écran titre](https://cdn.exemple.fr/a.png)")).toBe('<img src="https://cdn.exemple.fr/a.png" alt="Écran titre">');
    expect(markdownToHtml("```\nif (a < b) **x**\n```")).toBe("<pre><code>if (a &lt; b) **x**</code></pre>");
  });

  it("respecte les caractères échappés et ne met pas en forme les adresses", () => {
    expect(markdownToHtml("5 \\* 3 \\[x\\] \\_y\\_")).toBe("<p>5 * 3 [x] _y_</p>");
    expect(markdownToHtml("\\# pas un titre")).toBe("<p># pas un titre</p>");
    expect(markdownToHtml("[doc](https://x.fr/_a_b_.pdf)")).toBe('<p><a href="https://x.fr/_a_b_.pdf">doc</a></p>');
  });
});

describe("htmlToMarkdown", () => {
  const doc = "https://abc.supabase.co/storage/v1/object/public/project-documents/p1/u1/game_design.pdf";
  const editorHtml = [
    "<h2>Semaine 3</h2>",
    "<p>On a <strong>fini</strong> le <em>saut</em>, le <code>dash</code> et le <s>bug</s>.<br>Deuxième ligne.</p>",
    '<iframe src="https://www.youtube-nocookie.com/embed/216_5nu4aVQ" title="Vidéo"></iframe>',
    '<table style="min-width: 50px"><colgroup><col><col></colgroup><tbody>',
    '<tr><th colspan="1" rowspan="1"><p>Niveau</p></th><th colspan="1" rowspan="1"><p>Temps</p></th></tr>',
    '<tr><td colspan="1" rowspan="1"><p>1</p></td><td colspan="1" rowspan="1"><p>42 s | record</p></td></tr>',
    "</tbody></table>",
    `<p><a href="${doc}" target="_blank">game_design.pdf</a> · PDF, 234 ko</p>`,
    '<img src="https://abc.supabase.co/storage/v1/object/public/project-images/p1/x.webp" alt="Capture">',
    "<ul><li><p>un</p></li><li><p>deux</p><ul><li><p>sous-point</p></li></ul></li></ul>",
    "<ol><li><p>premier</p></li><li><p>second</p></li></ol>",
    "<blockquote><p>retour testeur</p></blockquote>",
    "<pre><code>const a = 1 &lt; 2;</code></pre>",
    "<hr>",
    "<p>1. pas une liste, 5 * 3 et snake_case</p>",
  ].join("");

  it("rend vidéos, tableaux, documents et images lisibles", () => {
    const md = htmlToMarkdown(editorHtml);
    expect(md).toContain("## Semaine 3");
    expect(md).toContain("On a **fini** le *saut*, le `dash` et le ~~bug~~.\nDeuxième ligne.");
    expect(md).toContain("\n\nhttps://www.youtube.com/watch?v=216_5nu4aVQ\n\n");
    expect(md).toContain("| Niveau | Temps |\n| --- | --- |\n| 1 | 42 s \\| record |");
    expect(md).toContain(`[game_design.pdf](${doc}) · PDF, 234 ko`);
    expect(md).toContain("![Capture](https://abc.supabase.co/storage/v1/object/public/project-images/p1/x.webp)");
    expect(md).toContain("- un\n- deux\n  - sous-point");
    expect(md).toContain("1. premier\n2. second");
    expect(md).toContain("> retour testeur");
    expect(md).toContain("```\nconst a = 1 < 2;\n```");
    expect(md).toContain("1\\. pas une liste, 5 \\* 3 et snake_case");
  });

  it("est relu sans perte par markdownToHtml", () => {
    const once = sanitizeRichText(markdownToHtml(htmlToMarkdown(editorHtml)));
    expect(once).toContain('<iframe src="https://www.youtube-nocookie.com/embed/216_5nu4aVQ"');
    expect(once).toContain("<th><p>Niveau</p></th>");
    expect(once).toContain("<td><p>42 s | record</p></td>");
    expect(once).toContain(`<a href="${doc}" rel="noopener noreferrer nofollow" target="_blank">game_design.pdf</a> · PDF, 234 ko`);
    expect(once).toContain('<img src="https://abc.supabase.co/storage/v1/object/public/project-images/p1/x.webp" alt="Capture" />');
    expect(once).toContain("<p>1. pas une liste, 5 * 3 et snake_case</p>");
    expect(once).toContain("<pre><code>const a = 1 &lt; 2;</code></pre>");
    // Un deuxième aller-retour ne change plus rien.
    expect(sanitizeRichText(markdownToHtml(htmlToMarkdown(once)))).toBe(once);
  });

  it("garde un tableau sans en-tête sans en inventer un", () => {
    const html = "<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr></tbody></table>";
    expect(htmlToMarkdown(html)).toBe("|  |  |\n| --- | --- |\n| a | b |");
    expect(sanitizeRichText(markdownToHtml(htmlToMarkdown(html)))).toBe(html);
  });

  it("ne rend rien de dangereux ni d'inconnu", () => {
    expect(htmlToMarkdown('<p>ok</p><script>alert(1)</script><iframe src="https://evil.fr/x"></iframe>')).toBe("ok");
    expect(htmlToMarkdown(null)).toBe("");
  });
});

describe("truncateMarkdown", () => {
  it("coupe entre deux mots", () => {
    expect(truncateMarkdown("un deux trois quatre", 12)).toBe("un deux…");
    expect(truncateMarkdown("court", 12)).toBe("court");
  });
});
