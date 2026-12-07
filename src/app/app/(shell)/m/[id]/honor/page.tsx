import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { HonorBoard } from "@/ui/honor";

export default async function HonorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaff("council.view", id);
  const data = await loadCouncilData(await getDb(), id);
  const { board } = computeCouncil(data);
  return <HonorBoard board={board} council={data.council} />;
}
