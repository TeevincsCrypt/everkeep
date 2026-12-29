import type { Metadata } from "next";
import { Nav } from "@/components/nav";
import { OverviewProvider } from "@/components/overview";

export const metadata: Metadata = { title: "Your money", robots: { index: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:flex">
      <Nav />
      <main className="min-w-0 flex-1"><OverviewProvider>{children}</OverviewProvider></main>
    </div>
  );
}
