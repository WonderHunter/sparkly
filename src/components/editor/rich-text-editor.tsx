"use client";

import { useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Clapperboard,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Paperclip,
  Quote,
  Table,
  Redo2,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DOCUMENT_ACCEPT } from "@/lib/domain/documents";
import { uploadDocument } from "./document-upload";
import { uploadImage } from "./image-upload";
import { Video } from "./video-node";

interface RichTextEditorProps {
  name: string;
  defaultValue?: string;
  placeholder?: string;
  /** Dossier d'upload des images insérées (id du projet). */
  uploadFolder: string;
  label: string;
}

/** Éditeur riche (Tiptap) : le HTML est recopié dans un champ caché puis assaini côté serveur. */
export function RichTextEditor({ name, defaultValue = "", placeholder, uploadFolder, label }: RichTextEditorProps) {
  const [html, setHtml] = useState(defaultValue);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: true, protocols: ["https", "http", "mailto"] },
      }),
      Image,
      Video,
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: placeholder ?? "Raconte…" }),
    ],
    content: defaultValue,
    editorProps: {
      attributes: { class: "tiptap prose-sparkly px-5 py-4", "aria-label": label, role: "textbox", "aria-multiline": "true" },
    },
    onUpdate: ({ editor }) => setHtml(editor.isEmpty ? "" : editor.getHTML()),
  });

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface focus-within:border-spark focus-within:ring-3 focus-within:ring-spark/15">
      <input type="hidden" name={name} value={html} />
      {editor && <Toolbar editor={editor} uploadFolder={uploadFolder} />}
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor, uploadFolder }: { editor: Editor; uploadFolder: string }) {
  const [uploading, setUploading] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  // La barre du tableau suit le curseur : relire l'état à chaque déplacement.
  const inTable = useEditorState({ editor, selector: ({ editor }) => editor.isActive("table") });

  async function attachDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAttaching(true);
    setAttachError(null);
    try {
      const doc = await uploadDocument(file, uploadFolder);
      const at = editor.state.selection.to;
      editor
        .chain()
        .focus()
        .insertContentAt(at, {
          type: "paragraph",
          content: [
            { type: "text", text: doc.name, marks: [{ type: "link", attrs: { href: doc.url } }] },
            { type: "text", text: ` · ${doc.details}` },
          ],
        })
        .run();
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setAttaching(false);
    }
  }

  function setLink() {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Adresse du lien (https://…)", previous ?? "https://");
    if (url === null) return;
    if (url === "" || url === "https://") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    }
  }

  async function insertImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const src = await uploadImage(file, { bucket: "project-media", folder: uploadFolder });
      editor.chain().focus().setImage({ src }).run();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setUploading(false);
    }
  }

  const buttons = [
    { label: "Titre", icon: Heading2, active: editor.isActive("heading", { level: 2 }), run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: "Sous-titre", icon: Heading3, active: editor.isActive("heading", { level: 3 }), run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { label: "Gras", icon: Bold, active: editor.isActive("bold"), run: () => editor.chain().focus().toggleBold().run() },
    { label: "Italique", icon: Italic, active: editor.isActive("italic"), run: () => editor.chain().focus().toggleItalic().run() },
    { label: "Liste à puces", icon: List, active: editor.isActive("bulletList"), run: () => editor.chain().focus().toggleBulletList().run() },
    { label: "Liste numérotée", icon: ListOrdered, active: editor.isActive("orderedList"), run: () => editor.chain().focus().toggleOrderedList().run() },
    { label: "Citation", icon: Quote, active: editor.isActive("blockquote"), run: () => editor.chain().focus().toggleBlockquote().run() },
    { label: "Lien", icon: Link2, active: editor.isActive("link"), run: setLink },
  ];

  return (
    <>
    <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-surface-muted/60 px-2 py-1.5" role="toolbar" aria-label="Mise en forme">
      {buttons.map(({ label, icon: Icon, active, run }) => (
        <button
          key={label}
          type="button"
          onClick={run}
          aria-label={label}
          aria-pressed={active}
          title={label}
          className={cn("rounded-lg p-2 text-muted hover:bg-surface hover:text-foreground", active && "bg-surface text-spark-strong")}
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
      <label className="cursor-pointer rounded-lg p-2 text-muted hover:bg-surface hover:text-foreground" title="Insérer une image">
        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
        <span className="sr-only">Insérer une image</span>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={insertImage} disabled={uploading} />
      </label>
      <label className="cursor-pointer rounded-lg p-2 text-muted hover:bg-surface hover:text-foreground" title="Joindre un document (PDF, Word, Excel…, 5 Mo au plus)">
        {attaching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
        <span className="sr-only">Joindre un document</span>
        <input type="file" accept={DOCUMENT_ACCEPT} className="sr-only" onChange={attachDocument} disabled={attaching} />
      </label>
      <button
        type="button"
        onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        aria-label="Insérer un tableau"
        title="Insérer un tableau"
        className="rounded-lg p-2 text-muted hover:bg-surface hover:text-foreground"
      >
        <Table className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => setVideoOpen((open) => !open)}
        aria-label="Insérer une vidéo"
        aria-expanded={videoOpen}
        title="Insérer une vidéo YouTube ou Vimeo"
        className={cn("rounded-lg p-2 text-muted hover:bg-surface hover:text-foreground", videoOpen && "bg-surface text-spark-strong")}
      >
        <Clapperboard className="h-4 w-4" />
      </button>
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      <button type="button" onClick={() => editor.chain().focus().undo().run()} aria-label="Annuler" title="Annuler" className="rounded-lg p-2 text-muted hover:bg-surface hover:text-foreground">
        <Undo2 className="h-4 w-4" />
      </button>
      <button type="button" onClick={() => editor.chain().focus().redo().run()} aria-label="Rétablir" title="Rétablir" className="rounded-lg p-2 text-muted hover:bg-surface hover:text-foreground">
        <Redo2 className="h-4 w-4" />
      </button>
    </div>
    {inTable && <TableBar editor={editor} />}
    {videoOpen && <VideoUrlBar editor={editor} onClose={() => setVideoOpen(false)} />}
    {attachError && (
      <p role="alert" className="flex items-start justify-between gap-3 border-b border-border bg-danger-soft px-4 py-2 text-sm text-danger">
        {attachError}
        <button type="button" onClick={() => setAttachError(null)} className="font-semibold hover:underline">
          OK
        </button>
      </p>
    )}
    </>
  );
}

/** Actions sur le tableau où se trouve le curseur. */
function TableBar({ editor }: { editor: Editor }) {
  const actions = [
    { label: "+ Ligne", title: "Ajouter une ligne en dessous", run: () => editor.chain().focus().addRowAfter().run() },
    { label: "+ Colonne", title: "Ajouter une colonne à droite", run: () => editor.chain().focus().addColumnAfter().run() },
    { label: "− Ligne", title: "Supprimer la ligne", run: () => editor.chain().focus().deleteRow().run() },
    { label: "− Colonne", title: "Supprimer la colonne", run: () => editor.chain().focus().deleteColumn().run() },
    { label: "Ligne d'en-tête", title: "Activer ou retirer la ligne d'en-tête", run: () => editor.chain().focus().toggleHeaderRow().run() },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-border bg-surface-muted/40 px-3 py-1.5" role="toolbar" aria-label="Tableau">
      <span className="mr-1 text-sm font-semibold">Tableau</span>
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          onClick={a.run}
          title={a.title}
          className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold hover:border-foreground/40"
        >
          {a.label}
        </button>
      ))}
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteTable().run()}
        className="ml-auto rounded-full px-3 py-1 text-xs font-semibold text-muted hover:text-danger"
      >
        Supprimer le tableau
      </button>
    </div>
  );
}

/** Champ « lien de la vidéo » sous la barre d'outils (pas de <form> : l'éditeur est déjà dans un formulaire). */
function VideoUrlBar({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  function insert() {
    if (!url.trim()) return input.current?.focus();
    if (!editor.chain().focus().insertVideo(url.trim()).run()) {
      setError("Lien non reconnu : colle l'adresse d'une vidéo YouTube ou Vimeo.");
      input.current?.focus();
      return;
    }
    onClose();
  }

  return (
    <div className="border-b border-border bg-surface-muted/40 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="video-url" className="text-sm font-semibold">
          Lien de la vidéo
        </label>
        <input
          ref={input}
          id="video-url"
          type="url"
          autoFocus
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              insert();
            }
            if (e.key === "Escape") onClose();
          }}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "video-url-error" : undefined}
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm focus:border-spark focus:outline-none"
        />
        <button type="button" onClick={insert} className="h-9 rounded-full bg-spark px-4 text-sm font-semibold text-white hover:bg-spark-strong">
          Insérer
        </button>
        <button type="button" onClick={onClose} className="h-9 rounded-full px-3 text-sm font-semibold text-muted hover:text-foreground">
          Annuler
        </button>
      </div>
      {error && (
        <p id="video-url-error" role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
