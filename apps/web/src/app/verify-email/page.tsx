import { Suspense } from "react";
import { VerifyEmailScreen } from "../../features/auth/verify-email-screen";

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface-cream px-6 py-10 text-center">Carregando a confirmação…</main>}>
      <VerifyEmailScreen />
    </Suspense>
  );
}
