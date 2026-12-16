import { isAllowedRedirectUri, isValidChallenge, redirectLabel, verifyClientId } from "@/server/oauth";
import { getPermissions } from "@/server/services/integrations";
import { ConsentButtons } from "./consent-buttons";

export const dynamic = "force-dynamic";

type Q = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function Problem({ text }: { text: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-[2rem] leading-tight">Can&apos;t connect</h1>
      <p role="alert" className="mt-3 text-[15px]">
        {text}
      </p>
    </main>
  );
}

/**
 * OAuth consent for the Claude connector. The proxy has already made sure the
 * owner is signed in. Nothing is shared until they press Allow.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const clientId = one(q.client_id);
  const redirectUri = one(q.redirect_uri);
  const client = verifyClientId(clientId);
  // Never send anything to an address we can't vouch for.
  if (!client || !client.redirectUris.includes(redirectUri) || !isAllowedRedirectUri(redirectUri)) {
    return <Problem text="This connection request isn't from an app this coach recognizes. Start again from Claude's connector settings." />;
  }
  if (one(q.response_type) !== "code" || one(q.code_challenge_method) !== "S256" || !isValidChallenge(one(q.code_challenge))) {
    return <Problem text="This connection request is missing a security check. Update the Claude app and try again." />;
  }
  const p = await getPermissions("claude");
  const reads = [p.readTraining && "your plan, workouts and progress", p.readHealth && "your weight, sleep, steps and heart rate", p.readNutrition && "your food log and calorie targets"].filter(Boolean) as string[];

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <h1 className="text-[2rem] leading-tight">Connect {client.name} to your coach?</h1>
      <p role="note" className="mt-3 rounded-md bg-caution-wash p-3 text-[14px]">
        Only press Allow if you started this yourself, just now, from Claude&apos;s connector settings. If someone sent you this link, close the page: allowing it would let their Claude account read your data.
      </p>
      {reads.length ? (
        <>
          <p className="mt-3 text-[15px]">{client.name} will be able to read, so you can ask it about your real numbers:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px]" aria-label="What Claude can read">
            {reads.map((r) => (
              <li key={r}>{r[0]!.toUpperCase() + r.slice(1)}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-[15px]">{client.name} won&apos;t be able to read anything yet: every kind of data is turned off in Settings, under What each connection may do.</p>
      )}
      <h2 className="mt-5 text-[15px] font-semibold">Good to know</h2>
      <ul className="mt-1 list-disc space-y-1.5 pl-5 text-[15px] text-slate">
        <li>It can only read. It can&apos;t change your plan, targets or logs.</li>
        <li>Your private health notes and screening answers are never shared.</li>
        <li>Whatever it reads goes to Anthropic, the company that makes Claude, under your Claude account&apos;s privacy settings.</li>
        <li>You can disconnect at any time in Settings, under Claude app.</li>
      </ul>
      <p className="hint mt-4 text-[13px]">You&apos;ll be sent back to {redirectLabel(redirectUri)}.</p>
      <ConsentButtons clientId={clientId} redirectUri={redirectUri} codeChallenge={one(q.code_challenge)} state={one(q.state) || undefined} name={client.name} />
    </main>
  );
}
