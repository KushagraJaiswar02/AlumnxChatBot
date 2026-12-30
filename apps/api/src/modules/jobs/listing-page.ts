import { z } from "zod";

const listingUrl = /^https:\/\/alumnx\.com\/jobs\/[\w-]{1,64}$/;
const maxPageCharacters = 300_000;
const posting = z.object({
  "@type": z.literal("JobPosting"),
  description: z.string().trim().min(1),
  hiringOrganization: z.object({ name: z.string().trim().min(1) }).optional(),
});

export interface ListingDetails {
  description: string;
  company: string | null;
}

// The MCP search omits descriptions. The official listing page publishes one as JobPosting data.
export async function readListingPage(
  url: string | null,
): Promise<ListingDetails | null> {
  if (!url || !listingUrl.test(url)) return null;
  try {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) return null;
    const html = (await response.text()).slice(0, maxPageCharacters);
    const blocks = html.matchAll(
      /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g,
    );
    for (const [, block] of blocks) {
      const parsed = posting.safeParse(parseJson(block));
      if (parsed.success)
        return {
          description: parsed.data.description
            .replace(/<[^>]*>/g, " ")
            .slice(0, 6000),
          company: parsed.data.hiringOrganization?.name.slice(0, 160) ?? null,
        };
    }
  } catch {
    return null;
  }
  return null;
}

function parseJson(value: string | undefined): unknown {
  try {
    return JSON.parse(value ?? "");
  } catch {
    return null;
  }
}
