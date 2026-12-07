import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { qrSvg } from "@/server/qr";
import { appUrl } from "@/server/request";
import { listShareLinks } from "@/server/services/share";
import { ShareView } from "./share-view";

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireStaff("share.manage", id);
  const links = await listShareLinks(await getDb(), id);
  const withQr = await Promise.all(
    links.map(async (l) => ({
      id: l.id,
      url: `${appUrl()}/s/${l.token}`,
      sections: l.sections,
      active: l.active,
      createdAt: l.createdAt.toISOString(),
      qr: l.active ? await qrSvg(`${appUrl()}/s/${l.token}`) : null,
    })),
  );
  return <ShareView councilId={id} links={withQr} />;
}
