import { Suspense } from "react";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-[2.6rem] leading-none">Coach</h1>
      <p className="hint mb-8 mt-2">Private to you. Enter your passphrase to continue.</p>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
