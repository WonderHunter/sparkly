import sanitizeHtml from "sanitize-html";
import { parseVideoUrl, VIDEO_IFRAME_ALLOW } from "./video";

/**
 * Liste blanche du contenu riche (histoire, devlog) produit par l'éditeur Tiptap : texte,
 * images, tableaux, liens (dont les documents joints) et vidéos.
 * Les vidéos (YouTube, Vimeo) sont des <iframe> dont l'adresse est reconstruite ici à partir
 * de l'identifiant de la vidéo : aucune autre page ne peut être intégrée.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "h2", "h3", "strong", "b", "em", "i", "u", "s", "a", "ul", "ol", "li",
    "blockquote", "code", "pre", "hr", "img", "iframe",
    "table", "thead", "tbody", "tr", "th", "td",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title"],
    iframe: ["src", "title", "allow", "allowfullscreen", "loading", "referrerpolicy"],
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https", "http"], iframe: ["https"] },
  allowedIframeHostnames: ["www.youtube-nocookie.com", "player.vimeo.com"],
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer nofollow", target: "_blank" }),
    iframe: (_tagName, attribs): sanitizeHtml.Tag => {
      const video = parseVideoUrl(attribs.src);
      if (!video) return { tagName: "iframe", attribs: {} };
      return {
        tagName: "iframe",
        attribs: {
          src: video.embedUrl,
          title: (attribs.title ?? "").slice(0, 120) || "Vidéo",
          allow: VIDEO_IFRAME_ALLOW,
          allowfullscreen: "",
          loading: "lazy",
          referrerpolicy: "strict-origin-when-cross-origin",
        },
      };
    },
  },
  // Une <iframe> qui ne pointe pas vers une vidéo reconnue disparaît.
  exclusiveFilter: (frame) => frame.tag === "iframe" && !frame.attribs.src,
};

export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html ?? "", OPTIONS).trim();
}

/** Texte brut (extraits, cartes, métadonnées). */
export function toPlainText(html: string, maxLength?: number): string {
  // Un espace après chaque bloc (paragraphe, titre, élément de liste…), sinon « Titre</h2><p>Texte » devient « TitreTexte ».
  const spaced = (html ?? "").replace(/<\/(p|h[1-6]|li|blockquote|pre|div|td|th)>|<br\s*\/?>|<hr\s*\/?>/gi, "$& ");
  const text = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, " ")
    .trim();
  if (maxLength && text.length > maxLength) return `${text.slice(0, maxLength - 1).trimEnd()}…`;
  return text;
}

/** Vrai si le HTML ne contient aucun texte, ni image, ni vidéo. */
export function isEmptyRichText(html: string): boolean {
  return toPlainText(html).length === 0 && !/<(img|iframe)\b/i.test(html ?? "");
}
