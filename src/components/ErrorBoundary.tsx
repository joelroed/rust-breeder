import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card" style={{ margin: 24 }} role="alert">
        <h2>Something broke</h2>
        <p className="mute">{this.state.error.message}</p>
        <p>Your clones are saved. Reload the page to continue.</p>
        <button type="button" className="primary" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
