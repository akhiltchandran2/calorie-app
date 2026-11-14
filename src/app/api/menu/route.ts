import { z } from "zod";
import { geminiJson, requireUser } from "@/lib/server";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const DishSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(300).optional(),
  price: z.number().min(0).max(1_000_000).optional(),
  portion_note: z.string().min(1).max(160),
  kcal: z.number().min(0).max(5000),
  protein_g: z.number().min(0).max(1000),
  carbs_g: z.number().min(0).max(1000),
  fat_g: z.number().min(0).max(1000),
  fiber_g: z.number().min(0).max(1000),
  sugar_g: z.number().min(0).max(1000),
  sodium_mg: z.number().min(0).max(50000),
  grams: z.number().min(1).max(5000),
});

const MenuSchema = z.object({
  restaurant_hint: z.string().max(120).optional(),
  dishes: z.array(DishSchema).max(25),
});

const RequestSchema = z.object({
  image: z.string().min(1),
  remaining: z.object({ kcal: z.number().min(0).max(20000), protein_g: z.number().min(0).max(1000) }),
});

const SYSTEM = `Read the printed restaurant menu in the image. Return each distinct dish you can confidently read, up to 25, with a nutrition estimate for one typical restaurant portion. Do not invent unreadable dishes or prices.
- Recognize Indian menus and names, including Kerala and South Indian dishes such as appam, puttu, idiyappam, dosa, idli, porotta, thali, sambar, avial, thoran, fish curry, beef fry, and matta rice. Preserve recognizable dish names.
- Estimate calories, protein, carbs, fat, fiber, sugar, sodium, and edible portion weight using a typical restaurant serving, accounting for oil, coconut, sauces, and gravy.
- portion_note should briefly describe the serving assumed (for example, "2 pieces with one katori curry").
- Include a menu description or price only when readable. Numbers are estimates, not medical advice.
- If no dishes are legible, return an empty dishes array.`;

export async function POST(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;

  let raw: unknown;
  try {
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await req.formData();
      const imageFile = form.get("image");
      if (!(imageFile instanceof File))
        return Response.json({ error: "Menu photo is required" }, { status: 400 });
      if (imageFile.size > MAX_IMAGE_BYTES || !imageFile.type.startsWith("image/")) {
        return Response.json({ error: "Image missing, too large, or unsupported" }, { status: 400 });
      }
      raw = {
        image: Buffer.from(await imageFile.arrayBuffer()).toString("base64"),
        remaining: JSON.parse(String(form.get("remaining") ?? "{}")),
      };
    } else {
      raw = await req.json();
    }
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success || parsed.data.image.length * 0.75 > MAX_IMAGE_BYTES) {
    return Response.json({ error: "Image or remaining budget is invalid" }, { status: 400 });
  }

  const { image, remaining } = parsed.data;
  const result = await geminiJson(
    [
      { inlineData: { mimeType: "image/jpeg", data: image } },
      {
        text: `Remaining today: ${remaining.kcal} kcal and ${remaining.protein_g} g protein. Read this menu.`,
      },
    ],
    SYSTEM,
    MenuSchema,
    undefined,
    req,
  );
  if ("response" in result) return result.response;
  return Response.json({ ...result.data, dishes: result.data.dishes.slice(0, 25) });
}
