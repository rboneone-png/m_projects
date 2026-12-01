import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AuthForm from "@/components/AuthForm";
import { isGoogleEnabled } from "@/lib/google";

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <Suspense>
      <AuthForm mode="register" googleEnabled={isGoogleEnabled()} />
    </Suspense>
  );
}
