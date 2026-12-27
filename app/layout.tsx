import "@fontsource-variable/dm-sans/index.css";
import type { Metadata } from "next";
import "./globals.css";
import "./design.css";
import "./finish.css";

export const metadata: Metadata = {
  title: { default: "Printora", template: "%s · Printora" },
  description: "Secure QR-based printing for CSC and Xerox shops",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var p=localStorage.getItem('printora-mode'),h=new Date().getHours();document.documentElement.dataset.theme=p==='dark'||p==='light'?p:h>=6&&h<18?'light':'dark'}catch{}",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
