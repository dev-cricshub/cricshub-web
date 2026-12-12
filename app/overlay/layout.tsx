import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Cricshub Stream Overlay",
};

// The root layout already renders <html> and <body>. A second <html> here is invalid
// and causes hydration errors, so this layout only adds the transparent-page styles
// that the OBS browser source needs.
export default function OverlayLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <style>{`
  :root { color-scheme: normal; }
  *, *::before, *::after {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }
  html, body {
    background: transparent !important;
    background-color: transparent !important;
    overflow: hidden;
    width: 100vw;
    height: 100vh;
  }
`}</style>
            {children}
        </>
    );
}
