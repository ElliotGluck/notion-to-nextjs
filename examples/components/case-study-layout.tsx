/**
 * Example portfolio/case study layout component.
 *
 * The generated page.mdx files import this component and pass the case study
 * metadata as a prop. MDX content renders as children.
 *
 * Customize this to match your site's design system. The only requirement
 * is that it accepts { caseStudy, children } props.
 */

import Link from "next/link";

export interface CaseStudyMeta {
  title: string;
  slug: string;
  summary: string;
  role: string;
  tags: string[];
  year: string;
  featured: boolean;
}

export function CaseStudyLayout({
  caseStudy,
  children,
}: {
  caseStudy: CaseStudyMeta;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto max-w-2xl px-4 py-16">
      <Link href="/portfolio" className="mb-8 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900">
        &larr; Back to Portfolio
      </Link>

      <header>
        <p className="text-sm font-medium uppercase tracking-wider text-gray-500">
          {caseStudy.year} &middot; {caseStudy.role}
        </p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight">{caseStudy.title}</h1>
        <p className="mt-4 text-lg text-gray-600">{caseStudy.summary}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {caseStudy.tags.map((tag) => (
            <span key={tag} className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">
              {tag}
            </span>
          ))}
        </div>
      </header>

      <div className="prose mt-12 max-w-none">{children}</div>
    </article>
  );
}
