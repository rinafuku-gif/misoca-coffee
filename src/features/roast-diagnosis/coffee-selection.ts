import { beanPageId, joinCatalogWithDisplay, type BeanDisplay } from "../shop/bean-display";
import type { Catalog } from "../shop/purchase-catalog";

export const countries = {
  ethiopia: { label: "エチオピア", name: /エチオピア|\bethiopia\b/i },
  guatemala: { label: "グアテマラ", name: /グアテマラ|\bguatemala\b/i },
  brazil: { label: "ブラジル", name: /ブラジル|\bbra[sz]il\b/i },
  colombia: { label: "コロンビア", name: /コロンビア|\bcolombia\b/i },
  costaRica: { label: "コスタリカ", name: /コスタ\s*リカ|\bcosta\s+rica\b/i },
  elSalvador: { label: "エルサルバドル", name: /エル\s*サルバドル|\bel\s+salvador\b/i },
  rwanda: { label: "ルワンダ", name: /ルワンダ|\brwanda\b/i },
  kenya: { label: "ケニア", name: /ケニア|\bkenya\b/i },
  peru: { label: "ペルー", name: /ペルー|\bper[uú]\b/i },
} as const;

export type Country = keyof typeof countries;
export type Flavor = "bright" | "fruit" | "sweet" | "roasty";

export const roastCountryCode: Record<Country, string> = {
  ethiopia: "et", guatemala: "gt", brazil: "br", colombia: "co", costaRica: "cr",
  elSalvador: "sv", rwanda: "rw", kenya: "ke", peru: "pe",
};

export const experienceCountries = ["ethiopia", "guatemala", "brazil"] as const satisfies readonly Country[];

export const flavorLabels = {
  bright: "花・柑橘の香り",
  fruit: "熟した果実・ベリー",
  sweet: "ナッツ・キャラメルの甘い香り",
  roasty: "カカオ・香ばしい余韻",
} satisfies Record<Flavor, string>;

type OriginExample = { country: Country; example: string; source: string };

const ethiopia = "https://www.ethiocoffee.co/offerings";
const guatemala = "https://www.guatemalancoffees.com/main/regions-and-profiles/";
const brazil = "https://www.cafedocerrado.org/index.php?pg=nossoterroir";
const colombia = "https://cafedecolombia.com/denominacion-de-origen-regional/";
const elSalvador = "https://isc.gob.sv/el-salvador-tiene-un-nuevo-perfil-de-taza-cafe-alotepec/";
const kenya = "https://www.afa.go.ke/wp-content/uploads/2025/06/Coffee-Yearbook-Small.pdf";

export const originExamples: Record<Flavor, OriginExample[]> = {
  bright: [
    { country: "ethiopia", example: "シダマの水洗式ロットに、ジャスミンや柑橘の例。", source: ethiopia },
    { country: "colombia", example: "トリマの産地資料に、甘さと柑橘・果実の例。", source: colombia },
    { country: "kenya", example: "ニエリの産地資料に、花の香りやはっきりした柑橘の酸味の例。", source: kenya },
  ],
  fruit: [
    { country: "ethiopia", example: "イルガチェフェの果実ごと乾燥したロットに、ブルーベリーやイチゴの例。", source: ethiopia },
    { country: "guatemala", example: "ウエウエテナンゴの産地資料に、ワインを思わせる香りの例。", source: guatemala + "highland-huehue/" },
    { country: "colombia", example: "トリマの産地資料に、柑橘や果実を思わせる味の例。", source: colombia },
    { country: "rwanda", example: "シンビの品評会出品ロットに、パイナップルやアンズの例。", source: "https://allianceforcoffeeexcellence.org/farm-directory/86-78-4/" },
  ],
  sweet: [
    { country: "brazil", example: "セラード・ミネイロの産地資料に、ナッツやキャラメルを思わせる香りの例。", source: brazil },
    { country: "guatemala", example: "アンティグアの産地資料に、甘さとバランスの取れた味の例。", source: guatemala + "antigua-coffee/" },
    { country: "peru", example: "カハマルカの品評会出品ロットに、キャラメルやチョコレートの例。", source: "https://allianceforcoffeeexcellence.org/farm-directory/86-55-6/" },
  ],
  roasty: [
    { country: "brazil", example: "セラード・ミネイロの産地資料に、チョコレートを思わせる甘さの例。", source: brazil },
    { country: "elSalvador", example: "アロテペックの産地資料に、チョコレートを思わせる香りの例。", source: elSalvador },
    { country: "costaRica", example: "ロス・サントスの産地資料に、ほのかなチョコレート感の例。酸味も特徴です。", source: "https://www.icafe.cr/nuestro-cafe/regiones-cafetaleras/lossantos/" },
  ],
};

