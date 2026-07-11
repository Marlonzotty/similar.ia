import type { Metadata } from "next";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: "SimilarIA",
  description: "Pesquisa juridica de laudos tecnicos com curadoria editorial."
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

