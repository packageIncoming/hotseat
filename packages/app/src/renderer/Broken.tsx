import { Component, type ReactNode } from 'react'
import { Nav, Split, Title } from './look/index.ts'
import { Problems } from './parts.tsx'

// Without it, one page that can't be drawn leaves an empty window with no way out.
export class Broken extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError = (error: Error) => ({ error })

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <Split nav={<Nav />} side={null}>
        <Title>This page can't be shown</Title>
        <div className="pad">
          <Problems list={[`Something it needs is damaged. Everything else still works. ${error.message}`]} />
        </div>
      </Split>
    )
  }
}
