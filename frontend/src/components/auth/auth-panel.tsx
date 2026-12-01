"use client";

import { motion, useReducedMotion } from "motion/react";
import { CheckIcon, FileTextIcon, ShieldAlertIcon } from "lucide-react";

const ease = [0.23, 1, 0.32, 1] as const;

const steps = [
  { icon: FileTextIcon, title: "The seller fills the data room", body: "Folders, indexes and every version, watermarked to whoever opens it." },
  { icon: CheckIcon, title: "The buyer reviews against a checklist", body: "Each document type has its own questions, answered beside the file." },
  { icon: ShieldAlertIcon, title: "Answers become the risk register", body: "Gaps go back as requests until the review can close." },
];

/**
 * The sign-in side panel: Due's one "announcement" surface, so it may use a
 * deep ground and a floating card. It shows the product's own vocabulary,
 * a real checklist question from the review templates, never invented data.
 */
export function AuthPanel() {
  const reduce = useReducedMotion();
  const rise = (i: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 10, filter: "blur(4px)" },
          animate: { opacity: 1, y: 0, filter: "blur(0px)" },
          transition: { duration: 0.6, ease, delay: 0.15 + i * 0.08 },
        };

  return (
    <aside className="due-announce relative hidden overflow-hidden text-white lg:flex lg:flex-col">
      <div className="due-grid-lines pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative flex flex-1 flex-col justify-between gap-12 p-12 xl:p-14">
        <motion.p {...rise(0)} className="text-sm text-white/70">
          Due diligence, without the spreadsheet relay
        </motion.p>

        <div className="flex flex-col gap-10">
          <motion.h2
            {...rise(1)}
            className="font-heading max-w-[22rem] text-[2.4rem]/[1.05] tracking-[-0.02em] text-balance"
          >
            Every document, question and risk of a deal, in one room.
          </motion.h2>

          <motion.figure
            {...rise(2)}
            className="w-full max-w-[24rem] rounded-xl bg-white/95 p-4 text-[oklch(0.18_0.012_265)] shadow-[0_30px_60px_-20px_oklch(0.12_0.06_265/0.6),0_0_0_1px_oklch(1_0_0/0.4)]"
            aria-label="A document review question"
          >
            <div className="flex items-center justify-between text-xs text-[oklch(0.5_0.012_265)]">
              <span>Vendor supplier contract · Review</span>
              <span className="inline-flex items-center gap-1.5">
                <svg width="14" height="14" viewBox="0 0 14 14" className="-rotate-90 text-[#396cda]" aria-hidden>
                  <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" opacity=".15" />
                  <motion.circle
                    cx="7"
                    cy="7"
                    r="5.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    initial={reduce ? false : { pathLength: 0 }}
                    animate={{ pathLength: 0.7 }}
                    transition={{ duration: 1.1, ease, delay: 0.6 }}
                  />
                </svg>
                Due in 4 days
              </span>
            </div>
            <p className="mt-3 text-[0.95rem]/snug font-medium">Has the contract been signed by all parties?</p>
            <p className="mt-1 text-xs/relaxed text-[oklch(0.5_0.012_265)]">
              Check the execution page for each party&apos;s signature and date.
            </p>
            <div className="mt-3 flex gap-1.5" role="presentation">
              <span className="rounded-full border border-[#396cda] bg-[#396cda]/10 px-3 py-1 text-xs font-medium text-[#2d58b8]">
                Yes
              </span>
              <span className="rounded-full border border-[oklch(0.18_0.012_265/0.12)] px-3 py-1 text-xs">No</span>
            </div>
          </motion.figure>
        </div>

        <ol className="grid gap-5">
          {steps.map((s, i) => (
            <motion.li key={s.title} {...rise(3 + i)} className="flex gap-3.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 ring-1 ring-white/20">
                <s.icon className="size-3.5" />
              </span>
              <span>
                <span className="block text-sm font-medium">{s.title}</span>
                <span className="block text-sm text-white/65">{s.body}</span>
              </span>
            </motion.li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
