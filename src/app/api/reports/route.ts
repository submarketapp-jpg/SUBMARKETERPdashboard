import { handler } from "@/lib/route";
import { REPORTS } from "@/lib/reports";
export const GET = handler(async () => ({ reports: REPORTS }));
