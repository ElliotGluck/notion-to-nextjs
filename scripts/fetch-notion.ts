/**
 * fetch-notion.ts — Fetch content from Notion databases and write as MDX pages.
 *
 * Designed to be dropped into any Next.js project using @next/mdx.
 * Generates file-based routes — no dynamic [slug] routes or generateStaticParams needed.
 *
 * Usage:
 *   npx tsx scripts/fetch-notion.ts
 *
 * Environment variables (required):
 *   NOTION_TOKEN            — Notion integration token (secret_xxx)
 *   NOTION_PORTFOLIO_DB_ID  — Database ID for portfolio items
 *   NOTION_BLOG_DB_ID       — Database ID for blog posts
 *
 * Expected Notion schemas (property names are case-sensitive):
 *
 *   Portfolio database:
 *     Title    (title)        — Project name
 *     slug     (rich_text)    — URL slug
 *     Summary  (rich_text)    — Short description
 *     Role     (rich_text)    — Your role on the project
 *     Year     (rich_text)    — Year or year range
 *     Tags     (multi_select) — Technology tags
 *     Featured (checkbox)     — Show on homepage
 *     Status   (status)       — Must be "Published" to include
 *
 *   Blog database:
 *     Title    (title)        — Post title
 *     Category (select)       — Post category
 *     Date     (date)         — Publish date
 *     Excerpt  (rich_text)    — Short excerpt
 *     Status   (status)       — Must be "Published" to include
 *
 * Output:
 *   app/portfolio/<slug>/page.mdx  — Portfolio pages (file-based routes)
 *   app/blog/<slug>/page.mdx       — Blog pages (file-based routes)
 *   content/portfolio/_index.json  — Portfolio manifest for listing pages
 *   content/blog/_index.json       — Blog manifest for listing pages
 *   public/media/*                 — Downloaded media files from Notion
 */

import dotenv from "dotenv";
import { Client } from "@notionhq/client";
import { NotionConverter } from "notion-to-md";
import * as fs from "fs/promises";
import * as path from "path";
import type { PageObjectResponse } from "@notionhq/client/build/src/api-endpoints";

// ---------------------------------------------------------------------------
// Paths & env loading
// ---------------------------------------------------------------------------
const ROOT = path.resolve(
  import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname),
  "..",
);

// Load .env.local first (Next.js convention), fall back to .env
dotenv.config({ path: path.join(ROOT, ".env.local") });
dotenv.config({ path: path.join(ROOT, ".env") });

const APP_DIR = path.join(ROOT, "app");
const CONTENT_DIR = path.join(ROOT, "content");
const MEDIA_DIR = path.join(ROOT, "public", "media");

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`\n❌ Missing required environment variable: ${name}`);
    console.error(`   Set it in .env.local or export it before running.\n`);
    process.exit(1);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Slug generation
// ---------------------------------------------------------------------------
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------------
// Notion property extractors
//
// Notion's API returns properties as deeply nested discriminated unions.
// These helpers extract clean values. They log warnings (not throw) when
// a property is missing or has an unexpected type, so the build continues.
// ---------------------------------------------------------------------------
type NotionPage = PageObjectResponse;
type NotionProperty = NotionPage["properties"][string];

function getProperty(page: NotionPage, name: string): NotionProperty | null {
  const prop = page.properties[name];
  if (!prop) {
    console.warn(
      `  ⚠ Property "${name}" not found on page ${page.id}. Available: ${Object.keys(page.properties).join(", ")}`,
    );
    return null;
  }
  return prop;
}

function getTitle(page: NotionPage, name: string): string {
  const prop = getProperty(page, name);
  if (!prop || prop.type !== "title") return "";
  return prop.title.map((t) => t.plain_text).join("");
}

function getRichText(page: NotionPage, name: string): string {
  const prop = getProperty(page, name);
  if (!prop || prop.type !== "rich_text") return "";
  return prop.rich_text.map((t) => t.plain_text).join("");
}

function getSelect(page: NotionPage, name: string): string {
  const prop = getProperty(page, name);
  if (!prop || prop.type !== "select") return "";
  return prop.select?.name ?? "";
}

function getMultiSelect(page: NotionPage, name: string): string[] {
  const prop = getProperty(page, name);
  if (!prop || prop.type !== "multi_select") return [];
  return prop.multi_select.map((s) => s.name);
}

