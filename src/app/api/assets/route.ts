import { userRoute } from "@/server/http";
import { stockProvider } from "@/server/stocks";

export const GET = userRoute(async () => ({ assets: await stockProvider().assets() }));
