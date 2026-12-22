import Link from "next/link";

export default function PublicSiteNotFound() {
  return (
    <main className="published-template-unavailable">
      <h1>This website is unavailable</h1>
      <p>It may have been unpublished, expired or removed. No private website information is shown here.</p>
      <Link href="/">Visit BringMyWeb</Link>
    </main>
  );
}
