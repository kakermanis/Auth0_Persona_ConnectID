import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center font-sans" style={{ backgroundColor: "var(--bg-primary)", color: "var(--foreground)" }}>
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-center gap-6 py-32 px-16 text-center" style={{ backgroundColor: "var(--bg-surface)" }}>
        <h1 className="text-4xl font-semibold tracking-tight">
          Kitsune Kollectables
        </h1>
        <p className="max-w-md text-lg leading-8" style={{ color: "var(--text-secondary)" }}>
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
