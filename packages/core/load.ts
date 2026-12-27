import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { config, edition, type Paper } from './index'

export function loadPaper(dir: string): Paper {
  const read = (name: string) => readFileSync(join(dir, name), 'utf8')
  const settings = config.parse(parse(read('newspaper.yaml')))
  const editions = readdirSync(join(dir, 'editions'))
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse()
    .map((file) => {
      try {
        const issue = edition.parse(JSON.parse(read('editions/' + file)))
        if (file !== issue.date + '.json')
          throw Error('Filename must match edition date')
        for (const { image } of issue.articles)
          if (image && !statSync(join(dir, 'images', image.file)).isFile())
            throw Error('Missing image ' + image.file)
        return issue
      } catch (error) {
        throw Error(file + ' — ' + String(error))
      }
    })
  if (!editions.length) throw Error('Add a dated JSON file to editions/')
  return { config: settings, editions }
}
