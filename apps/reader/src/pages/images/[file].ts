import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadPaper } from '@masthead/core/load'
declare const __PAPER__: string
export function getStaticPaths() {
  const files = new Set(
    loadPaper(__PAPER__).editions.flatMap((e) =>
      e.articles.flatMap((a) => (a.image ? [a.image.file] : [])),
    ),
  )
  return [...files].map((file) => ({ params: { file } }))
}
export function GET({ params }: { params: { file: string } }) {
  return new Response(
    new Uint8Array(readFileSync(join(__PAPER__, 'images', params.file))),
    {
      headers: {
        'Content-Type':
          'image/' +
          params.file.split('.').pop()!.toLowerCase().replace('jpg', 'jpeg'),
      },
    },
  )
}
