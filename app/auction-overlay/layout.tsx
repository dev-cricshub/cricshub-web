import type { Metadata } from "next";

// The address is the password: keep it out of search engines and Referer headers.
export const metadata: Metadata = {
  title: "CricsHub auction overlay",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** OBS and vMix key out nothing: the page itself must be transparent. */
export default function AuctionOverlayLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style>{`
  :root { color-scheme: normal; }
  html, body {
    background: transparent !important;
    background-color: transparent !important;
    overflow: hidden;
    margin: 0;
    width: 100vw;
    height: 100vh;
  }
`}</style>
      {children}
    </>
  );
}
