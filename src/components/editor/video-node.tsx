"use client";

import { Node, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { Trash2 } from "lucide-react";
import { parseVideoUrl, VIDEO_IFRAME_ALLOW } from "@/lib/domain/video";

declare module "@tiptap/react" {
  interface Commands<ReturnType> {
    video: {
      /** Insère le lecteur d'une vidéo YouTube ou Vimeo ; faux si le lien n'est pas reconnu. */
      insertVideo: (url: string) => ReturnType;
    };
  }
}

/**
 * Bloc vidéo de l'éditeur. Dans le HTML enregistré c'est une simple <iframe> vers le lecteur
 * YouTube (sans cookies) ou Vimeo ; le serveur la vérifie et la reconstruit (sanitizeRichText).
 */
export const Video = Node.create({
  name: "video",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return { src: { default: null } };
  },

  parseHTML() {
    return [
      {
        tag: "iframe[src]",
        getAttrs: (element) => {
          const video = parseVideoUrl(element.getAttribute("src"));
          return video ? { src: video.embedUrl } : false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ["iframe", { src: HTMLAttributes.src, title: "Vidéo", allow: VIDEO_IFRAME_ALLOW, allowfullscreen: "true", loading: "lazy" }];
  },

  addCommands() {
    return {
      insertVideo:
        (url) =>
        ({ state, commands }) => {
          const video = parseVideoUrl(url);
          if (!video) return false;
          // Après la sélection : un bloc (vidéo, image) sélectionné n'est jamais remplacé.
          return commands.insertContentAt(state.selection.to, { type: this.name, attrs: { src: video.embedUrl } });
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(VideoView);
  },
});

function VideoView({ node, deleteNode, selected }: ReactNodeViewProps) {
  return (
    <NodeViewWrapper className="relative my-4" data-video>
      <div className={`overflow-hidden rounded-xl bg-stone-950 ${selected ? "ring-3 ring-spark/40" : ""}`}>
        <iframe
          src={node.attrs.src as string}
          title="Vidéo"
          allow={VIDEO_IFRAME_ALLOW}
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full"
        />
      </div>
      <button
        type="button"
        onClick={deleteNode}
        contentEditable={false}
        className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-danger"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden /> Retirer la vidéo
      </button>
    </NodeViewWrapper>
  );
}
