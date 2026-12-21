import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnvironment } from "./env";

export async function updateSession(request: NextRequest) {
  const { url, publishableKey } = getSupabasePublicEnvironment();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, cacheHeaders) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });

        // Supabase marks refreshed-auth responses as private/no-store. Preserve
        // these headers so intermediaries cannot cache user-specific responses.
        for (const [name, value] of Object.entries(cacheHeaders ?? {})) {
          response.headers.set(name, value);
        }
      },
    },
  });

  // Refresh and validate cookie-backed claims before Server Components render.
  // Authorization decisions still use auth.getUser() in protected server code.
  await supabase.auth.getClaims();

  return response;
}
