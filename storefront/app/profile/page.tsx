/**
 * storefront/app/profile/page.tsx
 *
 * User profile page placeholder (Slice 1.5, Bug 2 fix).
 * Requires authentication. Actual profile management UI deferred to later slices.
 */
import { resolveUserId } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export default async function ProfilePage() {
  const userId = await resolveUserId();
  if (!userId) {
    redirect("/auth/login");
  }

  return (
    <main className="mx-auto max-w-5xl p-8">
      <h1 className="text-3xl font-semibold mb-4">Profile</h1>
      <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
        Profile management coming soon.
      </p>
    </main>
  );
}
