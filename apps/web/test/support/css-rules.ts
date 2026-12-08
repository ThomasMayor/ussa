export function cssRuleOf(stylesheets: Record<string, string>, selector: string): string {
  const css = Object.values(stylesheets).join('\n')
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  return new RegExp(`(^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[2] ?? ''
}