function getCheckbox(page: NotionPage, name: string): boolean {
  const prop = getProperty(page, name);
  if (!prop || prop.type !== "checkbox") return false;
  return prop.checkbox;
}

function getDate(page: NotionPage, name: string): string {
  const prop = getProperty(page, name);
  if (!prop || prop.type !== "date") return "";
  return prop.date?.start ?? "";
}

// ---------------------------------------------------------------------------
// Notion API helpers
// ---------------------------------------------------------------------------

/** Query all pages from a database, handling pagination automatically. */
async function queryAllPages(
  notion: Client,
  databaseId: string,
  filter: any,
): Promise<NotionPage[]> {
  const pages: NotionPage[] = [];
  let cursor: string | undefined;

  do {
    const response = await notion.databases.query({
      database_id: databaseId,
      filter,
      start_cursor: cursor,
    });

    for (const result of response.results) {
      if ("properties" in result) {
        pages.push(result as NotionPage);
      }
    }

    cursor = response.has_more ? (response.next_cursor ?? undefined) : undefined;
  } while (cursor);

  return pages;
}

// ---------------------------------------------------------------------------
// Escape helper — safely embed strings in JS template literals
// ---------------------------------------------------------------------------
function escapeForJs(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$/g, "\\$");
}

// ---------------------------------------------------------------------------
// MDX page generators
//
// Each page.mdx exports its metadata as a JS object and uses a layout
// component to render the chrome (header, back link, etc.).
// The MDX content becomes the children of that layout.
//
// Customize these functions to match your own layout components and
// the metadata shape your site expects.
// ---------------------------------------------------------------------------

function generatePortfolioMdx(
  meta: {
    title: string;
    slug: string;
    summary: string;
    role: string;
    tags: string[];
    year: string;
    featured: boolean;
  },
  content: string,
): string {
  return `import { CaseStudyLayout } from "@/components/case-study-layout"

export const caseStudy = {
  title: \`${escapeForJs(meta.title)}\`,
  slug: "${meta.slug}",
  summary: \`${escapeForJs(meta.summary)}\`,
  role: \`${escapeForJs(meta.role)}\`,
  tags: ${JSON.stringify(meta.tags)},
  year: "${meta.year}",
  featured: ${meta.featured},
}

export const metadata = {
  title: caseStudy.title,
  description: caseStudy.summary,
}

export default (props) => <CaseStudyLayout caseStudy={caseStudy} {...props} />

${content}
`;
}

function generateBlogMdx(
  meta: {
    title: string;
    slug: string;
    category: string;
    date: string;
    excerpt: string;
  },
  content: string,
): string {
  return `import { BlogPostLayout } from "@/components/blog-post-layout"

export const post = {
  title: \`${escapeForJs(meta.title)}\`,
  slug: "${meta.slug}",
  category: "${escapeForJs(meta.category)}",
  date: "${meta.date}",
  excerpt: \`${escapeForJs(meta.excerpt)}\`,
}

export const metadata = {
  title: post.title,
  description: post.excerpt,
}

export default (props) => <BlogPostLayout post={post} {...props} />

${content}
`;
}

// ---------------------------------------------------------------------------
// Directory helpers
// ---------------------------------------------------------------------------

