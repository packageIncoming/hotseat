import type { CSSProperties, ReactNode } from 'react'
import type { Theme } from '../../shared/theme.ts'
import { Chair, Disc, MyChair } from '../look/index.ts'
import { tokensOf } from './tokens.ts'

// A piece of this app in the colors of a theme that isn't the one in use.
export function Scrap({ theme, children }: { theme: Theme; children?: ReactNode }) {
  return (
    <div className="scrap" style={{ ...tokensOf(theme), colorScheme: theme.mode } as CSSProperties} aria-hidden="true">
      <div className="scrap-list">
        <p>Coding</p>
        <p className="scrap-picked">Technical</p>
      </div>
      <div className="scrap-side">
        <MyChair />
        <Chair persona="direct" />
      </div>
      <pre>
        <code>
          <Code />
        </code>
      </pre>
      {children}
    </div>
  )
}

const Code = () => (
  <>
    <i className="comment">// newest first</i>
    {'\n'}
    <i className="keyword">void</i> <i className="function">add</i>(<i className="type">Order</i> o) {'{'}
    {'\n  '}
    <i className="function">log</i>(<i className="string">"in"</i>, <i className="number">1</i>);
  </>
)

// The rest of what the colors are for, where there is room to show it.
export const More = () => (
  <>
    <p className="scrap-theirs">
      <b>Interviewer</b>
      <code>
        <i className="keyword">return</i> o.id; <i className="comment">// try this</i>
      </code>
    </p>
    <div className="scrap-results">
      <p>
        How it went <span className="muted">after 45 minutes</span>
      </p>
      <p>
        <Disc full={1} tone="good" /> Passed
      </p>
      <p>
        <Disc full={0.5} tone="warn" /> Was told
      </p>
      <p>
        <Disc full={0} tone="bad" /> Failed
      </p>
    </div>
    <p className="scrap-button">Start interview</p>
  </>
)
