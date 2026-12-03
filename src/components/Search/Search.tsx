"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, History, Search as SearchIcon, X } from "lucide-react";
import { motion } from "framer-motion";
import { Link, useRouter } from "@/i18n/routing";
import { Product, ProductsSearchParams } from "@/types/products";
import productsServices from "@/services/productsServices";
import { trackSearch } from "@/lib/fbPixel";
import { SidebarItemsList } from "@/components/Sidebar/model/items";
import { Skeleton } from "@/components/ui/skeleton";
import SearchResultItem from "./_components/SearchResultItem";

interface SearchProps {
  onClose: () => void;
}

const CATEGORY_ITEMS = SidebarItemsList.filter(
  (item) => item.path.startsWith("/products/") && !["/products/all", "/products/sales"].includes(item.path)
);

// The visitor's last queries live only in their own browser.
const RECENT_KEY = "search:recent";
const RECENT_LIMIT = 6;

// Results come in pages; the next one loads when the visitor scrolls near the end of the list.
const PAGE_SIZE = 20;

const readRecent = (): string[] => {
  try {
    const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(stored) ? stored.filter((item) => typeof item === "string").slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
};

const writeRecent = (items: string[]) => {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items));
  } catch {
    // Private mode or a full storage: the history is simply not kept.
  }
};

const grid = "grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3";
const sectionTitle = "text-sm font-medium text-[#6B6B6B]";
const chip =
  "inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DCDCDB] px-4 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F5F5F4]";

const SkeletonRows = ({ count }: { count: number }) => (
  <div className={grid} aria-hidden="true">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="flex items-center gap-3 border-b border-[#E5E5E5] py-2.5">
        <Skeleton className="size-[52px] shrink-0 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3 w-1/3" />
        </div>
        <Skeleton className="h-4 w-11" />
      </div>
    ))}
  </div>
);

