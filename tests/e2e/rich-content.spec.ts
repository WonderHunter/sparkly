import { expect, test } from "@playwright/test";
import { login, uniqueEmail } from "./helpers";

test("une mise à jour contient une ou plusieurs vidéos YouTube, lisibles dans le devlog", async ({ page }) => {
  // Les lecteurs ne sont pas chargés pendant le test : seule leur adresse compte.
  await page.route(/youtube-nocookie\.com|player\.vimeo\.com/, (route) => route.abort());

  await login(page, uniqueEmail("videos"), "/dashboard");
  await page.getByLabel(/Nom du jeu/).fill(`Vidéos E2E ${Date.now()}`);
  await page.getByRole("button", { name: "Créer le projet" }).click();
  await page.waitForURL(/\/edit\/basics$/);
  const projectPath = new URL(page.url()).pathname.replace(/\/edit\/basics$/, "");

  await page.goto(`${projectPath}/edit/devlog`);
  await page.getByRole("link", { name: "Nouvelle mise à jour" }).click();
  await page.getByLabel("Titre de ce qui a été fait").fill("Le trailer est sorti");
  const body = page.getByRole("textbox", { name: "Texte de la mise à jour" });
  await body.click();
  await body.pressSequentially("Voici le trailer.");

  // Un lien qui n'est pas une vidéo est refusé, avec un message.
  const addVideo = page.getByRole("button", { name: "Insérer une vidéo" });
  await addVideo.click();
  const link = page.getByLabel("Lien de la vidéo");
  await link.fill("https://example.com/ma-video");
  await page.getByRole("button", { name: "Insérer", exact: true }).click();
  await expect(page.getByText("Lien non reconnu")).toHaveText("Lien non reconnu : colle l'adresse d'une vidéo YouTube ou Vimeo.");

  // Deux vidéos : YouTube puis Vimeo (Entrée valide sans envoyer le formulaire).
  await link.fill("https://www.youtube.com/watch?v=216_5nu4aVQ");
  await page.getByRole("button", { name: "Insérer", exact: true }).click();
  await addVideo.click();
  await page.getByLabel("Lien de la vidéo").fill("https://vimeo.com/76979871");
  await page.getByLabel("Lien de la vidéo").press("Enter");
  await expect(page.getByRole("button", { name: "Retirer la vidéo" })).toHaveCount(2);

  // On en retire une.
  await page.getByRole("button", { name: "Retirer la vidéo" }).last().click();
  await expect(page.getByRole("button", { name: "Retirer la vidéo" })).toHaveCount(1);

  await page.getByRole("button", { name: "Publier la mise à jour" }).click();
  await expect(page.getByText("Mise à jour publiée !")).toBeVisible();

  // Côté lecteur : le lecteur YouTube (sans cookies) est dans le texte.
  await page.goto(`${projectPath}/devlog/1`);
  const players = page.locator(".prose-sparkly iframe");
  await expect(players).toHaveCount(1);
  await expect(players).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/216_5nu4aVQ");

  // En modification, la vidéo est retrouvée dans l'éditeur.
  await page.goto(`${projectPath}/edit/devlog`);
  await page.getByRole("link", { name: "Modifier" }).first().click();
  await expect(page.getByRole("button", { name: "Retirer la vidéo" })).toHaveCount(1);
});

test("une mise à jour contient un tableau et un document joint", async ({ page, request }) => {
  await login(page, uniqueEmail("tableau"), "/dashboard");
  await page.getByLabel(/Nom du jeu/).fill(`Tableau E2E ${Date.now()}`);
  await page.getByRole("button", { name: "Créer le projet" }).click();
  await page.waitForURL(/\/edit\/basics$/);
  const projectPath = new URL(page.url()).pathname.replace(/\/edit\/basics$/, "");

  await page.goto(`${projectPath}/edit/devlog`);
  await page.getByRole("link", { name: "Nouvelle mise à jour" }).click();
  await page.getByLabel("Titre de ce qui a été fait").fill("Résultats des tests joueurs");
  const body = page.getByRole("textbox", { name: "Texte de la mise à jour" });
  await body.click();
  await body.pressSequentially("Les chiffres de la séance.");

  // Tableau 3 × 3 avec en-tête, puis une ligne de plus.
  await page.getByRole("button", { name: "Insérer un tableau" }).click();
  const tableBar = page.getByRole("toolbar", { name: "Tableau" });
  await expect(tableBar).toBeVisible();
  await page.keyboard.type("Niveau");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Temps moyen");
  await tableBar.getByRole("button", { name: "+ Ligne" }).click();
  await expect(body.locator("tr")).toHaveCount(4);

  // Un format refusé, puis un PDF.
  const attach = page.getByLabel("Joindre un document");
  await attach.setInputFiles({ name: "page.html", mimeType: "text/html", buffer: Buffer.from("<h1>x</h1>") });
  await expect(page.getByText(/Format non accepté/)).toBeVisible();
  await page.getByRole("button", { name: "OK" }).click();
  await body.locator("p").first().click();
  await attach.setInputFiles({ name: "Compte rendu.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await expect(body.getByRole("link", { name: "Compte rendu.pdf" })).toBeVisible();
  await expect(body).toContainText("· PDF, 1 ko");

  await page.getByRole("button", { name: "Publier la mise à jour" }).click();
  await expect(page.getByText("Mise à jour publiée !")).toBeVisible();

  // Côté lecteur.
  await page.goto(`${projectPath}/devlog/1`);
  const prose = page.locator(".prose-sparkly");
  await expect(prose.getByRole("columnheader", { name: "Niveau" })).toBeVisible();
  await expect(prose.getByRole("columnheader", { name: "Temps moyen" })).toBeVisible();
  const doc = prose.getByRole("link", { name: "Compte rendu.pdf" });
  const href = await doc.getAttribute("href");
  expect(href).toMatch(/\/storage\/v1\/object\/public\/project-documents\/[0-9a-f-]+\/[0-9a-f-]+\/Compte-rendu\.pdf$/);
  const file = await request.get(href!);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("application/pdf");
});
