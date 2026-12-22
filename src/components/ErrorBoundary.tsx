import React from 'react';
import { saveError } from '../lib/crashLog';

/** Catches a render error below it: saves it and shows `fallback` instead of closing the app. */
export default class ErrorBoundary extends React.Component<{ where: string; fallback: (message: string) => React.ReactNode; children: React.ReactNode }, { message: string | null }> {
  state = { message: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { message: String((e as any)?.message ?? e).slice(0, 300) }; }
  componentDidCatch(e: unknown) { saveError(e, this.props.where); }
  render() { return this.state.message !== null ? this.props.fallback(this.state.message) : this.props.children; }
}
