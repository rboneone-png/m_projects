import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AuthForm from "@/components/AuthForm";
import { isGoogleEnabled } from "@/lib/google";
import { isRegistrationOpen } from "@/lib/registration";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <Suspense>
      <AuthForm mode="login" googleEnabled={isGoogleEnabled()} canRegister={await isRegistrationOpen()} />
    </Suspense>
  );
}
