import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AuthForm from "@/components/AuthForm";
import { isGoogleEnabled } from "@/lib/google";
import { isRegistrationOpen, REGISTRATION_CLOSED_MESSAGE } from "@/lib/registration";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");
  if (!(await isRegistrationOpen()))
    return (
      <div className="mx-auto mt-16 max-w-sm space-y-4 rounded-lg border bg-white p-6">
        <h1 className="text-xl font-bold">不開放自行註冊</h1>
        <p className="text-sm text-slate-600" data-testid="registration-closed">{REGISTRATION_CLOSED_MESSAGE}。</p>
        <Link href="/login" className="block text-center text-sm underline">回到登入</Link>
      </div>
    );
  return (
    <Suspense>
      <AuthForm mode="register" googleEnabled={isGoogleEnabled()} />
    </Suspense>
  );
}
