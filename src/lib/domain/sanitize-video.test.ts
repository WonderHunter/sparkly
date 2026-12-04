import { describe, expect, it } from "vitest";
import { isEmptyRichText, sanitizeRichText, toPlainText } from "./sanitize";

const YT = "https://www.youtube-nocookie.com/embed/216_5nu4aVQ";

describe("vidéos dans le texte riche", () => {
  it("garde un lecteur YouTube et reconstruit ses attributs", () => {
    const clean = sanitizeRichText(`<p>Avant</p><iframe src="${YT}" title="Trailer" onload="x()" width="9000" srcdoc="<script>"></iframe><p>Après</p>`);
    expect(clean).toBe(
      `<p>Avant</p><iframe src="${YT}" title="Trailer" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe><p>Après</p>`,
    );
  });

  it("ramène un lien YouTube classique ou Vimeo vers le lecteur intégrable", () => {
    expect(sanitizeRichText('<iframe src="https://www.youtube.com/watch?v=216_5nu4aVQ"></iframe>')).toContain(`src="${YT}"`);
    expect(sanitizeRichText('<iframe src="https://vimeo.com/76979871"></iframe>')).toContain('src="https://player.vimeo.com/video/76979871"');
  });

  it("supprime toute autre page intégrée", () => {
    for (const src of [
      "https://evil.example/embed/216_5nu4aVQ",
      "javascript:alert(1)",
      "https://www.youtube-nocookie.com.evil.example/embed/216_5nu4aVQ",
      "data:text/html,<script>alert(1)</script>",
      "",
    ]) {
      expect(sanitizeRichText(`<p>ok</p><iframe src="${src}"></iframe>`)).toBe("<p>ok</p>");
    }
    expect(sanitizeRichText('<p>ok</p><iframe srcdoc="<script>alert(1)</script>"></iframe>')).toBe("<p>ok</p>");
  });

  it("plusieurs vidéos dans un même texte", () => {
    const clean = sanitizeRichText(`<iframe src="${YT}"></iframe><p>entre</p><iframe src="https://youtu.be/dQw4w9WgXcQ"></iframe>`);
    expect(clean.match(/<iframe/g)).toHaveLength(2);
    expect(clean).toContain("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });

  it("une vidéo seule n'est pas un texte vide, et n'apparaît pas dans les extraits", () => {
    const html = sanitizeRichText(`<iframe src="${YT}"></iframe>`);
    expect(isEmptyRichText(html)).toBe(false);
    expect(toPlainText(`<p>Texte</p>${html}`)).toBe("Texte");
  });
});
