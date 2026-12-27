<script lang="ts">
  import { onMount, tick } from 'svelte'
  import Bookmark from '@lucide/svelte/icons/bookmark'
  import Search from '@lucide/svelte/icons/search'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import X from '@lucide/svelte/icons/x'
  import Check from '@lucide/svelte/icons/check'
  import type { Paper, Edition } from '@masthead/core'
  import { minutes, plain, inline } from '@masthead/core/text'

  const themes = ['print', 'midnight', 'compact'] as const
  // Works whether or not the host adds a trailing slash to a sub-path.
  const base = import.meta.env.BASE_URL.replace(/\/?$/, '/')
  const images = base + 'images/'
  type Theme = (typeof themes)[number]

  let { config, editions }: Paper = $props()
  let issue = $state(0),
    section = $state(''),
    mode = $state(''),
    menu = $state(''),
    query = $state('')
  let theme = $derived<Theme>(config.theme),
    saved = $state<string[]>([])
  const key = $derived('masthead/' + config.name)
  function persist(field: string, value: string) {
    try {
      localStorage.setItem(key + field, value)
    } catch {}
  }
  onMount(() => {
    // The page shell applies the stored theme before first paint.
    const stored = document.documentElement.dataset.theme as Theme
    if (themes.includes(stored)) theme = stored
    try {
      const ids = JSON.parse(localStorage.getItem(key + '/saved') || '[]')
      if (Array.isArray(ids)) saved = ids
    } catch {}
    follow()
  })
  const format = (options: Intl.DateTimeFormatOptions) => (value: string) =>
    new Date(value + 'T12:00:00Z').toLocaleDateString('en-US', {
      timeZone: 'UTC',
      ...options,
    })
  const date = format({
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
  const short = format({ month: 'long', day: 'numeric', year: 'numeric' })
  const stories = (edition: Edition) =>
    edition.articles.map((a) => ({
      ...a,
      date: edition.date,
      key: edition.date + '/' + a.id,
    }))
  type Story = ReturnType<typeof stories>[number]
  const archive = $derived(editions.flatMap(stories))
  const current = $derived(editions[issue])
  const sections = $derived([
    ...new Set(current.articles.map((a) => a.section)),
  ])
  const results = $derived(
    mode === 'Saved'
      ? archive.filter((a) => saved.includes(a.key))
      : mode === 'Search'
        ? archive.filter((a) =>
            [
              a.title,
              a.section,
              a.summary,
              ...a.body.map(plain),
              ...a.sources.map((s) => s.name),
            ]
              .join(' ')
              .toLowerCase()
              .includes(query.toLowerCase().trim()),
          )
        : stories(current).filter((a) => !section || a.section === section),
  )
  let input = $state<HTMLInputElement>()
  function reset(s = '', m = '') {
    mode = m
    section = s
    menu = ''
    query = ''
  }
  function bookmark(id: string) {
    saved = saved.includes(id) ? saved.filter((k) => k !== id) : [...saved, id]
    persist('/saved', JSON.stringify(saved))
  }
  function setTheme(next: Theme) {
    theme = next
    document.documentElement.dataset.theme = next
    persist('/theme', next)
    menu = ''
  }
  const page = (a: Story) => base + a.key + '/'
  // #/2026-12-15 opens that edition, so a story page can link back to it.
  // An old #/date/story link goes to the story's own page.
  function follow() {
    const [day, id] = location.hash.replace(/^#\/?/, '').split('/')
    const index = editions.findIndex((e) => e.date === day)
    if (index < 0) return
    const story = archive.find((a) => a.key === day + '/' + id)
    if (story) return location.replace(page(story))
    issue = index
    reset()
  }
</script>

<svelte:window
  onhashchange={follow}
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      if (menu) menu = ''
      else reset()
    }
  }}
  onclick={(e) => {
    if (!(e.target as Element).closest('.picker')) menu = ''
  }}
