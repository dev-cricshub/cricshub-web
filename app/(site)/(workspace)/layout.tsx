import { WorkspaceShell } from "@/app/components/layout/Workspace";

// Everything a signed-in user works in: home, Stream Studio, auctions, account and plans.
// The landing site and the sign-in page sit outside this group and keep their own look.
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
