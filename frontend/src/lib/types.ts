export type OrgRole = "OWNER" | "ADMIN" | "MEMBER" | "CLIENT" | "VENDOR";

export interface Person {
  id: string;
  name: string;
  email: string;
  initials: string;
}

export interface MembershipSummary {
  id: string;
  name: string;
  slug: string;
  plan: string;
  role: OrgRole;
  logo_url?: string | null;
}

export interface Me {
  id: string;
  email: string;
  name: string;
  initials: string;
  theme: "system" | "light" | "dark";
  is_verified: boolean;
  has_password: boolean;
  is_staff: boolean;
  organizations: MembershipSummary[];
  active_organization_id: string | null;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: "TRIAL" | "TEAMS" | "ENTERPRISE";
  max_seats: number;
  seats_used: number;
  trial_ends_at: string | null;
  trial_days_left: number | null;
  is_read_only: boolean;
  use_cases: string[];
  owner_id: string;
  role: OrgRole | null;
  logo_url: string | null;
  created_at: string;
}

export interface Member {
  user: Person;
  role: OrgRole;
  joined_at: string;
}

export interface Invitation {
  id: string;
  email: string;
  name: string;
  role: OrgRole;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED";
  is_open: boolean;
  invited_by: Person;
  organization_name: string;
  expires_at: string;
  created_at: string;
}

export type ProjectKind =
  | "BLANK"
  | "MA"
  | "DOCUMENT_SHARING"
  | "SELF_ASSESSMENT"
  | "SEND_QUESTIONNAIRE"
  | "ANSWER_QUESTIONS"
  | "TENDER";

export interface Project {
  id: string;
  slug: string;
  name: string;
  kind: ProjectKind;
  kind_label: string;
  transaction_type: string;
  transaction_type_label: string;
  industry: string;
  sector: string;
  client_role: string;
  description: string;
  target_date: string | null;
  review_date: string | null;
  cover_url: string | null;
  is_archived: boolean;
  archived_at: string | null;
  ai_assistant_enabled: boolean;
  show_index_to_clients: boolean;
  creator: Person;
  people: Person[];
  created_at: string;
  updated_at: string;
  last_visited_at: string | null;
  access?: { is_manager: boolean; flags: string[]; side: Side; team_ids: string[] };
}

export type Side = "SELL" | "BUY" | "NEUTRAL";

export interface Team {
  id: string;
  name: string;
  side: Side;
  is_managers: boolean;
  flags: string[];
  members: Person[];
}

export const ROLE_LABEL: Record<OrgRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  MEMBER: "Member",
  CLIENT: "Client",
  VENDOR: "Vendor",
};

export const TRANSACTION_TYPES: { value: string; label: string }[] = [
  { value: "ASSET_SALE", label: "Asset sale" },
  { value: "SHARE_SALE", label: "Share sale" },
  { value: "IPO", label: "Initial public offering (IPO)" },
  { value: "SUPPLY_CHAIN_DUE_DILIGENCE", label: "Supply chain due diligence" },
  { value: "TENDER", label: "Tender" },
  { value: "QUESTIONNAIRE", label: "Questionnaire" },
  { value: "SELF_ASSESSMENT", label: "Self assessment" },
  { value: "OTHER", label: "Other" },
];
