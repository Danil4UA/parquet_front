import React from "react";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { Product } from "@/types/products";
import { calculateDiscountedPrice, formatPrice } from "@/Utils/productsUtils";

interface SearchResultItemProps {
  product: Product;
  /** What the visitor typed; the matching part of the name is set in bold. */
  query?: string;
  onSelect: () => void;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const highlight = (text: string, query?: string) => {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${escapeRegExp(query)})`, "ig"));
  if (parts.length === 1) return text;
  // With one capture group, the matches sit at the odd indexes.
  return parts.map((part, i) => (i % 2 ? <strong key={i} className="font-bold">{part}</strong> : part));
};

/** One compact row: several of them fit above the on-screen keyboard. */
const SearchResultItem: React.FC<SearchResultItemProps> = ({ product, query, onSelect }) => {
  const price = calculateDiscountedPrice(product);

  return (
    <Link
      href={`/products/${product.category}/${product._id}`}
      replace
      onClick={onSelect}
      className="flex items-center gap-3 border-b border-[#E5E5E5] py-2.5 transition-colors hover:bg-[#FAFAF9]"
    >
      <div className="relative size-[52px] shrink-0 overflow-hidden rounded-lg bg-[#F5F5F4]">
        {product.images?.[0] && <Image src={product.images[0]} alt="" fill sizes="52px" className="object-cover" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[#171717]">{highlight(product.name, query)}</p>
        {product.model && <p className="mt-0.5 truncate text-xs text-[#6B6B6B]">{highlight(product.model, query)}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end tabular-nums">
        <span className={`text-sm font-bold ${product.discount ? "text-[#B3261E]" : "text-[#171717]"}`}>{formatPrice(price)}</span>
        {product.discount ? <span className="text-xs text-[#8A8A8A] line-through">{formatPrice(Number(product.price))}</span> : null}
      </div>
    </Link>
  );
};

export default SearchResultItem;
