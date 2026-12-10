import type { NextRequest } from "next/server";

import { forwardToBackend } from "@/lib/backend-proxy";

// Dev / Node host only: the public invitation page /t/<slug>/ is rendered by Django.
// (The static export leaves route handlers out; there Django answers /t/ itself.)
const handler = (request: NextRequest) => forwardToBackend(request);

export { handler as GET, handler as HEAD };
