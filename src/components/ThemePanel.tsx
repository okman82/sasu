import { useState } from 'react'
import { Monitor, Moon, Palette, Sun } from 'lucide-react'
import Segmented from './ui/Segmented'
import { setThemePref, themePref, type ThemePref } from '../lib/theme'

// 설정 → 화면 테마: 라이트 · 다크 · 시스템 따라가기 (이 브라우저에만 기억)
export default function ThemePanel() {
  const [pref, setPref] = useState<ThemePref>(themePref)
  return (
    <article className="panel">
      <div className="theme-row">
        <div>
          <h2>
            <Palette size={17} aria-hidden /> 화면 테마
          </h2>
          <p className="sub" style={{ margin: 0 }}>
            시스템을 고르면 기기의 라이트 · 다크 설정을 따라가요.
          </p>
        </div>
        <Segmented<ThemePref>
          label="화면 테마"
          value={pref}
          onChange={(v) => {
            setPref(v)
            setThemePref(v)
          }}
          options={[
            { value: 'light', label: '라이트', icon: <Sun size={15} aria-hidden /> },
            { value: 'dark', label: '다크', icon: <Moon size={15} aria-hidden /> },
            { value: 'system', label: '시스템', icon: <Monitor size={15} aria-hidden /> },
          ]}
        />
      </div>
    </article>
  )
}
