import type { MessageBlock } from "@rakazo/contracts";
import type { PrismaClient } from "@rakazo/db";
import { storedMessageBlocks } from "@rakazo/db";

export type TeamChatReply = NonNullable<Awaited<ReturnType<typeof loadTeamChatReply>>>;

/**
 * A run's final reply, led by the product cards the bot showed earlier in the run, with the run's
 * pages, each once with its newest card, wherever in the run it was shown, and the files it
 * attached, in order, with the pictures of its app cards. `attach_file` posts each file as its own
 * message before the reply.
 */
export async function loadTeamChatReply(prisma: Pick<PrismaClient, "message">, runId: string) {
  const rows = await prisma.message.findMany({
    where: { runId, role: "bot" },
    orderBy: { seq: "asc" },
    select: { id: true, blocks: true },
  });
  const reply = rows.at(-1);
  if (!reply) return undefined;
  const products: MessageBlock[] = [];
  const pages = new Map<string, MessageBlock>();
  const files: Array<{ messageId: string; artifactId: string }> = [];
  // Cards the chat app gets nothing of, for the delivery log.
  let cardsWithoutPictures = 0;
  for (const row of rows)
    for (const block of storedMessageBlocks(row)) {
      if (block.kind === "products" && row !== reply) products.push(block);
      if (block.kind === "image" || block.kind === "file")
        files.push({ messageId: row.id, artifactId: block.artifactId });
      // A chat app cannot show an app's card, so the pictures the card showed go instead.
      if (block.kind === "app") {
        for (const image of block.images ?? [])
          files.push({ messageId: row.id, artifactId: image.artifactId });
        if (!block.images?.length) cardsWithoutPictures += 1;
      }
      if (block.kind === "page") {
        pages.delete(block.pageId);
        pages.set(block.pageId, block);
      }
    }
  return {
    id: reply.id,
    blocks: [...products, ...storedMessageBlocks(reply)],
    pages: [...pages.values()],
    files,
    cardsWithoutPictures,
  };
}