/>
<div class="paper">
  <header>
    <div class="picker">
      <button
        class="date"
        aria-expanded={menu === 'date'}
        onclick={() => (menu = menu === 'date' ? '' : 'date')}
      >
        <span>{date(current.date)}</span><ChevronDown size={14} />
      </button>
      {#if menu === 'date'}<div class="dropdown">
          {#each editions as e, i}<button
              onclick={() => {
                issue = i
                reset()
              }}
            >
              {date(e.date)}
              {#if i === issue}<Check size={15} />{/if}
            </button>{/each}
        </div>{/if}
    </div>
    <h1 class="nameplate">
      <button
        onclick={() => {
          issue = 0
          reset()
        }}
      >
        {config.name}
      </button>
    </h1>
    <div class="tools">
      <button
        aria-label="Search"
        aria-pressed={mode === 'Search'}
        onclick={async () => {
          reset('', mode === 'Search' ? '' : 'Search')
          await tick()
          input?.focus()
        }}
      >
        <Search size={18} />
      </button>
      <button
        aria-label="Saved stories"
        aria-pressed={mode === 'Saved'}
        onclick={() => reset('', mode === 'Saved' ? '' : 'Saved')}
      >
        <Bookmark size={18} fill={mode === 'Saved' ? 'currentColor' : 'none'} />
      </button>
    </div>
  </header>
  <nav>
    <div class="tabs">
      {#each ['', ...sections] as s}
        <button aria-pressed={!mode && section === s} onclick={() => reset(s)}>
          {s || 'Front page'}
        </button>
      {/each}
    </div>
    {#if !config.design}
      <div class="picker">
        <button
          aria-label="Appearance"
          aria-expanded={menu === 'theme'}
          onclick={() => (menu = menu === 'theme' ? '' : 'theme')}
        >
          <span>Appearance</span><ChevronDown size={14} />
        </button>
        {#if menu === 'theme'}<div class="dropdown right">
            {#each themes as t}
              <button onclick={() => setTheme(t)}>
                {t[0].toUpperCase() + t.slice(1)}
                {#if theme === t}<Check size={15} />{/if}
              </button>
            {/each}
          </div>{/if}
      </div>
    {/if}
  </nav>
  <main>
    {#if mode}<div class="bar">
        {#if mode === 'Search'}<Search size={20} /><input
            bind:this={input}
            bind:value={query}
            placeholder="Search all editions"
            aria-label="Search all editions"
          />{:else}<h2>Saved stories</h2>{/if}<button
          aria-label="Close"
          onclick={() => reset()}
        >
          <X size={20} />
        </button>
      </div>{/if}
    <div class="grid">
      {#each results as a, i (a.key)}
        {@const lead = i === 0 && !mode}
        <article class:lead class:plain={!a.image}>
          {#if a.image}<a
              class="photo"
              tabindex="-1"
              aria-hidden="true"
              href={page(a)}
            >
              <img src={images + a.image.file} alt="" />
            </a>{/if}
          <div class="copy">
            <div class="label">
              {a.section}{#if mode}<span>{short(a.date)}</span>{/if}
            </div>
            <h2><a href={page(a)}>{a.title}</a></h2>
            <p>
              {#each inline(a.summary) as part, i}{#if i % 2}<code>
                    {part}
                  </code>{:else}{part}{/if}{/each}
            </p>
            <div class="meta">
              <span>{minutes(a)} min read</span>
              {@render save(a)}
            </div>
          </div>
        </article>
      {:else}<p class="empty">
          {mode === 'Saved'
            ? 'Use the bookmark beside a story to save it here.'
            : 'No stories match your search.'}
        </p>{/each}
    </div>
  </main>
</div>
{#snippet save(a: Story)}
  <button
    aria-label={'Bookmark ' + a.title}
    aria-pressed={saved.includes(a.key)}
    onclick={() => bookmark(a.key)}
  >
    <Bookmark
      size={17}
      fill={saved.includes(a.key) ? 'currentColor' : 'none'}
    />
  </button>
{/snippet}
