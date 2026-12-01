import {
  ClipboardCheckIcon,
  FileLockIcon,
  GitMergeIcon,
  type LucideIcon,
  MessageSquareReplyIcon,
  PlusIcon,
  SendIcon,
} from "lucide-react";

import type { ProjectKind } from "@/lib/types";

export const PROJECT_KINDS: {
  kind: ProjectKind;
  title: string;
  body: string;
  icon: LucideIcon;
}[] = [
  { kind: "MA", title: "Mergers & acquisitions", body: "Run a buy-side or sell-side deal with a data room, reviews and requests.", icon: GitMergeIcon },
  { kind: "DOCUMENT_SHARING", title: "Document sharing", body: "Share confidential files with advisers, customers or suppliers.", icon: FileLockIcon },
  { kind: "SEND_QUESTIONNAIRE", title: "Send questionnaires", body: "Collect answers and evidence from suppliers, partners or teams.", icon: SendIcon },
  { kind: "ANSWER_QUESTIONS", title: "Answer questions", body: "Respond to auditors, buyers or stakeholders in one place.", icon: MessageSquareReplyIcon },
  { kind: "SELF_ASSESSMENT", title: "Self assessment", body: "Measure your organization's compliance maturity.", icon: ClipboardCheckIcon },
  { kind: "BLANK", title: "Blank project", body: "Start empty and shape it to the work.", icon: PlusIcon },
];

export const kindMeta = (kind: ProjectKind) => PROJECT_KINDS.find((k) => k.kind === kind) ?? PROJECT_KINDS[5];
