import type { Metadata } from "next";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: "SimilarIA",
  description: "Pesquisa de laudos técnicos e escritório virtual para advocacia."
};

type RootLayoutProps = {
  children: React.ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}

