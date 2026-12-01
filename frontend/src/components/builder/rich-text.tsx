"use client";

import TextAlign from "@tiptap/extension-text-align";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon, BoldIcon, BracesIcon, Heading2Icon, Heading3Icon, Heading4Icon, ItalicIcon, ListIcon, ListOrderedIcon, UnderlineIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { tokenHtml } from "@/lib/builder";
import { cn } from "@/lib/utils";

import { useBuilder } from "./context";
import { ReferenceToken } from "./reference-token";

/** Inline rich text for one element or table cell. Mounted only while the
 * element is being edited; everything else renders as static HTML. */
export function RichText({ html, onChange, onDone, compact, autofocus, collection }: { html: string; onChange: (html: string) => void; onDone?: () => void; compact?: boolean; autofocus?: boolean; collection?: string | null }) {
  const b = useBuilder();
  const changed = useRef(onChange);
  changed.current = onChange;
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: { openOnClick: false } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      ReferenceToken,
    ],
    content: html,
    autofocus: autofocus ? "end" : false,
    editorProps: { attributes: { class: cn("tpl-prose outline-none", compact ? "min-h-6" : "min-h-10") } },
    onUpdate: ({ editor }) => changed.current(editor.getHTML()),
    onFocus: ({ editor }) => b.setActiveEditor(editor),
  });
  useEffect(() => () => b.setActiveEditor(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"),
            h2: e.isActive("heading", { level: 2 }), h3: e.isActive("heading", { level: 3 }), h4: e.isActive("heading", { level: 4 }),
            ul: e.isActive("bulletList"), ol: e.isActive("orderedList"),
            left: e.isActive({ textAlign: "left" }), center: e.isActive({ textAlign: "center" }), right: e.isActive({ textAlign: "right" }),
          }
        : null,
  });

  const insert = async () => {
    const q = await b.pickQuestion({ title: "Insert an answer" });
    if (q && editor) {
      b.remember(q);
      editor.chain().focus().insertContent(tokenHtml(q, collection)).insertContent(" ").run();
    }
  };

  if (!editor || !state) return <div className="min-h-10" />;
  const btn = (on: boolean, label: string, icon: React.ReactNode, run: () => void) => (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={run} className={cn("grid size-7 place-items-center rounded-md transition-colors", on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
      {icon}
    </button>
  );
  const c = () => editor.chain().focus();
  return (
    <div className="flex flex-col gap-1.5" onKeyDown={(e) => { if (e.key === "Escape") onDone?.(); }}>
      <div role="toolbar" aria-label="Text formatting" className="bg-popover sticky top-2 z-20 flex w-fit flex-wrap items-center gap-0.5 rounded-lg border p-0.5 shadow-[0_8px_24px_-12px_oklch(0.2_0.05_264/0.35)]">
        {btn(state.bold, "Bold", <BoldIcon className="size-3.5" />, () => c().toggleBold().run())}
        {btn(state.italic, "Italic", <ItalicIcon className="size-3.5" />, () => c().toggleItalic().run())}
        {btn(state.underline, "Underline", <UnderlineIcon className="size-3.5" />, () => c().toggleUnderline().run())}
        {!compact && (
          <>
            <span className="bg-border mx-0.5 h-4 w-px" />
            {btn(state.h2, "Title", <Heading2Icon className="size-3.5" />, () => c().toggleHeading({ level: 2 }).run())}
            {btn(state.h3, "Heading", <Heading3Icon className="size-3.5" />, () => c().toggleHeading({ level: 3 }).run())}
            {btn(state.h4, "Subheading", <Heading4Icon className="size-3.5" />, () => c().toggleHeading({ level: 4 }).run())}
            <span className="bg-border mx-0.5 h-4 w-px" />
            {btn(state.ul, "Bulleted list", <ListIcon className="size-3.5" />, () => c().toggleBulletList().run())}
            {btn(state.ol, "Numbered list", <ListOrderedIcon className="size-3.5" />, () => c().toggleOrderedList().run())}
            <span className="bg-border mx-0.5 h-4 w-px" />
            {btn(state.left, "Align left", <AlignLeftIcon className="size-3.5" />, () => c().setTextAlign("left").run())}
            {btn(state.center, "Center", <AlignCenterIcon className="size-3.5" />, () => c().setTextAlign("center").run())}
            {btn(state.right, "Align right", <AlignRightIcon className="size-3.5" />, () => c().setTextAlign("right").run())}
          </>
        )}
        <span className="bg-border mx-0.5 h-4 w-px" />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={insert} className="text-primary-text hover:bg-primary/10 flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors">
          <BracesIcon className="size-3.5" /> Insert answer
        </button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
