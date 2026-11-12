import type { ComponentProps } from "react";
import {
  ArrowClockwise,
  ArrowUp,
  Bread,
  CalendarBlank,
  Camera,
  CameraRotate,
  CaretDown,
  CaretRight,
  ChartBar,
  Check,
  Cookie,
  Egg,
  EnvelopeSimple,
  Fire,
  ForkKnife,
  GearSix,
  House,
  Image as ImageIcon,
  Lightning,
  Orange,
  PencilSimple,
  Plus,
  Minus,
  ShieldCheck,
  Target,
  Trash,
  User,
  X,
  BowlSteam,
  CaretUp,
  Carrot,
  type Icon as PhosphorIcon,
  Microphone,
  Barcode,
  Star,
} from "@phosphor-icons/react";

// App icon names mapped to Phosphor icons (phosphoricons.com). Screens use
// these names, so swapping an icon happens here only.
const icons = {
  camera: Camera,
  pencil: PencilSimple,
  home: House,
  user: User,
  flame: Fire,
  trash: Trash,
  close: X,
  check: Check,
  chevron: CaretRight,
  "chevron-right": CaretRight,
  "chevron-down": CaretDown,
  "chevron-up": CaretUp,
  plus: Plus,
  minus: Minus,
  refresh: ArrowClockwise,
  image: ImageIcon,
  calendar: CalendarBlank,
  settings: GearSix,
  bars: ChartBar,
  flip: CameraRotate,
  flash: Lightning,
  shield: ShieldCheck,
  target: Target,
  "arrow-up": ArrowUp,
  mail: EnvelopeSimple,
  meal: ForkKnife,
  mic: Microphone,
  barcode: Barcode,
  star: Star,
  // food types for item rows and photo tags
  "food-grain": BowlSteam,
  "food-protein": Egg,
  "food-veg": Carrot,
  "food-bread": Bread,
  "food-fruit": Orange,
  "food-snack": Cookie,
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof icons;

export default function Icon({
  name,
  size = 22,
  filled = false,
  ...props
}: { name: IconName; size?: number; filled?: boolean } & Omit<ComponentProps<PhosphorIcon>, "weight">) {
  const Component = icons[name];
  return <Component size={size} weight={filled ? "fill" : "regular"} aria-hidden="true" {...props} />;
}
