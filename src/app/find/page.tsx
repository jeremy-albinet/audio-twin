import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { requireUser } from "@/server/auth";
import { hasSubmission } from "@/server/service";
import { FindFlow } from "./FindFlow";

export default function FindPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Gate />
    </Suspense>
  );
}

async function Gate() {
  const user = await requireUser("/find");
  if (await hasSubmission(user.id)) redirect("/status");
  return <FindFlow />;
}
