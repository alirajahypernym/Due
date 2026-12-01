"use client";

import type { Editor } from "@tiptap/react";
import { createContext, useContext } from "react";

import type { Question } from "@/lib/review";

export interface BuilderCtx {
  editable: boolean;
  questions: Record<string, Question>;
  remember: (q: Question) => void;
  /** The rich-text editor that has focus, where "Insert answer" goes. */
  activeEditor: Editor | null;
  setActiveEditor: (e: Editor | null) => void;
  /** Opens the question picker; resolves with the picked question. */
  pickQuestion: (opts?: { types?: string[]; title?: string }) => Promise<Question | null>;
}

export const Ctx = createContext<BuilderCtx | null>(null);
export const useBuilder = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useBuilder outside the builder");
  return c;
};