export default function Search({ onClose }: SearchProps) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [popular, setPopular] = useState<Product[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [popularTotal, setPopularTotal] = useState(0);
  const [popularPage, setPopularPage] = useState(1);
  const [popularLoadingMore, setPopularLoadingMore] = useState(false);
  const [popularLoading, setPopularLoading] = useState(true);

  const t = useTranslations("Search");
  const tSidebar = useTranslations("Sidebar");
  const pathname = usePathname();
  const lng = pathname.split("/")[1];
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const leavingRef = useRef(false);
  onCloseRef.current = onClose;
  const query = search.trim();

  useEffect(() => setRecent(readRecent()), []);

  // Suggestions shown before the visitor types anything.
  useEffect(() => {
    let cancelled = false;
    productsServices
      .getProductsByCategory({ category: "all", language: lng, page: 1, limit: PAGE_SIZE, availability: "in_stock" })
      .then((data) => {
        if (cancelled) return;
        const products: Product[] = data?.data?.products || [];
        setPopular(products);
        setPopularTotal(data?.data?.pagination?.total ?? products.length);
        setPopularPage(1);
      })
      .catch(() => { if (!cancelled) { setPopular([]); setPopularTotal(0); } })
      .finally(() => { if (!cancelled) setPopularLoading(false); });
    return () => { cancelled = true; };
  }, [lng]);

  // Debounced search; a response that arrives after the query changed is dropped.
  // The previous results stay on screen (dimmed) while the next ones load, so the list does not jump.
  useEffect(() => {
    setLoadingMore(false);
    if (!query) { setResults([]); setTotal(0); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params: ProductsSearchParams = { category: "all", search: query, language: lng, page: 1, limit: PAGE_SIZE };
        const data = await productsServices.getProductsByCategory(params);
        if (cancelled) return;
        const products: Product[] = data?.data?.products || [];
        setResults(products);
        setTotal(data?.data?.pagination?.total ?? products.length);
        setPage(1);
        listRef.current?.scrollTo({ top: 0 });
        if (query.length > 2) trackSearch(query);
      } catch {
        if (!cancelled) { setResults([]); setTotal(0); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, lng]);

  // The query the list on screen belongs to: a "next page" answer for an older query is dropped.
  const queryKey = `${lng}:${query}`;
  const queryKeyRef = useRef(queryKey);
  queryKeyRef.current = queryKey;

  const hasMore = !!query && results.length > 0 && results.length < total;

  const loadMore = useCallback(async () => {
    const key = queryKey;
    setLoadingMore(true);
    try {
      const data = await productsServices.getProductsByCategory({ category: "all", search: query, language: lng, page: page + 1, limit: PAGE_SIZE });
      if (queryKeyRef.current !== key) return;
      const products: Product[] = data?.data?.products || [];
      if (products.length === 0) {
        // Nothing more came back: stop asking instead of looping on the same page.
        setTotal((current) => Math.min(current, results.length));
        return;
      }
      setResults((current) => {
        const seen = new Set(current.map((product) => product._id));
        return [...current, ...products.filter((product) => !seen.has(product._id))];
      });
      setPage(page + 1);
    } catch {
      if (queryKeyRef.current === key) setTotal(results.length);
    } finally {
      if (queryKeyRef.current === key) setLoadingMore(false);
    }
  }, [queryKey, query, lng, page, results.length]);

  // The suggestions under an empty field (and under "nothing found") continue the same way.
  const lngRef = useRef(lng);
  lngRef.current = lng;
  const popularHasMore = popular.length > 0 && popular.length < popularTotal;

  const loadMorePopular = useCallback(async () => {
    const language = lng;
    setPopularLoadingMore(true);
    try {
      const data = await productsServices.getProductsByCategory({ category: "all", language, page: popularPage + 1, limit: PAGE_SIZE, availability: "in_stock" });
      if (lngRef.current !== language) return;
      const products: Product[] = data?.data?.products || [];
      if (products.length === 0) {
        setPopularTotal((current) => Math.min(current, popular.length));
        return;
      }
      setPopular((current) => {
        const seen = new Set(current.map((product) => product._id));
        return [...current, ...products.filter((product) => !seen.has(product._id))];
      });
      setPopularPage(popularPage + 1);
    } catch {
      if (lngRef.current === language) setPopularTotal(popular.length);
    } finally {
      setPopularLoadingMore(false);
    }
  }, [lng, popularPage, popular.length]);

  // Which list is on screen: the results, or the suggestions.
  const showingResults = !!query && (results.length > 0 || loading);
  const canLoadMore = showingResults ? hasMore && !loading && !loadingMore : popularHasMore && !popularLoadingMore;
  const loadNext = showingResults ? loadMore : loadMorePopular;

  // Load the next page a little before the end of the list comes into view.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !canLoadMore) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) loadNext(); },
      { root: listRef.current, rootMargin: "0px 0px 400px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [canLoadMore, loadNext, showingResults]);

  // Closing by the visitor (Cancel, Escape). Opening the overlay adds a history entry so the phone's
  // "back" closes the search instead of leaving the page; closing by hand steps back over that entry.
  const dismiss = useCallback(() => {
    if (window.history.state?.searchOpen) window.history.back();
    else onCloseRef.current();
  }, []);

  useEffect(() => {
    if (!window.history.state?.searchOpen) {
      window.history.pushState({ ...window.history.state, searchOpen: true }, "");
    }
    const onPopState = () => onCloseRef.current();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Lock the page behind the overlay and close on Escape.
  // `overflow: hidden` alone does not stop iOS Safari from scrolling the page while the keyboard is open,
  // so the body is pinned in place and the scroll position restored on close. The navbar's hide-on-scroll
  // handler skips its work while `data-search-open` is set.
  useEffect(() => {
    const html = document.documentElement;
    const { body } = document;
    const scrollY = window.scrollY;
    const previous = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width };
    html.setAttribute("data-search-open", "");
    Object.assign(body.style, { position: "fixed", top: `-${scrollY}px`, left: "0", right: "0", width: "100%" });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    window.addEventListener("keydown", onKey);
    return () => {
      Object.assign(body.style, previous);
      window.removeEventListener("keydown", onKey);
      // When the visitor left through a link, the next page must open at its top, not at this page's position.
      if (!leavingRef.current) window.scrollTo({ top: scrollY, behavior: "instant" });
      html.removeAttribute("data-search-open");
    };
  }, [dismiss]);

  // Keep the overlay exactly over the visible part of the screen: when the on-screen keyboard opens,
  // the results area shrinks to the space above it instead of continuing underneath.
  useEffect(() => {
    const viewport = window.visualViewport;
    const panel = panelRef.current;
    if (!viewport || !panel) return;
    const sync = () => {
      panel.style.height = `${viewport.height}px`;
      panel.style.top = `${viewport.offsetTop}px`;
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, []);

  const remember = () => {
    if (query.length < 2) return;
    const next = [query, ...recent.filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(0, RECENT_LIMIT);
    setRecent(next);
    writeRecent(next);
  };

  // Leaving through a link. Every link here replaces the history entry the overlay added,
  // so "back" from the next page returns to the page the search was opened on.
  const leave = () => {
    leavingRef.current = true;
    onClose();
  };

  const leaveWithQuery = () => {
    remember();
    leave();
  };

  const allResultsHref = `/products/all?search=${encodeURIComponent(query)}`;

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query) return;
    router.replace(allResultsHref);
    leaveWithQuery();
  };

  const clearInput = () => {
    setSearch("");
    inputRef.current?.focus();
  };

  const clearRecent = () => {
    setRecent([]);
    writeRecent([]);
  };

  // Scrolling the results puts the keyboard away so the whole list is visible.
  const dismissKeyboard = () => {
    if (document.activeElement === inputRef.current) inputRef.current?.blur();
  };

  const categoryChips = (
    <div className="flex flex-wrap gap-2">
      {CATEGORY_ITEMS.map((item) => (
        <Link key={item.path} href={item.path} replace onClick={leave} className={chip}>
          {tSidebar(item.text)}
        </Link>
      ))}
      <Link
        href="/products/all"
        replace
        onClick={leave}
        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#171717] px-4 text-sm font-medium text-white transition-colors hover:bg-[#2A2A2A]"
      >
        {t("all_products")}
        <ArrowRight className="size-4 rtl:rotate-180" />
      </Link>
    </div>
  );

  const popularSection = (popularLoading || popular.length > 0) && (
    <section>
      <h2 className={`${sectionTitle} mb-1`}>{t("popular")}</h2>
      {popularLoading ? (
        <SkeletonRows count={6} />
      ) : (
        <>
          <div className={grid}>
            {popular.map((product) => (
              <SearchResultItem key={product._id} product={product} onSelect={leave} />
            ))}
          </div>
          {popularHasMore && (
            <div ref={sentinelRef}>
              <SkeletonRows count={3} />
            </div>
          )}
        </>
      )}
    </section>
  );

  const hasResults = results.length > 0;

  // Rendered into <body>: the navbar is moved with a CSS transform while the page scrolls, and a transformed
  // ancestor would become the box this "fixed" overlay is positioned against.
  return createPortal(
    <motion.div
      ref={panelRef}
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
      className="fixed inset-x-0 top-0 z-[300] flex h-[100dvh] flex-col bg-white"
      role="dialog"
      aria-modal="true"
      aria-label={t("placeholder")}
    >
      {/* Top bar: exactly the navbar's height */}
      <div className="shrink-0 border-b border-[#E5E5E5]">
        <form role="search" onSubmit={onSubmit} className="mx-auto flex h-[var(--navbar-height)] max-w-7xl items-center gap-1 ps-3 pe-1 sm:px-6 lg:px-8">
          <div className="flex h-10 min-w-0 flex-1 items-center rounded-xl bg-[#F5F5F4] ps-3 pe-1 focus-within:ring-1 focus-within:ring-[#C9C9C6]">
            <SearchIcon className="size-[18px] shrink-0 text-[#6B6B6B]" strokeWidth={1.75} />
            <input
              ref={inputRef}
              type="search"
              autoFocus
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t("placeholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent px-2 text-base text-[#171717] outline-none placeholder:text-[#8A8A8A] [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button type="button" onClick={clearInput} aria-label={t("clear")} className="flex size-8 shrink-0 items-center justify-center">
                <span className="flex size-[18px] items-center justify-center rounded-full bg-[#A3A3A0] text-white">
                  <X className="size-3" strokeWidth={3} />
                </span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="h-11 shrink-0 rounded-lg px-2.5 text-[15px] font-medium text-[#171717] transition-colors hover:bg-[#F5F5F4]"
          >
            {t("cancel")}
          </button>
        </form>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" onTouchMove={dismissKeyboard}>
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          {!query ? (
            <div className="space-y-7">
              {recent.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className={sectionTitle}>{t("recent")}</h2>
                    <button type="button" onClick={clearRecent} className="text-sm font-medium text-[#171717] underline underline-offset-2">
                      {t("clearRecent")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recent.map((item) => (
                      <button key={item} type="button" onClick={() => setSearch(item)} className={`${chip} max-w-full`}>
                        <History className="size-4 shrink-0 text-[#8A8A8A]" strokeWidth={1.75} />
                        <span className="truncate">{item}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section>
                <h2 className={`${sectionTitle} mb-3`}>{t("categories")}</h2>
                {categoryChips}
              </section>
              {popularSection}
            </div>
          ) : hasResults ? (
            <>
              <div className={`${grid} transition-opacity ${loading ? "opacity-50" : ""}`}>
                {results.map((product) => (
                  <SearchResultItem key={product._id} product={product} query={query} onSelect={leaveWithQuery} />
                ))}
              </div>
              {hasMore && (
                <div ref={sentinelRef}>
                  <SkeletonRows count={3} />
                </div>
              )}
            </>
          ) : loading ? (
            <SkeletonRows count={6} />
          ) : (
            <div className="space-y-7">
              <div className="pt-4 text-center" role="status">
                <p className="break-words text-base font-semibold text-[#171717]">{t("noResultsFor", { query })}</p>
                <p className="mt-1 text-sm text-[#6B6B6B]">{t("noResultsTip")}</p>
              </div>
              <div className="flex justify-center [&>div]:justify-center">{categoryChips}</div>
              {popularSection}
            </div>
          )}
        </div>
      </div>

      {/* Stays above the keyboard: the whole result set is one tap away without scrolling to the end. */}
      {query && hasResults && (
        <div className="shrink-0 border-t border-[#E5E5E5] px-4 pb-[max(10px,env(safe-area-inset-bottom,0px))] pt-2.5">
          <Link
            href={allResultsHref}
            replace
            onClick={leaveWithQuery}
            className="mx-auto flex h-11 w-full max-w-md items-center justify-center gap-2 rounded-lg bg-[#171717] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#2A2A2A]"
          >
            {t("viewAllCount", { count: total })}
            <ArrowRight className="size-4 rtl:rotate-180" />
          </Link>
        </div>
      )}
    </motion.div>,
    document.body
  );
}
