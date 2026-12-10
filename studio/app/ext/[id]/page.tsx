import { notFound } from "next/navigation";
import { getContentDir } from "@/lib/config";
import { panelFor } from "@/lib/extensions";
import { Header } from "@/components/Header";
import { ExtensionPanel } from "@/components/ExtensionPanel";

export const dynamic = "force-dynamic";

export default async function ExtensionPanelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const panel = await panelFor(getContentDir(), id).catch(() => null);
  if (!panel) notFound();
  return (
    <>
      <Header />
      <ExtensionPanel id={panel.id} label={panel.label} entryFile={panel.entryFile} allow={panel.allow} />
    </>
  );
}
