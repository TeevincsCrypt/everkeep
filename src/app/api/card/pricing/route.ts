import { cardPricing } from "@/server/cards";
import { userRoute } from "@/server/http";

export const GET = userRoute(() => cardPricing());
