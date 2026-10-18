"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { Product } from "@/types/products";
import useSalesAvailable from "@/hooks/useSalesAvailable";
import SectionHead from "./SectionHead";

export interface CategorySummary {
  category: string;
  count: number;
  minPrice: number;
}

interface CategoryBentoProps {
  /** Photos set on the admin Media page, keyed by slug (wood, laminate, spc, cladding…). */
  categoryImages: Record<string, string>;
  summary: CategorySummary[];
  /** Products with interior photos: used as a fallback tile photo per category. */
  products: Product[];
  language: string;
}

interface Tile {
  slug: string;
  href: string;
  label: string;
  categories: string[]; // backend category names this tile covers
  sub?: string; // replaces the "from price" line (used by the Sale tile)
}

const captionClass =
  "absolute inset-x-0 bottom-0 flex flex-col items-start gap-0.5 bg-gradient-to-t from-[#171717]/75 via-[#171717]/35 to-transparent p-3 pt-10 text-white sm:p-3.5";

/**
 * Categories in two groups: floors (wood, laminate, SPC) as large tiles, then walls & finishing
 * (cladding, panels) as smaller ones, with the Sale tile joining the second row while sales exist.
 */
const CategoryBento = ({ categoryImages, summary, products, language }: CategoryBentoProps) => {
  const t = useTranslations("HomePage");
  const tSidebar = useTranslations("Sidebar");
  const { salesAvailable } = useSalesAvailable(language);

  const floors: Tile[] = [
    { slug: "wood", href: "/products/wood", label: tSidebar("wood"), categories: ["Wood"] },
    { slug: "laminate", href: "/products/laminate", label: tSidebar("laminate"), categories: ["Laminate"] },
    { slug: "spc", href: "/products/spc", label: tSidebar("spc"), categories: ["SPC"] },
  ];
  const finishing: Tile[] = [
    { slug: "cladding", href: "/products/cladding", label: tSidebar("cladding"), categories: ["Cladding"] },
    { slug: "panels", href: "/products/panels", label: tSidebar("panels"), categories: ["Panels"] },
    ...(salesAvailable
      ? [{ slug: "sales", href: "/products/sales", label: t("sales_tile"), categories: [], sub: t("sales_tile_sub") }]
      : []),
  ];

  const minPrice = (categories: string[]) => {
    const prices = summary.filter((s) => categories.includes(s.category)).map((s) => s.minPrice).filter((p) => p > 0);
    return prices.length ? Math.min(...prices) : undefined;
  };
  const photo = (tile: Tile) =>
    categoryImages[tile.slug] || products.find((p) => tile.categories.includes(p.category))?.images[0];

  const renderTile = (tile: Tile, className: string, sizes: string) => {
    const src = photo(tile);
    const price = minPrice(tile.categories);
    const sub = tile.sub ?? (price !== undefined ? t("from_price", { price }) : undefined);
    return (
      <Link
        key={tile.slug}
        href={tile.href}
        className={`group relative block overflow-hidden rounded-[14px] ${tile.slug === "sales" ? "bg-[#171717]" : "bg-[#F5F5F4]"} ${className}`}
      >
        {src && <Image src={src} alt={tile.label} fill sizes={sizes} className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />}
        <span className={captionClass}>
          <b className="text-[14px] font-semibold leading-tight sm:text-[17px]">{tile.label}</b>
          {sub && <span className="text-[11px] opacity-90 sm:text-xs">{sub}</span>}
        </span>
      </Link>
    );
  };

  const groupTitle = "mb-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#6F6C66] sm:mb-3";

  return (
    <section className="py-11 sm:py-[72px]">
      <div className="mx-auto max-w-[1180px] px-4 sm:px-7">
        <SectionHead
          title={t.rich("categories_title", { strong: (chunks) => <strong>{chunks}</strong> })}
          moreHref="/products/all"
          moreLabel={t("all_catalog")}
        />
        <h3 className={groupTitle}>{t("group_floors")}</h3>
        {/* Phone: wood spans the full width, laminate and SPC share the row below. */}
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3.5">
          {floors.map((tile, i) =>
            renderTile(
              tile,
              i === 0 ? "col-span-2 aspect-[16/10] md:col-span-1 md:aspect-[4/5]" : "aspect-square md:aspect-[4/5]",
              i === 0 ? "(max-width: 768px) 100vw, 33vw" : "(max-width: 768px) 50vw, 33vw"
            )
          )}
        </div>
        <h3 className={`${groupTitle} mt-6 sm:mt-8`}>{t("group_finishing")}</h3>
        <div className={`grid gap-2.5 md:gap-3.5 ${finishing.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {finishing.map((tile) =>
            renderTile(tile, "aspect-square md:aspect-[16/9]", finishing.length === 3 ? "(max-width: 768px) 33vw, 33vw" : "50vw")
          )}
        </div>
      </div>
    </section>
  );
};

export default CategoryBento;