/** Remove generated slug directories (those containing page.mdx), leave hand-written files alone. */
async function cleanGeneratedDirs(parentDir: string) {
  try {
    const entries = await fs.readdir(parentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const mdxPath = path.join(parentDir, entry.name, "page.mdx");
        try {
          await fs.access(mdxPath);
          await fs.rm(path.join(parentDir, entry.name), { recursive: true });
        } catch {
          // No page.mdx — not generated, leave it alone
        }
      }
    }
  } catch {
    // Directory doesn't exist yet
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("🔄 Fetching content from Notion...\n");

  const token = requireEnv("NOTION_TOKEN");
  const portfolioDbId = requireEnv("NOTION_PORTFOLIO_DB_ID");
  const blogDbId = requireEnv("NOTION_BLOG_DB_ID");

  const notion = new Client({ auth: token });

  // Configure notion-to-md with media download support.
  // Images are saved to public/media/ so they get stable URLs in the static output.
  // Notion's signed image URLs expire after ~1 hour — downloading is required.
  const n2m = new NotionConverter(notion).downloadMediaTo({
    outputDir: MEDIA_DIR,
    transformPath: (localPath: string) => `/media/${path.basename(localPath)}`,
    preserveExternalUrls: true,
    failForward: true,
  });

  // Clean previously generated content (preserves hand-written files)
  await cleanGeneratedDirs(path.join(APP_DIR, "portfolio"));
  await cleanGeneratedDirs(path.join(APP_DIR, "blog"));
  await fs.rm(MEDIA_DIR, { recursive: true, force: true });
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.mkdir(path.join(CONTENT_DIR, "portfolio"), { recursive: true });
  await fs.mkdir(path.join(CONTENT_DIR, "blog"), { recursive: true });

  // ------------------------------------------
  // Portfolio
  // ------------------------------------------
  console.log("📁 Fetching portfolio items...");

  const portfolioPages = await queryAllPages(notion, portfolioDbId, {
    property: "Status",
    status: { equals: "Published" },
  });

  console.log(`   Found ${portfolioPages.length} published portfolio items`);

  const portfolioManifest: Array<{
    slug: string;
    title: string;
    summary: string;
    role: string;
    tags: string[];
    year: string;
    featured: boolean;
  }> = [];

  for (const page of portfolioPages) {
    const title = getTitle(page, "Title");
    const slug = getRichText(page, "slug");
    const summary = getRichText(page, "Summary");
    const role = getRichText(page, "Role");
    const tags = getMultiSelect(page, "Tags");
    const year = getRichText(page, "Year");
    const featured = getCheckbox(page, "Featured");

    if (!slug) {
      console.warn(`  ⚠ Skipping portfolio item "${title}" — no slug`);
      continue;
    }

    console.log(`   → ${slug}`);

    const result = await n2m.convert(page.id);
    const meta = { title, slug, summary, role, tags, year, featured };
    const mdx = generatePortfolioMdx(meta, result.content);

    const pageDir = path.join(APP_DIR, "portfolio", slug);
    await fs.mkdir(pageDir, { recursive: true });
    await fs.writeFile(path.join(pageDir, "page.mdx"), mdx, "utf-8");

    portfolioManifest.push(meta);
  }

  await fs.writeFile(
    path.join(CONTENT_DIR, "portfolio", "_index.json"),
    JSON.stringify(portfolioManifest, null, 2),
    "utf-8",
  );

  // ------------------------------------------
  // Blog
  // ------------------------------------------
  console.log("\n📝 Fetching blog posts...");

  const blogPages = await queryAllPages(notion, blogDbId, {
    property: "Status",
    status: { equals: "Published" },
  });

  console.log(`   Found ${blogPages.length} published blog posts`);

  const blogManifest: Array<{
    slug: string;
    title: string;
    category: string;
    date: string;
    excerpt: string;
  }> = [];
  const usedSlugs = new Set<string>();

  for (const page of blogPages) {
    const title = getTitle(page, "Title");
    const category = getSelect(page, "Category");
    const date = getDate(page, "Date");
    const excerpt = getRichText(page, "Excerpt");

    // Generate slug from title, with collision handling
    let slug = slugify(title);
    if (!slug) {
      console.warn(
        `  ⚠ Skipping blog post "${title}" — could not generate slug`,
      );
      continue;
    }

    let counter = 2;
    const baseSlug = slug;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }
    usedSlugs.add(slug);

    console.log(`   → ${slug}`);

    const result = await n2m.convert(page.id);
    const meta = { title, slug, category, date, excerpt };
    const mdx = generateBlogMdx(meta, result.content);

    const pageDir = path.join(APP_DIR, "blog", slug);
    await fs.mkdir(pageDir, { recursive: true });
    await fs.writeFile(path.join(pageDir, "page.mdx"), mdx, "utf-8");

    blogManifest.push(meta);
  }

  // Sort blog posts by date descending
  blogManifest.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  await fs.writeFile(
    path.join(CONTENT_DIR, "blog", "_index.json"),
    JSON.stringify(blogManifest, null, 2),
    "utf-8",
  );

  // ------------------------------------------
  // Summary
  // ------------------------------------------
  console.log(
    `\n✅ Done! Fetched ${portfolioManifest.length} portfolio items and ${blogManifest.length} blog posts.`,
  );
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
main().catch((err) => {
  console.error("\n❌ Notion fetch failed:", err.message || err);
  console.error(
    "   Build will continue with existing content files (if any).\n",
  );
  process.exit(0); // Don't block the build
});
