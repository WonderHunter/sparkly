/**
 * Documents joints aux textes (devlog, histoire) : stockés dans le bucket « project-documents »,
 * sous <id du projet>/<uuid>/<nom du fichier>. Limites choisies pour rester dans l'offre gratuite
 * de Supabase (1 Go de stockage en tout) : 5 Mo par fichier, 10 documents par projet.
 * Les mêmes valeurs sont fixées en base (bucket et politique d'envoi).
 */
export const DOCUMENTS_BUCKET = "project-documents";
export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENTS_PER_PROJECT = 10;

/** Extensions acceptées et type MIME envoyé (on ne se fie pas au type donné par le navigateur). */
export const DOCUMENT_TYPES: Record<string, { mime: string; label: string }> = {
  pdf: { mime: "application/pdf", label: "PDF" },
  txt: { mime: "text/plain", label: "Texte" },
  md: { mime: "text/markdown", label: "Markdown" },
  csv: { mime: "text/csv", label: "CSV" },
  doc: { mime: "application/msword", label: "Word" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word" },
  xls: { mime: "application/vnd.ms-excel", label: "Excel" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", label: "Excel" },
  ppt: { mime: "application/vnd.ms-powerpoint", label: "PowerPoint" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", label: "PowerPoint" },
  odt: { mime: "application/vnd.oasis.opendocument.text", label: "LibreOffice" },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", label: "LibreOffice" },
  odp: { mime: "application/vnd.oasis.opendocument.presentation", label: "LibreOffice" },
};

export const DOCUMENT_ACCEPT = Object.keys(DOCUMENT_TYPES).map((ext) => `.${ext}`).join(",");

export function documentType(fileName: string) {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return DOCUMENT_TYPES[ext] ? { ext, ...DOCUMENT_TYPES[ext] } : null;
}

/** Nom de fichier sûr pour une adresse : lettres sans accents, chiffres, tirets, points. */
export function safeFileName(fileName: string): string {
  const type = documentType(fileName);
  const base = fileName
    .replace(/\.[^.]+$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return `${base || "document"}.${type?.ext ?? "bin"}`;
}

/** « 234 ko », « 1,2 Mo » (espace insécable : l'unité ne passe jamais seule à la ligne). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ko`;
  return `${(bytes / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}

/** Chemins (dans le bucket) des documents cités par un texte riche, d'après leurs adresses publiques. */
export function documentPathsInHtml(html: string): string[] {
  const paths = new Set<string>();
  for (const [, path] of (html ?? "").matchAll(/\/storage\/v1\/object\/public\/project-documents\/([^"'?#\s<>]+)/g)) {
    try {
      paths.add(decodeURIComponent(path));
    } catch {
      paths.add(path);
    }
  }
  return [...paths];
}
