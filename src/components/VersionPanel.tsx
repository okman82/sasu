import changelog from '../../CHANGELOG.md?raw'

// CHANGELOG.md 의 버전(##)·묶음(###)·목록(-)만 읽어 보여 준다. 설명 줄은 건너뛴다.
interface Release {
  title: string
  groups: { name: string; items: string[] }[]
}

function parse(md: string): Release[] {
  const out: Release[] = []
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('## ')) out.push({ title: line.slice(3), groups: [] })
    else if (!out.length) continue
    else if (line.startsWith('### ')) out[out.length - 1].groups.push({ name: line.slice(4), items: [] })
    else if (line.startsWith('- ')) {
      const r = out[out.length - 1]
      if (!r.groups.length) r.groups.push({ name: '', items: [] })
      r.groups[r.groups.length - 1].items.push(line.slice(2))
    }
  }
  return out
}

const RELEASES = parse(changelog)

export default function VersionPanel() {
  return (
    <details className="panel fold">
      <summary>버전과 바뀐 점 · {__APP_VERSION__}</summary>
      <div className="fold-body changelog">
        {RELEASES.map((r) => (
          <section key={r.title}>
            <h3>{r.title}</h3>
            {r.groups.map((g) => (
              <div key={g.name}>
                {g.name && <p className="changelog-group">{g.name}</p>}
                <ul>
                  {g.items.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </details>
  )
}
