/**
 * Example blog post layout component.
 *
 * The generated page.mdx files import this component and pass the post
 * metadata as a prop. MDX content renders as children.
 *
 * Customize this to match your site's design system. The only requirement
 * is that it accepts { post, children } props.
 */

import Link from "next/link";

export interface BlogPostMeta {
  title: string;
  slug: string;
  category: string;
  date: string;
  excerpt: string;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function BlogPostLayout({
  post,
  children,
}: {
  post: BlogPostMeta;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto max-w-2xl px-4 py-16">
      <Link href="/blog" className="mb-8 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900">
        &larr; Back to Blog
      </Link>

      <header>
        <div className="flex items-center gap-3 text-sm text-gray-500">
          <span>{post.category}</span>
          <span>&middot;</span>
          <time>{formatDate(post.date)}</time>
        </div>
        <h1 className="mt-4 text-4xl font-bold tracking-tight">{post.title}</h1>
      </header>

      <div className="prose mt-12 max-w-none">{children}</div>
    </article>
  );
}
