import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { supportHandler } from "./handler.mjs";

Deno.serve(supportHandler({
  token: Deno.env.get("TELEGRAM_BOT_TOKEN"),
  chat: Deno.env.get("TELEGRAM_SUPPORT_CHAT_ID"),
  async authorize(authorization: string) {
    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return 401;
    const access = await client.rpc("get_platform_access_state");
    return !access.error && access.data?.access_status === "active" ? 200 : 403;
  },
}));
