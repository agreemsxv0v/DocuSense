import { type ClassValue, clsx } from "clsx"
import { Metadata } from "next"
import { twMerge } from "tailwind-merge"
 
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function absoluteUrl(path: string) {
  if (typeof window !== 'undefined') return path
  // on Vercel, prefer the public address over the per-deployment one
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL
  if (host) return `https://${host}${path}`
  return `http://localhost:${
    process.env.PORT ?? 3000
  }${path}`
}

export function constructMetadata({
  title = "DocuSense - chat with your documents",
  description = "DocuSense makes it easy to chat with your PDF, Word, Excel, CSV and text files.",
  image = "/thumbnail.png",
  // apple: the picture used by "Add to Home Screen" on iPhone
  icons = { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
  noIndex = false,
}: {
  title?: string
  description?: string
  image?: string
  icons?: Metadata["icons"]
    noIndex?: boolean,
  themeColor?: string
} = {}): Metadata {
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [
        {
          url: image
        }
      ]
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image]
    },
    icons,
    // opens from the Home Screen like an app, without the browser bars
    appleWebApp: { capable: true, title: "DocuSense", statusBarStyle: "black" },
    metadataBase: new URL(absoluteUrl('/')),
    ...(noIndex && {
      robots: {
        index: false,
        follow: false
      }
    }),
  }
}