export function flavorFromAroma(aroma: string): Flavor | "" {
  switch (aroma) {
    case "citrus":
    case "floral": return "bright";
    case "berry": return "fruit";
    case "nut": return "sweet";
    case "cocoa": return "roasty";
    default: return "";
  }
}

export function countryFrom(text: string) {
  return (Object.keys(countries) as Country[]).find((key) => countries[key].name.test(text.normalize("NFKC")));
}

const notes: Record<Flavor, RegExp> = {
  bright: /柑橘|紅茶|ジャスミン|フローラル|花の香り|レモン|ゆず|柚子|オレンジ|citrus|floral|jasmine|black tea|lemon|orange|yuzu/i,
  fruit: /ベリー|イチゴ|いちご|カシス|ぶどう|熟した果実|パイナップル|berr(?:y|ies)|grape|pineapple|winey/i,
  sweet: /ナッツ|キャラメル|アーモンド|黒糖|はちみつ|蜂蜜|nutty|caramel|almond|brown sugar|honey/i,
  roasty: /カカオ|チョコ|トースト|香ばし|cocoa|chocolat|cacao|toasty/i,
};

const washed = /ウォッシュド|水洗|\bwashed\b/i;
const natural = /ナチュラル|非水洗|\bnatural\b/i;
const lightRoast = /(?:中浅|浅)煎り/;
const darkRoast = /(?:中深|深)煎り/;
const addedFlavor = /インフューズド|infused/i;

type Preference = {
  flavor: Flavor | "";
  country: Country | "";
  acidity: string;
  body: string;
  avoid: string;
};

export function findCoffeeCandidates(catalog: Catalog, displays: readonly BeanDisplay[], preference: Preference) {
  if (!catalog.acceptingOrders) return [];
  const { flavor, country, acidity, body, avoid } = preference;

  const ranked = joinCatalogWithDisplay(catalog.items, displays)
    .filter((item) => beanPageId(item.skuId) && item.kind === "physical" && item.maxQuantity > 0)
    .flatMap((item) => {
      const { display, name } = item;
      const origin = countryFrom(item.publication?.content.origin ?? "") ?? countryFrom(display?.origin ?? "") ?? countryFrom(name);
      if (country && origin !== country) return [];
      const process = item.publication?.content.process || display?.process || name;
      const roast = display?.roast.trim() || "";
      const isLight = lightRoast.test(roast);
      const isDark = darkRoast.test(roast);
      const isNatural = natural.test(process);
      const isInfused = addedFlavor.test(name);
      const matchesNotes = flavor && notes[flavor].test([
        item.merchandising?.note, display?.flavor, item.publication?.content.description || display?.description,
      ].join(" "));
      const countryExample = flavor && origin && originExamples[flavor].some((example) => example.country === origin);

      // Roast depth and processing help rank an option without supplying tasting
      // notes for a lot whose public description has none.
      const matchesStyle = !isInfused && (
        (flavor === "bright" && isLight && washed.test(process)) ||
        (flavor === "fruit" && isNatural && !isDark) ||
        (flavor === "sweet" && countryExample && /^中煎り$/.test(roast)) ||
        (flavor === "roasty" && isDark)
      );
      if (flavor && !country && !matchesNotes && !matchesStyle) return [];

      let score = (matchesNotes ? 6 : 0) + (matchesStyle ? 3 : 0) + (countryExample ? 1 : 0);
      if (isDark && (flavor === "bright" || flavor === "fruit" || avoid === "bitter")) score -= 5;
      if (isLight && (acidity === "low" || avoid === "sharp")) score -= 2;
      if (isNatural && avoid === "ferment") score -= 3;
      if ((isLight && body === "light") || (isDark && body === "full")) score += 1;
      if (isInfused) score -= 2;

      const reason = matchesNotes
        ? "商品紹介に、選んだ方向に近い香りの記載があります。"
        : matchesStyle
          ? "精製方法・おすすめ焙煎度・産地情報から選んだ候補です。"
          : country
            ? "指定した産地から選んだ候補です。"
            : "飲み比べの出発点に。";
      return [{ item, origin, roast, isInfused, reason, score }];
    })
    .sort((left, right) => right.score - left.score);

  if (flavor || country) return ranked.slice(0, 3);
  const byOrigin = new Set<Country>();
  const varied = ranked.filter(({ origin }) => {
    if (!origin || byOrigin.has(origin)) return false;
    byOrigin.add(origin);
    return true;
  });
  return [...new Set([...varied, ...ranked])].slice(0, 3);
}
