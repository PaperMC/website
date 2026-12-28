import type { APIRoute } from "astro";
import { getCachedPaperStableVersion, getProjectDescriptorOrError } from "@/utils/download";
import { env } from "cloudflare:workers";

export const GET: APIRoute = async () => {
  const kv = env.WEBSITE_CACHE;
  let ver = kv ? await getCachedPaperStableVersion(kv) : null;
  if (ver === null) {
    const projectDescriptor = await getProjectDescriptorOrError("paper");
    const foundVer = projectDescriptor.value?.latestStableVersion;
    if (foundVer) {
      ver = foundVer;
    }
  }

  if (ver !== null) {
    return new Response(
      JSON.stringify({
        version: ver,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }

  return new Response(
    JSON.stringify({
      error: "Internal server error",
    }),
    {
      status: 500,
      headers: {
        "Content-Type": "application/json",
      },
    }
  );
};
