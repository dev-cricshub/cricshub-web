import type { Metadata } from "next";
import { StreamScreen } from "./StreamScreen";

// The address is the password: keep it out of search engines and Referer headers.
export const metadata: Metadata = {
  title: "CricsHub auction stream",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Big screen by default; `?design=spectator` shows the spectator layout instead. */
export default async function AuctionStreamPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ design?: string | string[] }>;
}) {
  const { token } = await params;
  const { design } = await searchParams;
  return <StreamScreen token={token} spectator={design === "spectator"} />;
}
