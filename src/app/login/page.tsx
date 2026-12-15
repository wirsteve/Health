import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { SetupForm } from "./setup-form";
import { needsSetup } from "@/server/services/passphrase";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const { setup } = await searchParams;
  const firstRun = await needsSetup().catch(() => false);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-[2.6rem] leading-none">Coach</h1>
      {firstRun ? (
        setup ? (
          <>
            <p className="hint mb-8 mt-2">Welcome. Choose the passphrase you&apos;ll use to sign in. Only you will know it.</p>
            <SetupForm code={setup} />
          </>
        ) : (
          <p className="hint mt-2">This coach isn&apos;t set up yet. Open the setup link you were given.</p>
        )
      ) : (
        <>
          <p className="hint mb-8 mt-2">Private to you. Enter your passphrase to continue.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </>
      )}
    </main>
  );
}
