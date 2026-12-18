import { redirect } from "next/navigation";
import { Dashboard } from "@/components/Dashboard";
import { LoadError } from "@/components/LoadError";
import { isAdmin, shareAccess } from "@/lib/admin";
import { publicOrigin } from "@/lib/site-url";
import { getDashboardData, toClientData } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (!(await isAdmin())) redirect("/login");
  try {
    const [data, share] = await Promise.all([getDashboardData(), shareAccess()]);
    return <Dashboard data={toClientData(data)} shareOrigin={publicOrigin()} shareAccess={share} />;
  } catch (err) {
    console.error("Gagal memuat data survei:", err);
    return <LoadError message={err instanceof Error ? err.message : String(err)} />;
  }
}
