# notion-to-nextjs

A build script that turns Notion databases into static Next.js pages. Write in Notion, set Status to "Published," run the script, and get file-based MDX routes.

No dynamic routes. No `generateStaticParams`. No runtime data fetching. Just files.

Works with any Next.js deployment. Optimized for Cloudflare Workers via [OpenNext](https://opennext.js.org/cloudflare).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/ElliotGluck/notion-to-nextjs)

## How it works

```
Notion databases
      ↓  scripts/fetch-notion.ts (prebuild hook)
app/blog/<slug>/page.mdx          ← file-based routes
app/portfolio/<slug>/page.mdx
content/blog/_index.json           ← manifests for listing pages
content/portfolio/_index.json
public/media/*                     ← downloaded images
      ↓  next build
Your site
```

The script runs before `next build` via the npm `prebuild` hook. It queries your Notion databases, converts each published page to MDX using [notion-to-md v4](https://notionconvert.com/docs/v4/), and writes the output as file-based routes that Next.js picks up automatically.

Each generated `page.mdx` exports metadata as JS and wraps content in a layout component:

```mdx
import { BlogPostLayout } from "@/components/blog-post-layout"

export const post = {
  title: `My Blog Post`,
  slug: "my-blog-post",
  category: "Engineering",
  date: "2025-03-10",
  excerpt: `A short description.`,
}

export const metadata = {
  title: post.title,
  description: post.excerpt,
}

export default (props) => <BlogPostLayout post={post} {...props} />

The actual markdown content goes here...
```

## Setup

### 1. Install dependencies

In your Next.js project:

```bash
npm install notion-to-md@alpha @notionhq/client dotenv
npm install -D tsx
```

Your project also needs `@next/mdx` configured:

```bash
npm install @next/mdx @mdx-js/mdx @mdx-js/react @mdx-js/loader
```

### 2. Configure Next.js for MDX

In `next.config.ts`:

```ts
import type { NextConfig } from "next";
import createMDX from "@next/mdx";

const nextConfig: NextConfig = {
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
};

const withMDX = createMDX({
  options: {
    remarkPlugins: ["remark-gfm"],
    rehypePlugins: [],
  },
});

export default withMDX(nextConfig);
```

### 3. Create a Notion integration

1. Go to [notion.so/my-integrations](https://www.notion.so/my-integrations)
2. Create a new internal integration
3. Copy the token (starts with `secret_`)

### 4. Set up Notion databases

Create two databases with these exact property names (case-sensitive):

**Portfolio database:**

| Property | Type | Required |
|----------|------|----------|
| Title | title | Yes |
| slug | rich_text | Yes |
| Summary | rich_text | Yes |
| Role | rich_text | |
| Year | rich_text | |
| Tags | multi_select | |
| Featured | checkbox | |
| Status | status | Yes — set to "Published" to include |

**Blog database:**

| Property | Type | Required |
|----------|------|----------|
| Title | title | Yes — also used to generate the URL slug |
| Category | select | |
| Date | date | |
| Excerpt | rich_text | |
| Status | status | Yes — set to "Published" to include |

> **Important:** Status must be a `status` type property, not `select`. They look the same in Notion's UI but have different API types. Using `select` will cause a filter type mismatch error.

Share both databases with your integration (click ··· → Connections → your integration name).

### 5. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in your token and database IDs. The database ID is in the URL when you open the database as a full page:

```
https://notion.so/workspace/abc123def456?v=...
                             ^^^^^^^^^^^^^^
                             this is the database ID
```

### 6. Copy the script

Copy `scripts/fetch-notion.ts` into your project's `scripts/` directory.

### 7. Create layout components

The generated MDX pages import layout components to wrap content. See `examples/components/` for reference implementations. Copy them into your project and customize for your design system.

The blog layout receives `{ post, children }` where `post` matches `BlogPostMeta`.
The case study layout receives `{ caseStudy, children }` where `caseStudy` matches `CaseStudyMeta`.

### 8. Add TypeScript declarations for manifests

If your listing pages import the JSON manifests directly (recommended for client components), add type declarations so TypeScript knows the shape. See `examples/content/types.d.ts`.

### 9. Update package.json scripts

```json
{
  "scripts": {
    "fetch-content": "tsx scripts/fetch-notion.ts",
    "prebuild": "tsx scripts/fetch-notion.ts",
    "dev": "next dev",
    "build": "next build"
  }
}
```

The `prebuild` hook runs automatically before `npm run build`.

### 10. Add generated files to .gitignore

```gitignore
app/portfolio/*/page.mdx
app/blog/*/page.mdx
content/portfolio/_index.json
content/blog/_index.json
public/media/
```

## Usage

```bash
# Fetch content from Notion
npm run fetch-content

# Build the site (automatically runs fetch first via prebuild)
npm run build
```

## Using manifests in listing pages

The script writes JSON manifests that listing pages can import directly:

```tsx
import posts from "@/content/blog/_index.json";

export default function BlogPage() {
  return (
    <ul>
      {posts.map((post) => (
        <li key={post.slug}>
          <a href={`/blog/${post.slug}`}>{post.title}</a>
          <p>{post.excerpt}</p>
        </li>
      ))}
    </ul>
  );
}
```

Works in both server and client components — JSON imports resolve at build time through the bundler.

## Customizing

This script is meant to be forked and modified.

**Different Notion schema:** Edit the property names in `getTitle()`, `getRichText()`, etc. calls inside `main()`. Add new extractors if you have property types not covered (e.g., `url`, `number`, `formula`).

**Different content types:** The script handles two databases (portfolio + blog). Add more by following the same pattern: query → extract properties → generate MDX → write manifest.

**Different layout components:** Edit `generatePortfolioMdx()` and `generateBlogMdx()` to import your own layout components and export the metadata shape they expect.

**Blog slugs from Notion:** The script generates blog slugs from titles. If you add a `slug` property to your Blog database, change the blog section to use `getRichText(page, "slug")` like portfolio does.

**No portfolio / blog only:** Delete the sections you don't need.

## How media works

Notion hosts images on S3 with signed URLs that expire after ~1 hour. The script downloads them to `public/media/` using notion-to-md's built-in download strategy, giving them stable paths like `/media/image-abc123.png`.

External URLs (images hosted outside Notion) are preserved as-is via `preserveExternalUrls: true`.

## Graceful failure

If Notion is unreachable during a build, the script logs a warning and exits with code 0. The build continues with whatever MDX files and manifests already exist on disk. You get stale content instead of a broken deploy.

## Deployment

### Cloudflare Workers (recommended)

Deploy your Next.js site to Cloudflare Workers using [@opennextjs/cloudflare](https://opennext.js.org/cloudflare). Pages are statically prerendered (SSG) by default, with the option to add SSR, ISR, server actions, or middleware later.

1. Install OpenNext:

```bash
npm install @opennextjs/cloudflare
```

2. Create `open-next.config.ts`:

```ts
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
export default defineCloudflareConfig();
```

3. Create `wrangler.jsonc`:

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "my-site",
  "main": ".open-next/worker.js",
  "compatibility_date": "2026-04-13",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": ".open-next/assets",
    "binding": "ASSETS"
  }
}
```

4. Add scripts to `package.json`:

```json
{
  "scripts": {
    "preview": "opennextjs-cloudflare build && opennextjs-cloudflare preview",
    "deploy": "opennextjs-cloudflare build && opennextjs-cloudflare deploy"
  }
}
```

5. Set build-time environment variables and deploy:

Set `NOTION_TOKEN`, `NOTION_PORTFOLIO_DB_ID`, and `NOTION_BLOG_DB_ID` in the Cloudflare dashboard under Workers → Settings → Build → Environment Variables. These are read by the prebuild script during `next build`.

For local development, put them in `.dev.vars` (gitignored by default).

```bash
npm run deploy
```

### Other platforms

**Static export (any host):** Add `output: "export"` and `images: { unoptimized: true }` to `next.config.ts`. Output directory is `out`. Works with Cloudflare Pages, Netlify, GitHub Pages, S3, etc.

**Vercel:** Works out of the box. Set Notion env vars in the dashboard.

**Netlify:** Build command `npm run build`, publish directory `.next`.

To auto-rebuild when Notion content changes, create a Notion automation that sends a webhook to your hosting provider's deploy hook URL when the Status property changes. This makes Notion behave like a live CMS — publish in Notion, site rebuilds automatically.

## Contact form (optional)

If your site has a contact form, the simplest email solution is [Resend](https://resend.com) + a Next.js server action. Works on Cloudflare Workers and everywhere else — just one API key.

Add [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) for bot protection. The client widget renders via `useEffect` (explicit mode for React), and the server action validates the token against Cloudflare's siteverify API.

```
RESEND_API_KEY=re_xxxxx
TURNSTILE_SECRET=0x4AAA...
NEXT_PUBLIC_TURNSTILE_SITE_KEY=0x4AAA...
```

## Dependencies

| Package | Purpose |
|---------|---------|
| [notion-to-md](https://notionconvert.com/docs/v4/) v4 (alpha) | Converts Notion blocks to Markdown |
| [@notionhq/client](https://github.com/makenotion/notion-sdk-js) | Official Notion API client |
| [dotenv](https://github.com/motdotla/dotenv) | Loads .env.local / .env files |
| [tsx](https://github.com/privatenumber/tsx) | Runs TypeScript scripts directly (dev dependency) |
| [@next/mdx](https://nextjs.org/docs/app/guides/mdx) | Next.js MDX support |

## License

MIT
