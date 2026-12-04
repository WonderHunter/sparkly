"use client";

import {
  DOCUMENT_MAX_BYTES,
  DOCUMENTS_BUCKET,
  DOCUMENTS_PER_PROJECT,
  documentType,
  formatFileSize,
  safeFileName,
} from "@/lib/domain/documents";
import { createClient } from "@/lib/supabase/client";

export interface UploadedDocument {
  url: string;
  name: string;
  /** « PDF, 1,2 Mo » */
  details: string;
}

/** Envoie un document dans le dossier du projet (la RLS vérifie l'équipe et le quota). */
export async function uploadDocument(file: File, projectId: string): Promise<UploadedDocument> {
  const type = documentType(file.name);
  if (!type) throw new Error("Format non accepté : PDF, Word, Excel, PowerPoint, LibreOffice, texte ou CSV.");
  if (file.size > DOCUMENT_MAX_BYTES) {
    throw new Error(`Document trop lourd (${formatFileSize(file.size)}) : ${formatFileSize(DOCUMENT_MAX_BYTES)} au plus.`);
  }
  const path = `${projectId}/${crypto.randomUUID()}/${safeFileName(file.name)}`;
  const supabase = createClient();
  const { error } = await supabase.storage.from(DOCUMENTS_BUCKET).upload(path, file, {
    contentType: type.mime,
    cacheControl: "31536000",
  });
  if (error) {
    // Refus de la politique d'envoi : en pratique, le quota du projet est atteint.
    if (/row-level security|policy|403|unauthorized/i.test(error.message)) {
      throw new Error(
        `Ce projet a déjà ${DOCUMENTS_PER_PROJECT} documents. Retire-en un d'un texte et enregistre : il sera supprimé dans l'heure.`,
      );
    }
    throw new Error("L'envoi du document a échoué. Réessaie.");
  }
  return {
    url: supabase.storage.from(DOCUMENTS_BUCKET).getPublicUrl(path).data.publicUrl,
    name: file.name,
    details: `${type.label}, ${formatFileSize(file.size)}`,
  };
}
