import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-center gap-6 py-32 px-16 bg-white dark:bg-black text-center">
        <h1 className="text-4xl font-semibold tracking-tight">
          Kitsune Kollectables
        </h1>
        <p className="max-w-md text-lg leading-8 text-zinc-600 dark:text-zinc-400">
          Manga, artbooks, plushies and booster packs.
          Buy, trade, connect with community and find rare items from your favourite series.
        </p>
        <Link
          href="/catalog"
          className="rounded-full bg-foreground text-background px-6 py-3 font-medium"
        >
          Browse the catalog
        </Link>
      </main>
    </div>
  );
}
