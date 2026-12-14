export const metadata = { title: "Offline" };

export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center px-6">
      <h1 className="text-[2.2rem]">You&apos;re offline</h1>
      <p className="mt-2 text-[16px] text-slate">Coach needs a connection to your server. Your data stays on the server, not on this phone, so nothing is shown while offline.</p>
      <p className="mt-4 text-[16px]">If today&apos;s workout is a ride, you can still start it in the Peloton app and it will sync later.</p>
    </main>
  );
}
