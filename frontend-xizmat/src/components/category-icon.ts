import { CakeIcon, CarFrontIcon, HomeIcon, type LucideIcon } from "lucide-react";

import type { ServiceCategory } from "@/lib/types";

export const CATEGORY_ICON: Record<ServiceCategory, LucideIcon> = {
  KORTEJ: CarFrontIcon,
  HOME_DECOR: HomeIcon,
  BIRTHDAY_DECOR: CakeIcon,
};
