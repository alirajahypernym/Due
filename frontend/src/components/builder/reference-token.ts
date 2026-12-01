import { Node, mergeAttributes } from "@tiptap/core";

import { TOKEN } from "@/lib/builder";

/** An answer reference inside rich text: an inline atom that keeps the
 * question id and, inside a repeating table, its collection. */
export const ReferenceToken = Node.create({
  name: "referenceToken",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      referenceId: { default: null, parseHTML: (el) => el.getAttribute("data-reference-id"), renderHTML: (a) => ({ "data-reference-id": a.referenceId }) },
      collectionId: { default: null, parseHTML: (el) => el.getAttribute("data-collection-id"), renderHTML: (a) => (a.collectionId ? { "data-collection-id": a.collectionId } : {}) },
      label: { default: "", parseHTML: (el) => el.textContent ?? "", renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: TOKEN }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [TOKEN, mergeAttributes(HTMLAttributes), node.attrs.label || "Answer"];
  },
  renderText({ node }) {
    return `[${node.attrs.label}]`;
  },
});
