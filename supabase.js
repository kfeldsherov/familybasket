

import { createClient } from
  "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL =
  "https://axxclmtaazynwcrmewmx.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_Q0I7VLlO3uRMQz-bE-QpRw_wZUD210m";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);
