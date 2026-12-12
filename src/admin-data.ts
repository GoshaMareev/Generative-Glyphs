export type Role = "user" | "admin";
export type Status = "active" | "blocked";
export type Moderation = "block" | "unblock" | "revoke";
export type AccountRow = {
  id: string;
  name: string;
  avatar: string;
  moderator?: number;
  role: Role;
  status: Status;
  created: number | null;
  lastSeen: number | null;
  providers: string;
  projects: number;
  sessions: number;
};
export type AuditRow = {
  id: number;
  at: number;
  actor: string | null;
  actorName: string | null;
  target: string;
  targetName: string | null;
  action: Moderation | Role;
};
export type Page<T> = { rows: T[]; total: number };
export const formats = [
  "png",
  "jpg",
  "svg",
  "gif",
  "mp4",
  "webm",
  "sequence",
  "favorites",
  "alphabet-png",
  "alphabet-svg",
  "alphabet-zip",
  "embed",
] as const;
export type Format = (typeof formats)[number];
export type Metric = {
  day: string;
  kind: "start" | "active" | "registrations" | "projects" | "exports" | "issues";
  detail: string;
  total: number;
  latest: number;
};
export interface Overview {
  now: number;
  accounts: { total: number; blocked: number; today: number; week: number; month: number };
  projects: { mode: string; total: number; bytes: number; nodes: number; updated: number }[];
  metrics: Metric[];
  sessions: number;
  version: string;
}
