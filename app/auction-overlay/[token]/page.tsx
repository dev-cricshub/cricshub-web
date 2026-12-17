import { OverlayScreen } from "./OverlayScreen";

/** Transparent lower-third and sidebars for OBS / vMix: add as a 1920×1080 browser source. */
export default async function AuctionOverlayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OverlayScreen token={token} />;
}
