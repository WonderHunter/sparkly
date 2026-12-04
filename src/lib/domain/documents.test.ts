import { describe, expect, it } from "vitest";
import { documentPathsInHtml, documentType, formatFileSize, safeFileName } from "./documents";
import { sanitizeRichText, toPlainText } from "./sanitize";

describe("documents joints", () => {
  it("reconnaît les formats acceptés, pas les autres", () => {
    expect(documentType("Rapport final.PDF")?.mime).toBe("application/pdf");
    expect(documentType("budget.xlsx")?.label).toBe("Excel");
    for (const name of ["page.html", "image.svg", "jeu.exe", "archive.zip", "sans-extension"]) {
      expect(documentType(name)).toBeNull();
    }
  });

  it("donne un nom de fichier sûr pour l'adresse", () => {
    expect(safeFileName("Cahier des charges (v2) — équipe.docx")).toBe("Cahier-des-charges-v2-equipe.docx");
    expect(safeFileName("../../etc/passwd.pdf")).toBe("etc-passwd.pdf");
    expect(safeFileName("@@@.pdf")).toBe("document.pdf");
  });

  it("affiche une taille lisible", () => {
    expect(formatFileSize(300)).toBe("1 ko");
    expect(formatFileSize(250 * 1024)).toBe("250 ko");
    expect(formatFileSize(1.25 * 1024 * 1024)).toBe("1,3 Mo");
  });

  it("retrouve les documents cités par un texte (pas ceux des autres buckets)", () => {
    const html = sanitizeRichText(
      '<p><a href="https://x.supabase.co/storage/v1/object/public/project-documents/p1/u1/rapport.pdf">rapport.pdf</a> · PDF, 1 Mo</p>' +
        '<p><img src="https://x.supabase.co/storage/v1/object/public/project-media/p1/a.webp"></p>' +
        '<p><a href="https://x.supabase.co/storage/v1/object/public/project-documents/p1/u2/caf%C3%A9.csv">café</a></p>',
    );
    expect(documentPathsInHtml(html)).toEqual(["p1/u1/rapport.pdf", "p1/u2/café.csv"]);
  });
});

describe("tableaux dans le texte riche", () => {
  it("garde la structure, retire styles et colonnes de mise en page", () => {
    const html =
      '<table style="min-width: 75px"><colgroup><col style="min-width: 25px"></colgroup><tbody>' +
      '<tr><th colspan="1" rowspan="1" style="color:red" onclick="x()"><p>Niveau</p></th><th colspan="2" rowspan="1"><p>Temps</p></th></tr>' +
      '<tr><td colspan="1" rowspan="1"><p>1</p></td><td colspan="1" rowspan="1"><p>2 min</p></td></tr></tbody></table>';
    expect(sanitizeRichText(html)).toBe(
      '<table><tbody><tr><th colspan="1" rowspan="1"><p>Niveau</p></th><th colspan="2" rowspan="1"><p>Temps</p></th></tr>' +
        '<tr><td colspan="1" rowspan="1"><p>1</p></td><td colspan="1" rowspan="1"><p>2 min</p></td></tr></tbody></table>',
    );
  });

  it("les cellules ne se collent pas dans les extraits", () => {
    expect(toPlainText("<table><tr><th>Niveau</th><th>Temps</th></tr><tr><td>1</td><td>2 min</td></tr></table>")).toBe(
      "Niveau Temps 1 2 min",
    );
  });
});
