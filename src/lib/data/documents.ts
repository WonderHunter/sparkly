import "server-only";
import { DOCUMENTS_BUCKET, documentPathsInHtml } from "@/lib/domain/documents";
import { createAdminClient } from "@/lib/supabase/admin";

/** Délai avant qu'un document envoyé mais pas encore cité (texte en cours d'écriture) soit supprimé. */
const GRACE_MS = 60 * 60 * 1000;

/**
 * Supprime les documents d'un projet qui ne sont plus cités par aucun texte (histoire, devlogs),
 * pour libérer la place (offre gratuite Supabase) et le quota de 10 documents par projet.
 * `all` : supprime tout (projet supprimé). Ne lève jamais : à appeler dans after().
 */
export async function removeUnusedDocuments(projectId: string, { all = false } = {}) {
  try {
    const admin = createAdminClient();
    const { data: objects } = await admin.rpc("project_document_objects", { p_project: projectId });
    if (!objects?.length) return;

    const [{ data: project }, { data: posts }] = await Promise.all([
      admin.from("projects").select("story").eq("id", projectId).maybeSingle(),
      admin.from("posts").select("body").eq("project_id", projectId),
    ]);
    // « Tout supprimer » seulement si le projet n'existe vraiment plus.
    if (project) all = false;
    const used = new Set<string>();
    for (const html of [project?.story ?? "", ...(posts ?? []).map((p) => p.body ?? "")]) {
      for (const path of documentPathsInHtml(html)) used.add(path);
    }

    const now = Date.now();
    const unused = objects
      .filter((o) => all || (!used.has(o.name) && now - new Date(o.created_at).getTime() > GRACE_MS))
      .map((o) => o.name);
    if (unused.length) await admin.storage.from(DOCUMENTS_BUCKET).remove(unused);
  } catch (error) {
    console.error("Nettoyage des documents impossible", error);
  }
}
